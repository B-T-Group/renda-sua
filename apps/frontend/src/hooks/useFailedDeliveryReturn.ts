import { useCallback, useEffect, useState } from 'react';
import type {
  FailedDeliveryReturn,
  FailedDeliveryReturnResponse,
} from '../utils/failedDeliveryReturn';
import {
  invalidateReturn,
  isReturnCacheFresh,
  publishReturn,
  readReturnCache,
  shareReturnRequest,
  subscribeReturn,
} from '../utils/failedDeliveryReturnCache';
import { useApiClient } from './useApiClient';

type Getter = {
  get: (url: string) => Promise<{ data: FailedDeliveryReturnResponse }>;
};

/** Replace the cached return after handover / accept / dispute. */
export function setFailedDeliveryReturn(
  orderId: string,
  value: FailedDeliveryReturn | null
): void {
  publishReturn(orderId, value);
}

export function fetchFailedDeliveryReturn(
  api: Getter,
  orderId: string,
  options: { force?: boolean } = {}
): Promise<FailedDeliveryReturn | null> {
  if (!options.force && isReturnCacheFresh(orderId)) {
    return Promise.resolve(readReturnCache(orderId)?.value ?? null);
  }
  if (options.force) invalidateReturn(orderId);
  return shareReturnRequest(orderId, async () => {
    const res = await api.get(`/failed-delivery-returns/order/${orderId}`);
    const value = res.data.success ? res.data.return ?? null : null;
    publishReturn(orderId, value);
    return value;
  });
}

/**
 * The return for a failed order: one GET, shared by every component showing the order
 * (cache + in-flight dedupe). `enabled` must be false for every other order so nothing is
 * requested. A 403 (not this order's agent or seller) just means there is nothing to show.
 */
export function useFailedDeliveryReturn(
  orderId: string | undefined,
  enabled: boolean
) {
  const api = useApiClient();
  const [value, setValue] = useState<FailedDeliveryReturn | null>(() =>
    orderId ? readReturnCache(orderId)?.value ?? null : null
  );

  const load = useCallback(
    async (force: boolean) => {
      if (!orderId || !enabled) return;
      try {
        setValue(await fetchFailedDeliveryReturn(api, orderId, { force }));
      } catch {
        setValue(null);
      }
    },
    [api, orderId, enabled]
  );

  useEffect(
    () => (orderId ? subscribeReturn(orderId, setValue) : undefined),
    [orderId]
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const refetch = useCallback(() => load(true), [load]);
  return { value, refetch };
}
