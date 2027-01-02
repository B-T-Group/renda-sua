import { useCallback, useEffect, useRef, useState } from 'react';
import { agentApi } from '../services/agentApi';
import { useStore } from '../stores/RootStore';
import type { Order } from '../types/agent';
import { mergePickupResult } from '../utils/agentPickupResult';
import {
  partitionOrdersByActivity,
  TERMINAL_ORDER_STATUSES,
} from '../utils/orderListGrouping';
import { sortOrdersByModifiedDesc } from '../utils/orderListSort';

function categorizeOrders<T extends Order>(orders: T[]) {
  const parts = partitionOrdersByActivity(orders);
  return {
    active: sortOrdersByModifiedDesc(parts.active),
    completed: sortOrdersByModifiedDesc(parts.completed),
    cancelled: sortOrdersByModifiedDesc(parts.cancelled),
  };
}

/** Server filter for orders still in play (the Home carousel). */
export const ACTIVE_AGENT_ORDERS_FILTER = JSON.stringify({
  current_status: { _nin: TERMINAL_ORDER_STATUSES },
});

/**
 * Agent orders. `activeOnly` (Home) asks the server for orders still in play
 * only; the Orders screen keeps the full list.
 */
export function useAgentOrders(
  options: { activeOnly?: boolean; enabled?: boolean } = {}
) {
  const activeOnly = options.activeOnly === true;
  const enabled = options.enabled !== false;
  const { ordersSignal } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [categorized, setCategorized] = useState<{ active: Order[]; completed: Order[]; cancelled: Order[] }>({
    active: [],
    completed: [],
    cancelled: [],
  });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const ordersRef = useRef<Order[]>([]);
  ordersRef.current = orders;
  const retainAfterPickup = useCallback((pickup: { orderId: string; result: unknown }) => {
    const kept = ordersRef.current.map((o) =>
      o.id === pickup.orderId ? mergePickupResult(o, pickup.result) : o
    );
    const merge = (list: Order[]) =>
      list.map((o) => (o.id === pickup.orderId ? mergePickupResult(o, pickup.result) : o));
    setOrders(merge);
    setCategorized((prev) => ({ ...prev, active: merge(prev.active) }));
    return kept;
  }, []);

  const fetchOrdersWith = useCallback(async (pickup?: { orderId: string; result: unknown }) => {
    if (!enabled) {
      setLoading(false);
      return [];
    }
    setLoading(true);
    setError(null);
    try {
      const res = await agentApi.orders.getList(activeOnly ? ACTIVE_AGENT_ORDERS_FILTER : undefined);
      if (res.success && res.orders) {
        setOrders(res.orders);
        setCategorized(categorizeOrders(res.orders));
        return res.orders;
      }
      if (pickup) return retainAfterPickup(pickup);
      setOrders([]);
      setCategorized({ active: [], completed: [], cancelled: [] });
      return [];
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur chargement commandes';
      setError(msg);
      if (pickup) return retainAfterPickup(pickup);
      setOrders([]);
      setCategorized({ active: [], completed: [], cancelled: [] });
      return [];
    } finally {
      setLoading(false);
    }
  }, [activeOnly, enabled, retainAfterPickup]);

  const fetchOrders = useCallback(() => fetchOrdersWith(), [fetchOrdersWith]);

  useEffect(() => {
    if (enabled) {
      void fetchOrders();
    } else {
      setLoading(false);
    }
  }, [enabled, fetchOrders]);

  const runStatusAction = useCallback(
    async <T extends { success: boolean; message?: string }>(action: () => Promise<T>): Promise<T> => {
      const res = await action();
      if (!res.success) throw new Error(res.message);
      ordersSignal.notifyStatusChanged();
      await fetchOrders();
      return res;
    },
    [fetchOrders, ordersSignal]
  );

  const pickUp = useCallback(
    async (orderId: string, notes?: string) => {
      const res = await agentApi.orders.pickUp(orderId, notes);
      if (!res.success) throw new Error(res.message);
      const pickup = { orderId, result: res.order };
      retainAfterPickup(pickup);
      ordersSignal.notifyStatusChanged();
      await fetchOrdersWith(pickup);
      return res;
    },
    [fetchOrdersWith, ordersSignal, retainAfterPickup]
  );

  const startTransit = useCallback(
    (orderId: string, notes?: string) => runStatusAction(() => agentApi.orders.startTransit(orderId, notes)),
    [runStatusAction]
  );

  const outForDelivery = useCallback(
    (orderId: string, notes?: string) => runStatusAction(() => agentApi.orders.outForDelivery(orderId, notes)),
    [runStatusAction]
  );

  const deliver = useCallback(
    (orderId: string, notes?: string) => runStatusAction(() => agentApi.orders.deliver(orderId, notes)),
    [runStatusAction]
  );

  const completeDelivery = useCallback(
    (orderId: string, params: {
      pin?: string;
      overwriteCode?: string;
      pinMessageId?: string;
      useLatestSharedPin?: boolean;
    }) =>
      runStatusAction(() => agentApi.orders.completeDelivery({ orderId, ...params })),
    [runStatusAction]
  );

  const markDelivered = useCallback(
    (orderId: string) =>
      runStatusAction(() => agentApi.orders.markDelivered(orderId)),
    [runStatusAction]
  );

  const clientCouldNotConfirm = useCallback(
    (orderId: string, photos: Parameters<typeof agentApi.orders.clientCouldNotConfirm>[1]) =>
      runStatusAction(() => agentApi.orders.clientCouldNotConfirm(orderId, photos)),
    [runStatusAction]
  );

  const initiatePayAtDeliveryPayment = useCallback(
    (orderId: string, phone_number?: string) =>
      runStatusAction(() =>
        agentApi.orders.initiatePayAtDeliveryPayment(
          orderId,
          phone_number?.trim() ? { phone_number: phone_number.trim() } : {}
        )
      ),
    [runStatusAction]
  );

  const markPaidInCashException = useCallback(
    (orderId: string, notes?: string) =>
      runStatusAction(() =>
        agentApi.orders.markPaidInCashException(orderId, { notes: notes?.trim() || undefined })
      ),
    [runStatusAction]
  );

  const dropOrder = useCallback(
    (orderId: string) => runStatusAction(() => agentApi.orders.dropOrder(orderId)),
    [runStatusAction]
  );

  const requestPickupDelay = useCallback(
    (orderId: string) =>
      runStatusAction(() => agentApi.orders.requestPickupDelay(orderId)),
    [runStatusAction]
  );

  const reportPickupIssue = useCallback(
    (orderId: string, reason?: string) =>
      runStatusAction(() => agentApi.orders.reportPickupIssue(orderId, reason)),
    [runStatusAction]
  );

  const failDelivery = useCallback(
    (orderId: string, failure_reason_id: string, notes?: string) =>
      runStatusAction(() => agentApi.failedDeliveries.fail({ orderId, failure_reason_id, notes })),
    [runStatusAction]
  );

  return {
    orders,
    categorized,
    loading,
    error,
    refetch: fetchOrders,
    pickUp,
    startTransit,
    outForDelivery,
    deliver,
    completeDelivery,
    markDelivered,
    clientCouldNotConfirm,
    initiatePayAtDeliveryPayment,
    markPaidInCashException,
    dropOrder,
    requestPickupDelay,
    reportPickupIssue,
    failDelivery,
  };
}
