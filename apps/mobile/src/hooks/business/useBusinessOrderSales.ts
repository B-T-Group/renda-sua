import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { reaction } from 'mobx';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import { useStore } from '../../stores/RootStore';
import type {
  BusinessSalesQuery,
  BusinessSalesResponse,
} from '../../types/business/orderSales';
import { businessSalesCacheKey } from '../../utils/businessOrderSales';

type Entry = {
  data?: BusinessSalesResponse;
  error?: string;
  inFlight?: Promise<void>;
};

/**
 * One GET /orders/sales (or /delegate/orders/sales) response per
 * (mode, period, status, location), kept while the Orders screen is mounted.
 * Switching between Orders and By item for the same period reuses the cached
 * response, and a request already on its way is shared, so nothing is fetched twice.
 * Nothing is requested while `enabled` is false (All + Orders).
 */
export function useBusinessOrderSales(options: {
  enabled: boolean;
  query: BusinessSalesQuery;
}) {
  const { enabled } = options;
  const ordersApi = useOrdersApi();
  const mode = ordersApi.mode;
  const key = businessSalesCacheKey(mode, options.query);
  const queries = useRef(new Map<string, BusinessSalesQuery>());
  queries.current.set(key, options.query);
  const cache = useRef(new Map<string, Entry>());
  const [, bump] = useState(0);
  const rerender = useCallback(() => bump((n) => n + 1), []);
  const isFocused = useIsFocused();
  const { incomingOrder } = useStore();

  const load = useCallback(
    (cacheKey: string, force: boolean): Promise<void> => {
      const entries = cache.current;
      const entry = entries.get(cacheKey) ?? {};
      entries.set(cacheKey, entry);
      if (entry.inFlight) return entry.inFlight;
      if (entry.data && !force) return Promise.resolve();
      const request = ordersApi
        .sales((queries.current.get(cacheKey) as BusinessSalesQuery))
        .then((data) => {
          entry.data = data;
          entry.error = undefined;
        })
        .catch((e: unknown) => {
          entry.error = e instanceof Error ? e.message : String(e);
        })
        .finally(() => {
          entry.inFlight = undefined;
          rerender();
        });
      entry.inFlight = request;
      rerender();
      return request;
    },
    [ordersApi, rerender]
  );

  // Load a key the first time it is shown; when the screen comes back into focus
  // (for example after acting on an order in its details), refresh it once.
  const shown = useRef(new Set<string>());
  const wasFocused = useRef(false);
  useEffect(() => {
    const regainedFocus = isFocused && !wasFocused.current;
    wasFocused.current = isFocused;
    if (!enabled || !isFocused) return;
    const seen = shown.current.has(key);
    shown.current.add(key);
    void load(key, seen && regainedFocus);
  }, [enabled, isFocused, key, load]);

  // Coming back to the app: refresh what is on screen (one request).
  useEffect(() => {
    if (!enabled || !isFocused) return undefined;
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') void load(key, true);
    });
    return () => sub.remove();
  }, [enabled, isFocused, key, load]);

  // Live order events (owner or delegate orders subscription, foreground new-order
  // push): refresh the shown period once per coalesced event, only while this
  // period view is on screen. A load already running is shared, not repeated.
  useEffect(() => {
    if (!enabled || !isFocused) return undefined;
    const refreshShown = () => void load(key, true);
    const a = reaction(() => incomingOrder.liveRevision, refreshShown);
    const b = reaction(() => incomingOrder.ordersRefreshEpoch, refreshShown);
    return () => {
      a();
      b();
    };
  }, [enabled, isFocused, key, load, incomingOrder]);

  const refresh = useCallback(() => load(key, true), [key, load]);

  const entry = cache.current.get(key);
  return {
    data: entry?.data ?? null,
    loading: !!entry?.inFlight,
    error: entry?.data ? null : entry?.error ?? null,
    refresh,
  };
}
