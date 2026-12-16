import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { agentApi } from '../services/agentApi';
import { invalidateClientOrders, upsertClientOrderInCache } from '../services/clientOrdersCache';
import type { Order } from '../types/agent';
import { arrivedErrorCopy } from '../utils/orderArrived';

type ArrivalOrder = { id: string; client_arrived_at?: string | null };

type Options = {
  /** Apply the change to the screen's own copy of the order. The shared orders cache is always updated. */
  onPatch?: (patch: { client_arrived_at: string | null }) => void;
  /** The server said the order is no longer open: refresh it quietly. */
  onStale?: () => void;
};

/**
 * Eat-in "I'm here" and its Undo. The screen changes the moment you tap (the
 * order in the shared cache is patched, no refetch) and rolls back with a
 * friendly message if the server says no.
 */
export function useClientArrival(order: ArrivalOrder, { onPatch, onStale }: Options = {}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<'arrive' | 'undo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const orderId = order.id;
  const current = order.client_arrived_at ?? null;

  const apply = useCallback(
    (value: string | null) => {
      upsertClientOrderInCache({ id: orderId, client_arrived_at: value } as Order);
      onPatch?.({ client_arrived_at: value });
    },
    [onPatch, orderId]
  );

  const run = useCallback(
    async (kind: 'arrive' | 'undo') => {
      if (busy.current) return;
      busy.current = true;
      setError(null);
      setPending(kind);
      apply(kind === 'arrive' ? new Date().toISOString() : null);
      try {
        const res =
          kind === 'arrive'
            ? await agentApi.orders.markArrived(orderId)
            : await agentApi.orders.undoArrived(orderId);
        apply(res.client_arrived_at ?? null);
      } catch (e) {
        apply(current);
        const code = (e as { code?: string } | null)?.code;
        const copy = arrivedErrorCopy(code);
        setError(t(copy.key, copy.fallback));
        if (code === 'ARRIVED_ORDER_NOT_ACTIVE' || code === 'ARRIVED_EAT_IN_UNAVAILABLE') {
          // The list copy is out of date (order closed, or no table): refresh it.
          invalidateClientOrders();
          onStale?.();
        }
      } finally {
        busy.current = false;
        setPending(null);
      }
    },
    [apply, current, onStale, orderId, t]
  );

  return {
    pending,
    error,
    arrive: useCallback(() => run('arrive'), [run]),
    undo: useCallback(() => run('undo'), [run]),
  };
}
