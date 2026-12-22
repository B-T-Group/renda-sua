import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';
import type { Order, OrderFilters } from './useOrders';
import { BUSINESS_LIVE_TERMINAL_STATUSES } from '../utils/businessOrdersLive';

interface UseDelegateOrdersOptions {
  enabled?: boolean;
}

interface OrdersCursor {
  created_at: string;
  id: string;
}

interface UseDelegateOrdersReturn {
  orders: Order[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  fetchOrders: (filters?: OrderFilters, pageHistory?: boolean) => Promise<void>;
  refreshOrders: () => Promise<void>;
  loadMore: () => Promise<void>;
  getOrder: (orderId: string) => Promise<Order | null>;
}

export const DELEGATE_ACTIVE_FILTER: OrderFilters = {
  current_status: { _nin: [...BUSINESS_LIVE_TERMINAL_STATUSES] },
};

function appendFilters(params: URLSearchParams, filters?: OrderFilters) {
  if (!filters || Object.keys(filters).length === 0) return;
  params.set('filters', JSON.stringify(filters));
}

/**
 * Location-delegate order list/detail via `/api/delegate/*`.
 * Open queues load the active set; All pages history.
 */
export const useDelegateOrders = (
  options?: UseDelegateOrdersOptions
): UseDelegateOrdersReturn => {
  const enabled = options?.enabled !== false;
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<OrdersCursor | null>(null);
  const [lastFilters, setLastFilters] = useState<OrderFilters | undefined>(
    DELEGATE_ACTIVE_FILTER
  );
  const [pageHistory, setPageHistory] = useState(false);
  const apiClient = useApiClient();

  const fetchOrders = useCallback(
    async (filters?: OrderFilters, history = false) => {
      setLoading(true);
      setError(null);
      setLastFilters(filters);
      setPageHistory(history);
      try {
        const params = new URLSearchParams();
        appendFilters(params, filters);
        if (history) params.set('page_size', '20');
        const qs = params.toString();
        const response = await apiClient.get(
          qs ? `/delegate/orders?${qs}` : '/delegate/orders'
        );
        if (response.data.success) {
          setOrders(response.data.orders || []);
          setHasMore(history ? Boolean(response.data.has_more) : false);
          setCursor(history ? response.data.next_cursor ?? null : null);
        } else {
          setError(response.data.error || 'Failed to fetch orders');
        }
      } catch (err: any) {
        setError(
          err?.response?.data?.error ||
            err?.message ||
            'An error occurred while fetching orders'
        );
      } finally {
        setLoading(false);
      }
    },
    [apiClient]
  );

  const refreshOrders = useCallback(async () => {
    await fetchOrders(lastFilters ?? DELEGATE_ACTIVE_FILTER, pageHistory);
  }, [fetchOrders, lastFilters, pageHistory]);

  const loadMore = useCallback(async () => {
    if (!pageHistory || !hasMore || !cursor) return;
    const params = new URLSearchParams();
    appendFilters(params, lastFilters);
    params.set('page_size', '20');
    params.set('before_created_at', cursor.created_at);
    params.set('before_id', cursor.id);
    const response = await apiClient.get(`/delegate/orders?${params.toString()}`);
    if (!response.data.success) return;
    setOrders((current) => {
      const seen = new Set(current.map((order) => order.id));
      const next = (response.data.orders || []).filter(
        (order: Order) => !seen.has(order.id)
      );
      return [...current, ...next];
    });
    setHasMore(Boolean(response.data.has_more));
    setCursor(response.data.next_cursor ?? null);
  }, [apiClient, cursor, hasMore, lastFilters, pageHistory]);

  const getOrder = useCallback(
    async (orderId: string): Promise<Order | null> => {
      const response = await apiClient.get(`/delegate/orders/${orderId}`);
      if (response.data.success) return response.data.order;
      return null;
    },
    [apiClient]
  );

  useEffect(() => {
    if (!enabled) setLoading(false);
  }, [enabled]);

  return {
    orders,
    loading,
    error,
    hasMore,
    fetchOrders,
    refreshOrders,
    loadMore,
    getOrder,
  };
};
