import { useCallback, useEffect, useRef, useState } from 'react';
import { agentApi } from '../services/agentApi';
import { upsertClientOrderInCache } from '../services/clientOrdersCache';
import type { Order, AgentEarnings } from '../types/agent';
import { mergePickupResult } from '../utils/agentPickupResult';

type UseOrderDetailOptions = {
  /** Agent-only endpoint (403 for buyers and businesses). Default true. */
  withAgentEarnings?: boolean;
};

export function useOrderDetail(
  orderId: string | undefined,
  { withAgentEarnings = true }: UseOrderDetailOptions = {}
) {
  const [order, setOrder] = useState<Order | null>(null);
  const [earnings, setEarnings] = useState<AgentEarnings | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** After at least one successful load, refetch errors keep the last order instead of replacing the screen. */
  const hadSuccessfulLoad = useRef(false);

  const fetchOrder = useCallback(async () => {
    if (!orderId) {
      hadSuccessfulLoad.current = false;
      setOrder(null);
      setEarnings(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [orderRes, earningsRes] = await Promise.all([
        agentApi.orders.getById(orderId),
        withAgentEarnings
          ? agentApi.orders.getAgentEarnings(orderId).catch(() => null)
          : Promise.resolve(null),
      ]);
      setOrder(orderRes);
      upsertClientOrderInCache(orderRes);
      setEarnings(earningsRes);
      hadSuccessfulLoad.current = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur chargement commande';
      if (!hadSuccessfulLoad.current) {
        setError(msg);
        setOrder(null);
        setEarnings(null);
      } else {
        setError(null);
      }
    } finally {
      setLoading(false);
    }
  }, [orderId, withAgentEarnings]);

  /**
   * Background refresh for live status: no loading flag, no error state, and a
   * failure keeps the last good order.
   */
  const refreshQuietly = useCallback(async () => {
    if (!orderId) return;
    const next = await agentApi.orders.getById(orderId);
    setOrder(next);
    upsertClientOrderInCache(next);
  }, [orderId]);

  /** When POST actions return `{ order }`, merge immediately so the detail UI updates even if GET refetch fails. */
  const applyOrderFromActionResponse = useCallback((res: unknown) => {
    if (!res || typeof res !== 'object') return;
    const next = (res as { order?: Order }).order;
    if (next) {
      setOrder(next);
      upsertClientOrderInCache(next);
      hadSuccessfulLoad.current = true;
      setError(null);
    }
  }, []);

  /** Pickup returns only the changed fields; merge them so payment and customer details stay. */
  const applyPickupResponse = useCallback((res: unknown) => {
    if (!res || typeof res !== 'object') return;
    const next = (res as { order?: unknown }).order;
    if (!next) return;
    setOrder((prev) => {
      if (prev) return mergePickupResult(prev, next);
      return next as Order;
    });
    upsertClientOrderInCache(next as Order);
  }, []);

  /** Optimistic local change (e.g. "I'm here"), also pushed to the shared orders cache. */
  const patchOrder = useCallback((patch: Partial<Order>) => {
    setOrder((prev) => (prev ? { ...prev, ...patch } : prev));
    if (orderId) upsertClientOrderInCache({ id: orderId, ...patch } as Order);
  }, [orderId]);

  useEffect(() => {
    hadSuccessfulLoad.current = false;
    void fetchOrder();
  }, [fetchOrder]);

  return {
    order,
    earnings,
    loading,
    error,
    refetch: fetchOrder,
    refreshQuietly,
    applyOrderFromActionResponse,
    applyPickupResponse,
    patchOrder,
  };
}
