import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { arrivedErrorCopy } from '../utils/orderArrived';
import { useApiClient } from './useApiClient';

type Options = {
  /** Apply the change to the page's own copy of the order right away. */
  onPatch: (patch: { client_arrived_at: string | null }) => void;
  /** The server said the order is no longer open: reload it. */
  onStale?: () => void;
};

/**
 * Eat-in "I'm here" and its Undo. The page changes the moment you tap (no
 * refetch) and rolls back with a friendly message if the server says no.
 */
export function useOrderArrival(
  orderId: string,
  current: string | null | undefined,
  { onPatch, onStale }: Options
) {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [pending, setPending] = useState<'arrive' | 'undo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const run = useCallback(
    async (kind: 'arrive' | 'undo') => {
      if (busy.current) return;
      busy.current = true;
      setError(null);
      setPending(kind);
      const previous = current ?? null;
      onPatch({ client_arrived_at: kind === 'arrive' ? new Date().toISOString() : null });
      try {
        const path = `/orders/${orderId}/arrived`;
        const res =
          kind === 'arrive' ? await apiClient.post(path, {}) : await apiClient.delete(path);
        onPatch({ client_arrived_at: (res.data?.client_arrived_at as string | null) ?? null });
      } catch (err: any) {
        onPatch({ client_arrived_at: previous });
        const raw = err?.response?.data?.error;
        const code = typeof raw === 'string' && /^[A-Z][A-Z0-9_]+$/.test(raw) ? raw : undefined;
        const copy = arrivedErrorCopy(code);
        setError(t(copy.key, copy.fallback));
        if (code === 'ARRIVED_ORDER_NOT_ACTIVE' || code === 'ARRIVED_EAT_IN_UNAVAILABLE') onStale?.();
      } finally {
        busy.current = false;
        setPending(null);
      }
    },
    [apiClient, current, onPatch, onStale, orderId, t]
  );

  return {
    pending,
    error,
    arrive: useCallback(() => run('arrive'), [run]),
    undo: useCallback(() => run('undo'), [run]),
  };
}
