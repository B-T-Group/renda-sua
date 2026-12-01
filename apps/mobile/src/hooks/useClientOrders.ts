import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { agentApi } from '../services/agentApi';
import type { Order } from '../types/agent';

export type ClientOrderListFilters = Record<string, string>;

function buildFiltersParam(filters: ClientOrderListFilters | undefined): string | undefined {
  if (!filters) return undefined;
  const clean = Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  ) as Record<string, string>;
  return Object.keys(clean).length ? JSON.stringify(clean) : undefined;
}

async function requestOrders(
  filters: ClientOrderListFilters | undefined
): Promise<{ orders: Order[]; error: string | null }> {
  const res = await agentApi.orders.getList(buildFiltersParam(filters));
  if (!res.success) {
    return { orders: [], error: res.message || 'Failed to fetch orders' };
  }
  return { orders: res.orders ?? [], error: null };
}

export function useClientOrders(enabled = true) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const lastFiltersRef = useRef<ClientOrderListFilters | undefined>(undefined);

  const fetchOrders = useCallback(
    async (filters?: ClientOrderListFilters, silent = false) => {
      if (!enabled) {
        setLoading(false);
        return;
      }
      lastFiltersRef.current = filters;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const result = await requestOrders(filters);
        if (result.error) {
          if (!silent) setOrders([]);
          setError(result.error);
          return;
        }
        setOrders(result.orders);
      } catch (e: unknown) {
        if (!silent) setOrders([]);
        setError(e instanceof Error ? e.message : 'Failed to fetch orders');
      } finally {
        setLoading(false);
      }
    },
    [enabled]
  );

  const refresh = useCallback(() => {
    return fetchOrders(lastFiltersRef.current);
  }, [fetchOrders]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) {
        setLoading(false);
        return;
      }
      void fetchOrders(lastFiltersRef.current, true);
    }, [enabled, fetchOrders])
  );

  return { orders, loading, error, fetchOrders, refresh };
}
