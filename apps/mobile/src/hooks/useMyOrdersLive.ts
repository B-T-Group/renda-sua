import { gql } from '@apollo/client';
import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { getClient } from '../services/apolloClient';
import {
  BUSINESS_ORDERS_LIVE_DEBOUNCE_MS,
  businessOrdersLiveFingerprint,
  createLiveRefreshScheduler,
  type BusinessOrderLiveRow,
} from '../utils/businessOrdersLive';

const MY_ORDERS_LIVE = gql`
  subscription MyOrdersLive {
    orders {
      id
      current_status
      payment_status
      updated_at
    }
  }
`;

const MY_ORDER_LIVE = gql`
  subscription MyOrderLive($orderId: uuid!) {
    orders_by_pk(id: $orderId) {
      id
      current_status
      payment_status
      updated_at
    }
  }
`;

type Row = BusinessOrderLiveRow;

/**
 * Live updates for a client's or delivery agent's own orders through a Hasura
 * subscription (row permissions already limit clients to their orders and
 * agents to orders assigned to them). Pass orderId for one order's detail.
 *
 * Subscribes only while enabled, the screen is focused and the app is in the
 * foreground, and unsubscribes on blur, background or unmount, so a screen
 * never holds a socket for data it is not showing. The first snapshot is a
 * baseline; later changes call onChange once per coalesced burst (400 ms).
 * Coming back from the background calls onChange once to catch up.
 */
export function useMyOrdersLive(options: {
  enabled?: boolean;
  orderId?: string | null;
  onChange: () => void;
}): void {
  const { enabled = true, orderId } = options;
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const onChangeRef = useRef(options.onChange);
  onChangeRef.current = options.onChange;
  const missedWhileAway = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') missedWhileAway.current = true;
      setForeground(state === 'active');
    });
    return () => sub.remove();
  }, []);

  const single = orderId !== undefined;
  const running = enabled && focused && foreground && (!single || !!orderId);

  useEffect(() => {
    if (!running) return undefined;
    // Screens already refresh on focus; only catch up after time in background.
    if (missedWhileAway.current) onChangeRef.current();
    missedWhileAway.current = false;

    const scheduler = createLiveRefreshScheduler(
      BUSINESS_ORDERS_LIVE_DEBOUNCE_MS,
      () => onChangeRef.current()
    );
    const onError = () => undefined;
    let subscription: { unsubscribe: () => void };
    if (single) {
      subscription = getClient()
        .subscribe<{ orders_by_pk: Row | null }>({
          query: MY_ORDER_LIVE,
          variables: { orderId },
        })
        .subscribe({
          next: ({ data }) => {
            const row = data?.orders_by_pk;
            scheduler.push(businessOrdersLiveFingerprint(row ? [row] : []));
          },
          error: onError,
        });
    } else {
      subscription = getClient()
        .subscribe<{ orders: Row[] }>({ query: MY_ORDERS_LIVE })
        .subscribe({
          next: ({ data }) => {
            scheduler.push(businessOrdersLiveFingerprint(data?.orders));
          },
          error: onError,
        });
    }
    return () => {
      scheduler.cancel();
      subscription.unsubscribe();
    };
  }, [running, single, orderId]);
}
