import { useCallback, useMemo } from 'react';
import { useStore } from '../../stores/RootStore';
import type { BusinessOrder } from '../../types/business/orders';
import { useOrdersFeedSnapshot, useRetainedOrdersFeed } from './useOrdersFeedLifecycle';

const NO_ORDERS: BusinessOrder[] = [];

/**
 * Orders with a pending cash reconciliation. They are usually already
 * delivered, so the active-orders feed (which skips terminal statuses) never
 * returns them, yet the business still has to act on them from Home. Reads the
 * shared `RootStore.cashOrders` feed, also used by the Orders > Issues chip.
 */
export function useBusinessCashReconcileOrders(enabled = true) {
  const { cashOrders: feed } = useStore();
  useRetainedOrdersFeed(feed, { enabled });
  useOrdersFeedSnapshot(feed);
  const refresh = useCallback(() => feed.refresh(), [feed]);

  return useMemo(
    () => ({
      orders: enabled ? (feed.orders as BusinessOrder[]) : NO_ORDERS,
      /** True once the first fetch has finished (success or failure). */
      loaded: !enabled || feed.loaded || feed.error != null,
      refresh,
    }),
    [enabled, feed.orders, feed.loaded, feed.error, refresh]
  );
}
