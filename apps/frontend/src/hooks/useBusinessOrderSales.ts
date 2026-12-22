import { useCallback, useEffect, useRef, useState } from 'react';
import {
  salesCacheKey,
  type BusinessOrderSalesResponse,
  type SalesPeriod,
  type SalesStatus,
} from '../utils/businessOrderSales';
import { useApiClient } from './useApiClient';

interface Options {
  /** False while the page shows the existing All list (no request is made). */
  enabled: boolean;
  /** Location delegate: GET /delegate/orders/sales (always its own location). */
  delegate?: boolean;
  period: SalesPeriod;
  status: SalesStatus;
  /** Owner only: one location. */
  locationId?: string | null;
  /** Changes when live orders change; cached periods are dropped and refetched. */
  liveRevision?: number;
}

/**
 * Loads GET /orders/sales once per (period, status, location) and keeps the
 * answer while the page is open, so switching Orders | By item, or coming back
 * to a period already loaded, never repeats the request.
 */
export function useBusinessOrderSales({
  enabled,
  delegate = false,
  period,
  status,
  locationId = null,
  liveRevision = 0,
}: Options) {
  const apiClient = useApiClient();
  const cache = useRef(new Map<string, BusinessOrderSalesResponse>());
  const inflight = useRef(new Map<string, Promise<BusinessOrderSalesResponse>>());
  const seenRevision = useRef(liveRevision);
  const [, forceRender] = useState(0);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reloadTick, setReloadTick] = useState(0);

  const key = salesCacheKey({ delegate, period, status, locationId });

  const load = useCallback(
    async (k: string, p: SalesPeriod, s: SalesStatus, loc: string | null) => {
      const pending = inflight.current.get(k);
      if (pending) return pending;
      const params: Record<string, string> = { period: p, status: s };
      if (!delegate && loc) params.location = loc;
      const request = apiClient
        .get<BusinessOrderSalesResponse>(
          delegate ? '/delegate/orders/sales' : '/orders/sales',
          { params }
        )
        .then((res) => {
          cache.current.set(k, res.data);
          setErrors((prev) => {
            if (!(k in prev)) return prev;
            const next = { ...prev };
            delete next[k];
            return next;
          });
          return res.data;
        })
        .catch((err: { response?: { data?: { message?: string; error?: string } }; message?: string }) => {
          const message =
            err?.response?.data?.message ??
            err?.response?.data?.error ??
            err?.message ??
            'Failed to load sales';
          setErrors((prev) => ({ ...prev, [k]: message }));
          throw err;
        })
        .finally(() => {
          inflight.current.delete(k);
          forceRender((n) => n + 1);
        });
      inflight.current.set(k, request);
      return request;
    },
    [apiClient, delegate]
  );

  // Live order changes make every cached period stale.
  useEffect(() => {
    if (liveRevision === seenRevision.current) return;
    seenRevision.current = liveRevision;
    cache.current.clear();
    setReloadTick((n) => n + 1);
  }, [liveRevision]);

  useEffect(() => {
    if (!enabled) return;
    if (cache.current.has(key)) return;
    let cancelled = false;
    setLoadingKey(key);
    load(key, period, status, delegate ? null : locationId)
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingKey((cur) => (cur === key ? null : cur));
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, period, status, locationId, delegate, load, reloadTick]);

  const refresh = useCallback(() => {
    cache.current.delete(key);
    setReloadTick((n) => n + 1);
  }, [key]);

  const data = enabled ? cache.current.get(key) ?? null : null;
  return {
    data,
    loading: enabled && !data && (loadingKey === key || !(key in errors)),
    error: enabled && !data ? errors[key] ?? null : null,
    refresh,
  };
}
