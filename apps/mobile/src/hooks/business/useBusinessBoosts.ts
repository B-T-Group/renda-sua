import { useCallback, useEffect, useRef, useState } from 'react';
import {
  businessBoostsApi,
  type BoostCatalogPreview,
  type BoostPackage,
  type BoostStats,
  type BusinessBoost,
} from '../../services/businessBoostsApi';
import { getDashboardCacheGeneration, shareInflight } from '../../utils/dashboardDataCache';
import { businessApi } from '../../services/businessApi';
import type { BusinessLocation } from '../../types/business/locations';

/**
 * Boost data shared across the boost screens: one in-memory cache per session (cleared with the
 * dashboard cache on logout through its generation counter), one in-flight request per key.
 * Each screen asks only for what it renders: the list for My boosts, one boost for its screen,
 * the product preview only where the ad is shown, stats only once the ad has run.
 */

type Entry<T> = { value: T; at: number; gen: number };
const cache = new Map<string, Entry<unknown>>();
const listeners = new Set<() => void>();

export const BOOST_CACHE_FRESH_MS = 30_000;

export const boostKeys = {
  packages: 'boosts:packages',
  list: 'boosts:list',
  boost: (id: string) => 'boosts:one:' + id,
  catalogPreview: 'boosts:catalog-preview',
  stats: (id: string) => 'boosts:stats:' + id,
  locations: 'boosts:locations',
};

export function readBoostCache<T>(key: string): Entry<T> | null {
  const e = cache.get(key) as Entry<T> | undefined;
  if (!e || e.gen !== getDashboardCacheGeneration()) return null;
  return e;
}

export function writeBoostCache<T>(key: string, value: T): void {
  cache.set(key, { value, at: Date.now(), gen: getDashboardCacheGeneration() });
  listeners.forEach((l) => l());
}

/** After a change to one boost: put the fresh row in, keep the list in step. */
export function storeBoost(boost: BusinessBoost): void {
  writeBoostCache(boostKeys.boost(boost.id), boost);
  const list = readBoostCache<BusinessBoost[]>(boostKeys.list);
  if (list) {
    const has = list.value.some((b) => b.id === boost.id);
    const next = has ? list.value.map((b) => (b.id === boost.id ? boost : b)) : [boost, ...list.value];
    writeBoostCache(boostKeys.list, next);
  }
}

export function invalidateBoost(id: string): void {
  cache.delete(boostKeys.boost(id));
  cache.delete(boostKeys.stats(id));
  cache.delete(boostKeys.list);
  listeners.forEach((l) => l());
}

function useCached<T>(key: string | null, fetcher: (() => Promise<T>) | null, maxAgeMs = BOOST_CACHE_FRESH_MS) {
  const [, force] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const load = useCallback(
    async (opts?: { force?: boolean }) => {
      const f = fetcherRef.current;
      if (!key || !f) return undefined;
      const hit = readBoostCache<T>(key);
      if (!opts?.force && hit && Date.now() - hit.at < maxAgeMs) return hit.value;
      setLoading(true);
      setError(null);
      try {
        const value = await shareInflight(key, f);
        writeBoostCache(key, value);
        return value;
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Request failed');
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    [key, maxAgeMs]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const hit = key ? readBoostCache<T>(key) : null;
  return { data: hit?.value ?? null, loading: loading && !hit, refreshing: loading, error, reload: load };
}

/** Packages rarely change: keep them for the session. */
export function useBoostPackages(enabled = true) {
  return useCached<BoostPackage[]>(enabled ? boostKeys.packages : null, enabled ? businessBoostsApi.packages : null, 60 * 60_000);
}

export function useBoostList() {
  const q = useCached<BusinessBoost[]>(boostKeys.list, () => businessBoostsApi.list(30));
  return q;
}

/** One boost: paints from the list row when My boosts already loaded it. */
export function useBoost(id: string | null) {
  const listRow = id ? readBoostCache<BusinessBoost[]>(boostKeys.list)?.value.find((b) => b.id === id) ?? null : null;
  if (id && listRow && !readBoostCache(boostKeys.boost(id))) {
    cache.set(boostKeys.boost(id), { value: listRow, at: 0, gen: getDashboardCacheGeneration() });
  }
  return useCached<BusinessBoost>(id ? boostKeys.boost(id) : null, id ? () => businessBoostsApi.get(id) : null);
}

/** The business's products the ad carousel can show; loaded only when a screen shows the ad. */
export function useBoostCatalogPreview(enabled: boolean) {
  return useCached<BoostCatalogPreview>(
    enabled ? boostKeys.catalogPreview : null,
    enabled ? () => businessBoostsApi.catalogPreview() : null,
    5 * 60_000
  );
}

/** Stats sync from Meta every 2 hours; refetching more than every few minutes adds nothing. */
export function useBoostStats(id: string | null) {
  return useCached<BoostStats>(id ? boostKeys.stats(id) : null, id ? () => businessBoostsApi.stats(id) : null, 5 * 60_000);
}

/** Active store locations (name and address) for the boost screens. */
export function useBoostLocations(enabled = true) {
  return useCached<BusinessLocation[]>(
    enabled ? boostKeys.locations : null,
    enabled
      ? async () => {
          const res = await businessApi.locations.list();
          return (res.success ? res.data?.business_locations ?? [] : []).filter((l) => l.is_active !== false);
        }
      : null,
    5 * 60_000
  );
}

/** A store can be boosted once it has a city or map coordinates (backend createDraft rule). */
export function locationCanBoost(location: BusinessLocation | null | undefined): boolean {
  const a = location?.address;
  if (!a) return false;
  const hasCoords = a.latitude != null && a.longitude != null && Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude));
  return hasCoords || !!a.city;
}
