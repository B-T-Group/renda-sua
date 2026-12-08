import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { reaction } from 'mobx';
import { businessApi } from '../../services/businessApi';
import { useStore } from '../../stores/RootStore';
import type { BusinessOrder } from '../../types/business/orders';
import { CASH_RECONCILIATION_STATUS } from '../../utils/businessHomeOrders';

/**
 * Orders with a pending cash reconciliation. They are usually already
 * delivered, so the active-orders query (which skips terminal statuses)
 * never returns them, yet the business still has to act on them from Home.
 */
export function useBusinessCashReconcileOrders(enabled = true) {
  const { incomingOrder } = useStore();
  const [orders, setOrders] = useState<BusinessOrder[]>([]);
  /** True once the first fetch has finished (success or failure). */
  const [loaded, setLoaded] = useState(!enabled);
  const fetchRef = useRef<() => Promise<void>>(async () => undefined);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setOrders([]);
      setLoaded(true);
      return;
    }
    try {
      const res = await businessApi.orders.list({
        reconciliation_status: CASH_RECONCILIATION_STATUS,
      });
      setOrders(res.success && res.orders ? (res.orders as BusinessOrder[]) : []);
    } catch {
      // Home keeps working without the cash rows; the exceptions card still counts them.
      setOrders([]);
    } finally {
      setLoaded(true);
    }
  }, [enabled]);
  fetchRef.current = refresh;

  useFocusEffect(
    useCallback(() => {
      if (enabled) void refresh();
    }, [enabled, refresh])
  );

  useEffect(
    () =>
      reaction(
        () => incomingOrder.liveRevision,
        () => void fetchRef.current()
      ),
    [incomingOrder]
  );

  return useMemo(() => ({ orders, loaded, refresh }), [orders, loaded, refresh]);
}
