import { useCallback, useEffect, useRef, useState } from 'react';
import {
  businessBoostsApi,
  type BoostCatalogPreview,
  type BoostTarget,
  type BoostPackage,
  type BoostStats,
  type BusinessBoost,
} from '../../services/businessBoostsApi';
import {
  getDashboardAggregatesCache,
  getDashboardCacheGeneration,
  getProfileMeCache,
  shareInflight,
} from '../../utils/dashboardDataCache';
import type { BoostEligibility } from '../../utils/boostEligibility';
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

/**
 * Scope suffix for business-level data: '' for the caller's own business, ':<businessId>' when a
 * superuser boosts another business, so businesses never share cached packages, lists or stores.
 */
export function boostScopeSuffix(businessId?: string | null): string {
  const b = (businessId ?? '').trim().toLowerCase();
  return b ? ':' + b : '';
}

export const boostKeys = {
  packages: 'boosts:packages',
  list: 'boosts:list',
  boost: (id: string) => 'boosts:one:' + id,
  catalogPreview: 'boosts:catalog-preview',
  stats: (id: string) => 'boosts:stats:' + id,
  locations: 'boosts:locations',
  target: 'boosts:target',
  packagesFor: (businessId?: string | null) => 'boosts:packages' + boostScopeSuffix(businessId),
  listFor: (businessId?: string | null) => 'boosts:list' + boostScopeSuffix(businessId),
  catalogPreviewFor: (businessId?: string | null) => 'boosts:catalog-preview' + boostScopeSuffix(businessId),
  targetFor: (businessId?: string | null) => 'boosts:target' + boostScopeSuffix(businessId),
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

function isListKey(key: string): boolean {
  return key === boostKeys.list || key.startsWith(boostKeys.list + ':');
}

/**
 * After a change to one boost: put the fresh row in, keep its business's list in step.
 * The own-business list ('boosts:list') only takes rows of the business it already holds, so a
 * superuser boosting another business never adds that business's boosts to their own list.
 */
export function storeBoost(boost: BusinessBoost): void {
  writeBoostCache(boostKeys.boost(boost.id), boost);
  for (const key of [...cache.keys()]) {
    if (!isListKey(key)) continue;
    const list = readBoostCache<BusinessBoost[]>(key);
    if (!list) continue;
    const has = list.value.some((b) => b.id === boost.id);
    const scoped = key !== boostKeys.list && key === boostKeys.listFor(boost.business_id);
    const ownList = key === boostKeys.list && list.value.some((b) => b.business_id === boost.business_id);
    if (!has && !scoped && !ownList) continue;
    const next = has ? list.value.map((b) => (b.id === boost.id ? boost : b)) : [boost, ...list.value];
    writeBoostCache(key, next);
  }
}

export function invalidateBoost(id: string): void {
  cache.delete(boostKeys.boost(id));
  cache.delete(boostKeys.stats(id));
  for (const key of [...cache.keys()]) if (isListKey(key)) cache.delete(key);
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

/** Business id of the caller's own business, learned from responses, so every screen shares one eligibility. */
let ownBoostBusiness: { id: string; gen: number } | null = null;

function ownBoostBusinessId(): string | null {
  const profileId: string | null | undefined = getProfileMeCache()?.value?.me?.business?.id;
  if (profileId) return profileId;
  return ownBoostBusiness && ownBoostBusiness.gen === getDashboardCacheGeneration() ? ownBoostBusiness.id : null;
}

function eligibilityKey(businessId?: string | null): string {
  return 'boosts:eligibility' + boostScopeSuffix(businessId);
}

export function storeBoostEligibility(
  eligibility: BoostEligibility,
  businessId?: string | null,
  actualBusinessId?: string | null
): void {
  const scoped = (businessId ?? '').trim();
  if (!scoped && actualBusinessId) {
    ownBoostBusiness = { id: actualBusinessId, gen: getDashboardCacheGeneration() };
  }
  const gen = getDashboardCacheGeneration();
  const at = Date.now();
  cache.set(eligibilityKey(scoped), { value: eligibility, at, gen });
  if (actualBusinessId) cache.set(eligibilityKey(actualBusinessId), { value: eligibility, at, gen });
  listeners.forEach((l) => l());
}

/** Newest eligibility known for a business, from Home or any boost screen. */
export function readBoostEligibility(
  businessId?: string | null,
  actualBusinessId?: string | null
): { value: BoostEligibility; at: number } | null {
  const candidates: Array<{ value: BoostEligibility; at: number }> = [];
  const add = (id?: string | null) => {
    const hit = readBoostCache<BoostEligibility>(eligibilityKey(id));
    if (hit) candidates.push(hit);
  };
  const scoped = (businessId ?? '').trim();
  const ownId = ownBoostBusinessId();
  const isOwn =
    !scoped ||
    (!!ownId && scoped.toLowerCase() === ownId.toLowerCase());
  if (scoped) add(scoped);
  if (actualBusinessId) add(actualBusinessId);
  if (isOwn) {
    add(null);
    if (ownId) add(ownId);
    const d = getDashboardAggregatesCache();
    if (d?.value?.boostEligibility) candidates.push({ value: d.value.boostEligibility, at: d.updatedAt });
  }
  let latest: { value: BoostEligibility; at: number } | null = null;
  for (const c of candidates) if (!latest || c.at > latest.at) latest = c;
  return latest;
}

/**
 * Shared boost eligibility. Boost screens receive it inside the data they already load and read it
 * passively; the store shortcut loads the lightweight endpoint only when nothing fresh is cached.
 * - passive: never requests
 * - missing: requests only if no eligibility is known
 * - refresh: requests when the cached value is missing or older than 30 seconds
 */
export function useBoostEligibility(
  businessId?: string | null,
  mode: 'passive' | 'missing' | 'refresh' = 'passive',
  actualBusinessId?: string | null
) {
  const [, force] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const key = eligibilityKey(businessId);

  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const reload = useCallback(
    async (opts?: { force?: boolean }) => {
      if (mode === 'passive') return;
      const hit = readBoostEligibility(businessId, actualBusinessId);
      if (!opts?.force && hit) {
        if (mode === 'missing' || Date.now() - hit.at < BOOST_CACHE_FRESH_MS) return;
      }
      const gen = getDashboardCacheGeneration();
      setError(null);
      try {
        const value = await shareInflight(key, () => businessBoostsApi.eligibility(businessId));
        if (gen === getDashboardCacheGeneration()) storeBoostEligibility(value, businessId, actualBusinessId);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Request failed');
      }
    },
    [key, mode, businessId, actualBusinessId]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const hit = readBoostEligibility(businessId, actualBusinessId);
  return { data: hit?.value ?? null, error, reload };
}

/** Packages rarely change: keep them for the session. */
export function useBoostPackages(enabled = true, businessId?: string | null) {
  return useCached<BoostPackage[]>(
    enabled ? boostKeys.packagesFor(businessId) : null,
    enabled ? () => businessBoostsApi.packages(businessId) : null,
    60 * 60_000
  );
}

export function useBoostList(businessId?: string | null) {
  return useCached<BusinessBoost[]>(boostKeys.listFor(businessId), async () => {
    const gen = getDashboardCacheGeneration();
    const res = await businessBoostsApi.listWithEligibility(30, businessId);
    if (gen === getDashboardCacheGeneration() && res.eligibility) {
      storeBoostEligibility(res.eligibility, businessId, res.data[0]?.business_id);
    }
    return res.data;
  });
}

/** The boost's row in any cached boost list (own business or a business a superuser boosts). */
function findBoostInLists(id: string): BusinessBoost | null {
  for (const key of cache.keys()) {
    if (!isListKey(key)) continue;
    const row = readBoostCache<BusinessBoost[]>(key)?.value.find((b) => b.id === id);
    if (row) return row;
  }
  return null;
}

/** One boost: paints from the list row when My boosts already loaded it. */
export function useBoost(id: string | null, includeEligibility = false) {
  const listRow = id ? findBoostInLists(id) : null;
  if (id && listRow && !readBoostCache(boostKeys.boost(id))) {
    cache.set(boostKeys.boost(id), { value: listRow, at: 0, gen: getDashboardCacheGeneration() });
  }
  return useCached<BusinessBoost>(id ? boostKeys.boost(id) : null, id ? async () => {
    if (!includeEligibility) return businessBoostsApi.get(id as string);
    const gen = getDashboardCacheGeneration();
    const res = await businessBoostsApi.getWithEligibility(id as string);
    if (gen === getDashboardCacheGeneration() && res.eligibility && res.data) {
      // Keyed by the boost's own business; the screen may be a superuser acting for it.
      storeBoostEligibility(res.eligibility, res.data.business_id);
    }
    return res.data;
  } : null);
}

/** The business's products the ad carousel can show; loaded only when a screen shows the ad. */
export function useBoostCatalogPreview(enabled: boolean, businessId?: string | null) {
  return useCached<BoostCatalogPreview>(
    enabled ? boostKeys.catalogPreviewFor(businessId) : null,
    enabled ? () => businessBoostsApi.catalogPreview(businessId) : null,
    5 * 60_000
  );
}

/**
 * A superuser boosting another business: that business's name and active stores, from
 * GET /business-boosts/target (business-items/locations only works for the business owner).
 */
export function useBoostTarget(
  businessId: string | null | undefined,
  enabled = true,
  /** Also load the caller's own business (no businessId): the boost create screen needs the inventory flags. */
  includeOwn = false
) {
  const on = enabled && (includeOwn || !!(businessId ?? '').trim());
  return useCached<BoostTarget>(on ? boostKeys.targetFor(businessId) : null, on ? async () => {
    const gen = getDashboardCacheGeneration();
    const res = await businessBoostsApi.target(businessId);
    if (gen === getDashboardCacheGeneration() && res?.eligibility) {
      storeBoostEligibility(res.eligibility, businessId, res.id);
    }
    return res;
  } : null, BOOST_CACHE_FRESH_MS);
}

/** Target stores in the shape the boost screens read from the owner's locations list. */
export function boostTargetLocations(target: BoostTarget | null | undefined): BusinessLocation[] {
  return (target?.locations ?? [])
    .filter((l) => l.is_active !== false)
    .map(
      (l) =>
        ({
          id: l.id,
          name: l.name,
          is_active: l.is_active !== false,
          is_primary: l.is_primary === true,
      ...(typeof l.has_active_inventory === 'boolean'
        ? { has_active_inventory: l.has_active_inventory, active_inventory_count: l.active_inventory_count }
        : {}),
          location_type: l.location_type ?? 'store',
          address: l.address
            ? { ...l.address, city: l.address.city ?? l.city ?? '', latitude: l.address.latitude ?? l.latitude, longitude: l.address.longitude ?? l.longitude }
            : l.city || l.latitude != null
              ? { city: l.city ?? '', latitude: l.latitude, longitude: l.longitude }
              : null,
        }) as unknown as BusinessLocation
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
