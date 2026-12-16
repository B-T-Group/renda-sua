import { useCallback, useEffect, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { FailedDeliveryReturn } from '../types/failedDeliveryReturn';
import {
  invalidateReturn,
  isReturnCacheFresh,
  publishReturn,
  readReturnCache,
  shareReturnRequest,
  subscribeReturn,
} from '../utils/failedDeliveryReturnCache';

/** Replace the cached return after handover / accept / dispute. */
export function setFailedDeliveryReturn(orderId: string, value: FailedDeliveryReturn | null): void {
  publishReturn(orderId, value);
}

export function fetchFailedDeliveryReturn(
  orderId: string,
  options: { force?: boolean } = {}
): Promise<FailedDeliveryReturn | null> {
  if (!options.force && isReturnCacheFresh(orderId)) {
    return Promise.resolve(readReturnCache(orderId)?.value ?? null);
  }
  if (options.force) invalidateReturn(orderId);
  return shareReturnRequest(orderId, async () => {
    const res = await agentApi.failedDeliveryReturns.get(orderId);
    const value = res.success ? res.return ?? null : null;
    publishReturn(orderId, value);
    return value;
  });
}

/**
 * The return for a failed order: one GET, shared by every screen showing the order (cache +
 * in-flight dedupe). `enabled` must be false for every other order so nothing is requested.
 * A 403 (not this order's agent or seller) just means there is nothing to show.
 */
export function useFailedDeliveryReturn(orderId: string | undefined, enabled: boolean) {
  const [value, setValue] = useState<FailedDeliveryReturn | null>(() =>
    orderId ? readReturnCache(orderId)?.value ?? null : null
  );
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (force: boolean) => {
      if (!orderId || !enabled) return;
      setLoading(true);
      try {
        setValue(await fetchFailedDeliveryReturn(orderId, { force }));
      } catch {
        setValue(null);
      } finally {
        setLoading(false);
      }
    },
    [orderId, enabled]
  );

  useEffect(() => (orderId ? subscribeReturn(orderId, setValue) : undefined), [orderId]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const refetch = useCallback(() => load(true), [load]);
  return { value, loading, refetch };
}
