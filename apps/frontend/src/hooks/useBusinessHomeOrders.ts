import { useCallback, useEffect, useState } from 'react';
import { BUSINESS_LIVE_TERMINAL_STATUSES } from '../utils/businessOrdersLive';
import {
  CASH_RECONCILIATION_STATUS,
  mergeOrdersById,
  RESOLVED_REFUND_ORDER_STATUSES,
  type HomeOrder,
} from '../utils/businessHomeOrders';
import { useApiClient } from './useApiClient';
import { useBusinessOrdersLiveRevision } from './useBusinessOrdersLive';

/**
 * Live orders for the business Home Orders block: everything not terminal and
 * not a resolved refund, plus delivered orders with cash still to reconcile
 * (the business has to act on those). Refetches when the live orders
 * subscription bumps its revision.
 */
export function useBusinessHomeOrders(businessId: string | undefined, enabled = true) {
  const apiClient = useApiClient();
  const revision = useBusinessOrdersLiveRevision();
  const [orders, setOrders] = useState<HomeOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const fetchOrders = useCallback(async () => {
    if (!apiClient || !businessId) return;
    const query = (extra: Record<string, unknown>) =>
      apiClient.get('/orders', {
        params: { filters: JSON.stringify({ _and: [{ business_id: { _eq: businessId } }, extra] }) },
      });
    try {
      const [live, cash] = await Promise.all([
        query({
          current_status: { _nin: [...BUSINESS_LIVE_TERMINAL_STATUSES, ...RESOLVED_REFUND_ORDER_STATUSES] },
        }),
        // The cash rows are a bonus: Home still works if this request fails.
        query({ reconciliation_status: { _eq: CASH_RECONCILIATION_STATUS } }).catch(() => null),
      ]);
      setOrders(
        mergeOrdersById(
          (live.data?.orders ?? []) as HomeOrder[],
          (cash?.data?.orders ?? []) as HomeOrder[]
        )
      );
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [apiClient, businessId]);

  useEffect(() => {
    if (!enabled || !businessId) {
      setLoading(false);
      return;
    }
    void fetchOrders();
  }, [enabled, businessId, fetchOrders, revision]);

  return { orders, loading: loading && !loaded, refresh: fetchOrders };
}
