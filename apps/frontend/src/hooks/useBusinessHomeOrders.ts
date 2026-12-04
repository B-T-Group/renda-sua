import { useCallback, useEffect, useState } from 'react';
import { BUSINESS_LIVE_TERMINAL_STATUSES } from '../utils/businessOrdersLive';
import type { BusinessOrder } from './useBusinessOrders';
import { useApiClient } from './useApiClient';
import { useBusinessOrdersLiveRevision } from './useBusinessOrdersLive';

/**
 * Non-terminal orders for the business Home Orders block, newest first.
 * Refetches when the live orders subscription bumps its revision.
 */
export function useBusinessHomeOrders(businessId: string | undefined, enabled = true) {
  const apiClient = useApiClient();
  const revision = useBusinessOrdersLiveRevision();
  const [orders, setOrders] = useState<BusinessOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const fetchOrders = useCallback(async () => {
    if (!apiClient || !businessId) return;
    try {
      const filters = {
        _and: [
          { business_id: { _eq: businessId } },
          { current_status: { _nin: [...BUSINESS_LIVE_TERMINAL_STATUSES] } },
        ],
      };
      const res = await apiClient.get('/orders', { params: { filters: JSON.stringify(filters) } });
      setOrders((res.data?.orders ?? []) as BusinessOrder[]);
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
