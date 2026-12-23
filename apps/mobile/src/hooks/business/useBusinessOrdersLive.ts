import { gql } from '@apollo/client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { getClient, terminateHasuraWebsocket } from '../../services/apolloClient';
import Auth0DirectService from '../../services/auth0DirectService';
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
import { tokenAllowsHasuraRole } from '../../utils/jwtHasura';

const terminalStatusFilter = BUSINESS_LIVE_TERMINAL_STATUSES.map(
  (status) => `"${status}"`
).join(', ');

const BUSINESS_ORDERS_LIVE = gql`
  subscription BusinessOrdersLive {
    orders(
      where: { current_status: { _nin: [${terminalStatusFilter}] } }
    ) {
      id
      current_status
      payment_status
      updated_at
      business_location_id
    }
  }
`;

interface LiveSubscriptionData {
  orders: BusinessOrderLiveRow[];
}

function useBusinessRoleAllowed(): boolean {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      void Auth0DirectService.getAccessToken()
        .then((token) => {
          if (cancelled) return;
          setAllowed(!!token && tokenAllowsHasuraRole(token, 'business'));
        })
        .catch(() => {
          if (!cancelled) setAllowed(false);
        });
    };
    check();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') check();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  return allowed;
}

/** One Hasura subscription for the signed-in business owner. Delegates never mount this. */
export function useBusinessOrdersLive(): void {
  const { incomingOrder } = useStore();
  const allowed = useBusinessRoleAllowed();
  const bumpRef = useRef(incomingOrder.bumpLiveRevision);
  const statusRef = useRef(incomingOrder.setOrdersLiveStatus);
  bumpRef.current = incomingOrder.bumpLiveRevision;
  statusRef.current = incomingOrder.setOrdersLiveStatus;

  useLayoutEffect(() => {
    if (allowed) terminateHasuraWebsocket();
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return undefined;
    return watchOwnerOrdersLive(bumpRef, statusRef);
  }, [allowed]);
}

function watchOwnerOrdersLive(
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
      .subscribe<LiveSubscriptionData>({ query: BUSINESS_ORDERS_LIVE })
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
      terminateHasuraWebsocket();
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
    statusRef.current?.('idle');
  };
}
