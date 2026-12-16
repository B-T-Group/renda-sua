import { useCallback, useMemo } from 'react';
import { useStore } from '../../stores/RootStore';
import type { BusinessOrder } from '../../types/business/orders';
import { sortActiveOrders } from '../../utils/buildActiveOrderCardModel';
import { useOrdersFeedSnapshot, useRetainedOrdersFeed } from './useOrdersFeedLifecycle';

const NO_ORDERS: BusinessOrder[] = [];

/**
 * Non-terminal business orders for the tab badge and the Home Active Orders
 * carousel. Every caller reads the one shared feed (`RootStore.activeOrders`):
 * a live event costs one request however many screens are mounted, and the
 * feed refreshes on focus, on app resume and from the order subscription / push.
 */
export function useBusinessActiveOrders(enabled = true) {
  const { activeOrders: feed } = useStore();
  useRetainedOrdersFeed(feed, { enabled });
  useOrdersFeedSnapshot(feed);

  const source = enabled ? feed.orders : NO_ORDERS;
  const orders = useMemo(() => sortActiveOrders(source as BusinessOrder[]), [source]);
  const refresh = useCallback(() => feed.refresh(), [feed]);

  return useMemo(
    () => ({
      orders,
      activeCount: orders.length,
      loading: enabled && feed.loading,
      /** True once the first fetch has finished; unlike `loading`, never goes back to false. */
      loaded: !enabled || feed.loaded,
      error: enabled ? feed.error : null,
      refresh,
    }),
    [orders, enabled, feed.loading, feed.loaded, feed.error, refresh]
  );
}
