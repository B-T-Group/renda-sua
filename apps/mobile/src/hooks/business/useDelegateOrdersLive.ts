import { gql } from '@apollo/client';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { getClient, terminateHasuraWebsocket } from '../../services/apolloClient';
import { useStore } from '../../stores/RootStore';
import {
  BUSINESS_LIVE_TERMINAL_STATUSES,
  BUSINESS_ORDERS_LIVE_DEBOUNCE_MS,
  businessOrdersLiveFingerprint,
  createLiveRefreshScheduler,
  ordersLiveAppIsForeground,
  scheduleOrdersLiveRetry,
  type BusinessOrderLiveRow,
} from '../../utils/businessOrdersLive';

const terminalStatusFilter = BUSINESS_LIVE_TERMINAL_STATUSES.map(
  (status) => '"' + status + '"'
).join(', ');

const DELEGATE_ORDERS_LIVE = gql`
  subscription DelegateOrdersLive($locationId: uuid!) {
    orders(
      where: {
        business_location_id: { _eq: $locationId }
        current_status: { _nin: [${terminalStatusFilter}] }
      }
    ) {
      id
      current_status
      payment_status
      updated_at
    }
  }
`;

interface LiveSubscriptionData {
  orders: BusinessOrderLiveRow[];
}

/** Orders read access on the active grant (read, or manage which implies it). */
export const DELEGATE_ORDERS_LIVE_PERMISSIONS = [
  'delegation.orders.read',
  'delegation.orders.manage',
] as const;

export function delegateCanWatchOrders(
  permissions: readonly string[] | null | undefined
): boolean {
  return !!permissions?.some((p) =>
    (DELEGATE_ORDERS_LIVE_PERMISSIONS as readonly string[]).includes(p)
  );
}

/**
 * One Hasura subscription for the signed-in location delegate, mounted once by
 * DelegateRootNavigator. Hasura (role user) only returns orders at locations
 * where the caller holds an active grant with orders read/manage; the query
 * narrows that to the active grant's location. Changes bump
 * incomingOrder.liveRevision, the same signal the owner subscription uses, so
 * the Orders list (All and period / By item views), Home and the open order
 * detail refresh through their existing coalesced paths.
 *
 * The socket only runs while the app is in the foreground; a change missed in
 * the background is picked up by the screens' refresh on app resume.
 */
export function useDelegateOrdersLive(): void {
  const { incomingOrder, persona } = useStore();
  const grant = persona.activeDelegation;
  const locationId = grant?.locationId ?? null;
  const allowed = !!locationId && delegateCanWatchOrders(grant?.permissions);
  const bumpRef = useRef(incomingOrder.bumpLiveRevision);
  const statusRef = useRef(incomingOrder.setOrdersLiveStatus);
  bumpRef.current = incomingOrder.bumpLiveRevision;
  statusRef.current = incomingOrder.setOrdersLiveStatus;

  useLayoutEffect(() => {
    // The socket may still carry the previous context's role; reconnect so the
    // connection params pick up x-hasura-role: user for the delegation context.
    if (allowed) terminateHasuraWebsocket();
    return () => {
      if (allowed) terminateHasuraWebsocket();
    };
  }, [allowed]);

  useEffect(() => {
    if (!allowed || !locationId) return undefined;
    return watchDelegateOrdersLive(locationId, bumpRef, statusRef);
  }, [allowed, locationId]);
}

function watchDelegateOrdersLive(
  locationId: string,
  bumpRef: { current: () => void },
  statusRef: { current: ((status: 'idle' | 'live' | 'disconnected') => void) | undefined }
): () => void {
  let subscription: { unsubscribe: () => void } | null = null;
  let cancelRetry: (() => void) | null = null;
  let caughtUp = false;
  const scheduler = createLiveRefreshScheduler(
    BUSINESS_ORDERS_LIVE_DEBOUNCE_MS,
    () => bumpRef.current()
  );

  const clearRetry = () => {
    cancelRetry?.();
    cancelRetry = null;
  };

  const start = () => {
    if (subscription) return;
    statusRef.current?.('idle');
    subscription = getClient()
      .subscribe<LiveSubscriptionData>({
        query: DELEGATE_ORDERS_LIVE,
        variables: { locationId },
      })
      .subscribe({
        next: ({ data }) => {
          statusRef.current?.('live');
          if (!caughtUp) {
            caughtUp = true;
            bumpRef.current();
          }
          scheduler.push(businessOrdersLiveFingerprint(data?.orders));
        },
        error: () => onDrop(),
        complete: () => onDrop(),
      });
  };

  const onDrop = () => {
    statusRef.current?.('disconnected');
    subscription = null;
    if (!ordersLiveAppIsForeground(AppState.currentState)) return;
    clearRetry();
    cancelRetry = scheduleOrdersLiveRetry(() => {
      terminateHasuraWebsocket();
      caughtUp = false;
      start();
      bumpRef.current();
    });
  };

  const stop = () => {
    clearRetry();
    scheduler.cancel();
    subscription?.unsubscribe();
    subscription = null;
  };

  if (ordersLiveAppIsForeground(AppState.currentState)) start();
  const appState = AppState.addEventListener('change', (state: AppStateStatus) => {
    if (state === 'active') {
      caughtUp = false;
      start();
      bumpRef.current();
    } else if (state === 'background') {
      stop();
    }
  });

  return () => {
    appState.remove();
    stop();
  };
}
