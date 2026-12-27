import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AxiosInstance } from 'axios';
import { useApiClient } from './useApiClient';
import { dashboardCacheKeys, getDashboardCacheGeneration, readDashboardCache, shareInflight } from '../utils/dashboardDataCache';
import type { DashboardAggregates } from './useDashboardAggregates';
import type { BoostCurrency, BoostStatus, BoostTargetMode } from '../utils/businessBoosts';
import type { BoostEligibility } from '../utils/boostEligibility';

/** Business boost ads API (apps/backend/src/business-boosts). */

export type BoostPackage = {
  package_id: string;
  name_en: string;
  name_fr: string;
  duration_days: number;
  currency: BoostCurrency;
  ad_budget_amount: number;
  fee_amount: number;
  total_amount: number;
};

export type BusinessBoost = {
  id: string;
  business_id: string;
  business_location_id: string;
  package_id: string;
  status: BoostStatus;
  currency: BoostCurrency;
  ad_budget_amount: number | string;
  fee_amount: number | string;
  total_amount: number | string;
  meta_spend_cad: number | string;
  meta_spend_to_date_cad: number | string;
  duration_days: number;
  languages: string[];
  custom_text: string | null;
  website_url: string | null;
  contact_phone: string | null;
  target_mode?: BoostTargetMode;
  target_city?: string | null;
  target_country?: string | null;
  target_radius_km: number | null;
  payment_rail: 'mobile_money' | 'stripe' | 'wallet' | null;
  paid_at: string | null;
  submitted_at: string | null;
  activated_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
  paused_at?: string | null;
  paused_by?: 'business' | 'superuser' | 'system' | null;
  completed_at: string | null;
  rejected_at: string | null;
  refunded_at: string | null;
  cancelled_at: string | null;
  rejection_reason: string | null;
  unspent_choice: 'extend' | 'wallet' | null;
  refund_amount: number | string | null;
  meta_last_synced_at: string | null;
  created_at: string;
  updated_at: string;
};

/** One of the business's products the boost carousel can show (never alcohol). */
export type BoostPreviewProduct = { inventory_id: string; name: string; image_url: string };
export type BoostCatalogPreview = { products: BoostPreviewProduct[] };

/** Meta's public preview link for the boost ad (GET /business-boosts/:id/ad-preview), fetched only on tap. */
export type BoostAdPreviewLink = {
  available: boolean;
  /** Signed Meta preview iframe URL (https, *.facebook.com); renders without a Facebook login. */
  preview_url: string | null;
  width?: number | null;
  height?: number | null;
};

export const BOOST_AD_PREVIEW_TIMEOUT_MS = 10_000;

export type BoostDailyStat = {
  snapshot_date: string;
  impressions: number | string;
  reach: number | string;
  clicks: number | string;
  link_clicks: number | string;
  store_visits: number | string;
};

export type BoostStats = {
  boost: {
    id: string;
    status: BoostStatus;
    currency: BoostCurrency;
    ad_budget_amount: number;
    fee_amount: number;
    total_amount: number;
    budget_used_percent: number;
    starts_at: string | null;
    ends_at: string | null;
    completed_at: string | null;
    updated_at: string | null;
  };
  totals: {
    impressions?: number | null;
    reach?: number | null;
    clicks?: number | null;
    link_clicks?: number | null;
    ctr?: number | null;
    store_visits?: number | null;
  };
  daily: BoostDailyStat[];
  /** Store opens of the boosted location since the boost started (app + web). */
  store_views_since_start?: number | null;
  /** Same, mobile app only (ios / android). */
  store_app_views_since_start?: number | null;
  store_views_since?: string | null;
  store_views_until?: string | null;
  store_views_daily?: BoostStoreViewsDaily[];
  store_views_daily_truncated?: boolean;
  /** Most viewed items of the business since the boost started (up to 5, views DESC). Absent on older backends. */
  top_viewed_items?: BoostTopViewedItem[] | null;
};

export type BoostTopViewedItem = {
  inventory_item_id: string;
  item_id: string | null;
  name: string;
  image_url: string | null;
  views_since_start: number | string;
};

export type BoostStoreViewsDaily = {
  date: string;
  store_views: number | string;
  store_app_views: number | string;
};

/** The business a boost is for, with its active stores (GET /business-boosts/target). */
export type BoostTargetLocation = {
  id: string;
  name: string;
  is_active: boolean;
  is_primary: boolean;
  location_type: string | null;
  /** Active, sellable items at this location (backend #1317). Absent on older backends. */
  active_inventory_count?: number;
  has_active_inventory?: boolean;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  address: { city: string | null; state: string | null; country: string | null; latitude: number | null; longitude: number | null } | null;
};
export type BoostTarget = {
  id: string;
  eligibility?: BoostEligibility;
  name: string;
  /** Location a new boost should default to: primary if it has active items, else the first that has some, else null. */
  default_location_id?: string | null;
  locations: BoostTargetLocation[];
};

export type CreateBoostInput = {
  /** Superuser only: boost this business instead of the caller's own. */
  businessId?: string;
  businessLocationId: string;
  packageId: string;
  languages?: string[];
  customText?: string;
  websiteUrl?: string;
  contactPhone?: string;
  targetMode?: BoostTargetMode;
  targetRadiusKm?: number;
  targetCity?: string;
};

export type BoostPayResult = {
  success: boolean;
  payment_rail: 'wallet' | 'stripe' | 'mobile_money';
  payment_method?: 'checkout' | 'payment_sheet';
  paymentUrl?: string;
  paymentPending: boolean;
  amount: number;
  currency: string;
  /** An earlier Stripe attempt was already paid; the boost is settled, nothing to pay. */
  already_paid?: boolean;
  status?: string;
};

export type BoostCancelResult = { status: 'cancelled'; already_cancelled?: boolean; stripe_attempts_closed?: boolean };

export type BoostLifecycleResult = {
  id: string;
  status: BoostStatus;
  changed: boolean;
  paused_at: string | null;
  paused_by: 'business' | 'superuser' | 'system' | null;
  starts_at: string | null;
  ends_at: string | null;
  meta_budget_cad: number;
  meta_spent_cad: number;
  boost: BusinessBoost | null;
};


export type BoostLocation = {
  id: string;
  name: string;
  is_active: boolean;
  is_primary: boolean;
  /** From GET /business-boosts/target; absent when unknown (older backend). */
  has_active_inventory?: boolean;
  active_inventory_count?: number;
  address?: { city?: string | null; state?: string | null; country?: string | null; latitude?: number | string | null; longitude?: number | string | null } | null;
};

type Envelope<T> = { success?: boolean; data: T };

export function boostApi(client: AxiosInstance) {
  const id = (boostId: string) => '/business-boosts/' + encodeURIComponent(boostId);
  const get = async <T,>(path: string) => (await client.get<Envelope<T>>(path)).data.data;
  const getWithTimeout = async <T,>(path: string, timeout: number) =>
    (await client.get<Envelope<T>>(path, { timeout })).data.data;
  const post = async <T,>(path: string, body: unknown = {}) => (await client.post<Envelope<T>>(path, body)).data.data;
  return {
    eligibility: (businessId?: string | null) => get<BoostEligibility>(withBoostBusiness('/business-boosts/eligibility', businessId)),
    listWithEligibility: async (limit = 30, businessId?: string | null) => {
      const res = await client.get<Envelope<BusinessBoost[]> & { eligibility?: BoostEligibility }>(
        withBoostBusiness('/business-boosts?limit=' + limit + '&includeEligibility=true', businessId)
      );
      return { data: res.data.data, eligibility: res.data.eligibility };
    },
    getWithEligibility: async (boostId: string) => {
      const res = await client.get<Envelope<BusinessBoost> & { eligibility?: BoostEligibility }>(
        id(boostId) + '?includeEligibility=true'
      );
      return { data: res.data.data, eligibility: res.data.eligibility };
    },
    packages: (businessId?: string | null) => get<BoostPackage[]>(withBoostBusiness('/business-boosts/packages', businessId)),
    list: (limit = 30, businessId?: string | null) => get<BusinessBoost[]>(withBoostBusiness('/business-boosts?limit=' + limit, businessId)),
    get: (boostId: string) => get<BusinessBoost>(id(boostId)),
    create: (input: CreateBoostInput) => post<BusinessBoost>('/business-boosts', input),
    catalogPreview: (businessId?: string | null) => get<BoostCatalogPreview>(withBoostBusiness('/business-boosts/catalog-preview', businessId)),
    target: (businessId?: string | null) => get<BoostTarget>(withBoostBusiness('/business-boosts/target', businessId)),
    stats: (boostId: string) => get<BoostStats>(id(boostId) + '/stats'),
    /** On demand only (never on page mount). 10 s timeout so slow Meta retries never hang the button. */
    adPreview: (boostId: string) => getWithTimeout<BoostAdPreviewLink>(id(boostId) + '/ad-preview', BOOST_AD_PREVIEW_TIMEOUT_MS),
    pay: (
      boostId: string,
      body: { method: 'wallet' | 'rail'; phone_number?: string; stripe_payment_method?: 'checkout' | 'payment_sheet' }
    ) => post<BoostPayResult>(id(boostId) + '/pay', body),
    /** Cancel a draft or awaiting-payment boost (closes open Stripe attempts). */
    cancel: (boostId: string) => post<BoostCancelResult>(id(boostId) + '/cancel'),
    refund: (boostId: string) => post<{ refunded: number }>(id(boostId) + '/refund'),
    resubmit: (boostId: string) => post<{ status: string }>(id(boostId) + '/resubmit'),
    unspent: (boostId: string, choice: 'extend' | 'wallet') =>
      post<{ choice: string; refunded?: number; extra_days?: number }>(id(boostId) + '/unspent', { choice }),
    pause: (boostId: string, businessId?: string | null) =>
      post<BoostLifecycleResult>(withBoostBusiness(id(boostId) + '/pause', businessId)),
    resume: (boostId: string, businessId?: string | null) =>
      post<BoostLifecycleResult>(withBoostBusiness(id(boostId) + '/resume', businessId)),
    locations: async () => {
      const res = await client.get<{ success: boolean; data?: { business_locations?: BoostLocation[] } }>('/business-items/locations');
      return (res.data?.data?.business_locations ?? []).filter((l) => l.is_active !== false);
    },
  };
}

/** Adds ?businessId= (or &businessId=) when a superuser acts for another business. */
export function withBoostBusiness(path: string, businessId?: string | null): string {
  const b = (businessId ?? '').trim();
  if (!b) return path;
  return path + (path.includes('?') ? '&' : '?') + 'businessId=' + encodeURIComponent(b);
}

export type BoostApi = ReturnType<typeof boostApi>;

/** The boost API bound to the signed-in client. */
export function useBoostApi(): BoostApi | null {
  const client = useApiClient();
  return useMemo(() => (client ? boostApi(client as unknown as AxiosInstance) : null), [client]);
}

/** HTTP status of an axios error, if any. */
export function boostErrorStatus(err: unknown): number | undefined {
  const s = (err as { response?: { status?: unknown } } | undefined)?.response?.status;
  return typeof s === 'number' ? s : undefined;
}

/** Server message from an axios error, else the fallback. */
export function boostErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: unknown; error?: unknown } } } | undefined)?.response?.data;
  const msg = Array.isArray(data?.message) ? data?.message.join(' ') : data?.message ?? data?.error;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

/**
 * Boost data shared across the boost pages: one in-memory cache per session (cleared with the
 * dashboard cache on logout through its generation counter), one in-flight request per key.
 * Each page asks only for what it renders.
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
  locations: 'boosts:locations',
  boost: (id: string) => 'boosts:one:' + id,
  catalogPreview: 'boosts:catalog-preview',
  stats: (id: string) => 'boosts:stats:' + id,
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
    writeBoostCache(key, has ? list.value.map((b) => (b.id === boost.id ? boost : b)) : [boost, ...list.value]);
  }
}

export function invalidateBoost(id: string): void {
  cache.delete(boostKeys.boost(id));
  cache.delete(boostKeys.stats(id));
  for (const key of [...cache.keys()]) if (isListKey(key)) cache.delete(key);
  listeners.forEach((l) => l());
}

function useCached<T>(key: string | null, fetcher: ((api: BoostApi) => Promise<T>) | null, maxAgeMs = BOOST_CACHE_FRESH_MS) {
  const api = useBoostApi();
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
      if (!key || !f || !api) return undefined;
      const hit = readBoostCache<T>(key);
      if (!opts?.force && hit && Date.now() - hit.at < maxAgeMs) return hit.value;
      setLoading(true);
      setError(null);
      try {
        const value = await shareInflight(key, () => f(api));
        writeBoostCache(key, value);
        return value;
      } catch (e: unknown) {
        setError(boostErrorMessage(e, 'Request failed'));
        return undefined;
      } finally {
        setLoading(false);
      }
    },
    [api, key, maxAgeMs]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const hit = key ? readBoostCache<T>(key) : null;
  return { data: hit?.value ?? null, loading: (loading || (!!key && !api)) && !hit, refreshing: loading, error, reload: load };
}

/** Business id of the caller's own business, learned from responses, so every screen shares one eligibility. */
let ownBoostBusiness: { id: string; gen: number } | null = null;

function ownBoostBusinessId(): string | null {
  return ownBoostBusiness && ownBoostBusiness.gen === getDashboardCacheGeneration() ? ownBoostBusiness.id : null;
}

export function rememberOwnBoostBusiness(id: string | null | undefined): void {
  if (id) ownBoostBusiness = { id, gen: getDashboardCacheGeneration() };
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
    const d = ownId ? readDashboardCache<DashboardAggregates>(dashboardCacheKeys.aggregates(ownId)) : null;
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
  const api = useBoostApi();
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
      if (mode === 'passive' || !api) return;
      const hit = readBoostEligibility(businessId, actualBusinessId);
      if (!opts?.force && hit) {
        if (mode === 'missing' || Date.now() - hit.at < BOOST_CACHE_FRESH_MS) return;
      }
      const gen = getDashboardCacheGeneration();
      setError(null);
      try {
        const value = await shareInflight(key, () => api.eligibility(businessId));
        if (gen === getDashboardCacheGeneration()) storeBoostEligibility(value, businessId, actualBusinessId);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Request failed');
      }
    },
    [api, key, mode, businessId, actualBusinessId]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const hit = readBoostEligibility(businessId, actualBusinessId);
  return { data: hit?.value ?? null, error, reload };
}

export function useBoostPackages(enabled = true, businessId?: string | null) {
  return useCached<BoostPackage[]>(enabled ? boostKeys.packagesFor(businessId) : null, enabled ? (a) => a.packages(businessId) : null, 60 * 60_000);
}

export function useBoostList(businessId?: string | null) {
  return useCached<BusinessBoost[]>(boostKeys.listFor(businessId), async (a) => {
    const gen = getDashboardCacheGeneration();
    const res = await a.listWithEligibility(30, businessId);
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

export function useBoost(id: string | null, includeEligibility = false) {
  const listRow = id ? findBoostInLists(id) : null;
  if (id && listRow && !readBoostCache(boostKeys.boost(id))) {
    cache.set(boostKeys.boost(id), { value: listRow, at: 0, gen: getDashboardCacheGeneration() });
  }
  return useCached<BusinessBoost>(id ? boostKeys.boost(id) : null, id ? async (a) => {
    if (!includeEligibility) return a.get(id as string);
    const gen = getDashboardCacheGeneration();
    const res = await a.getWithEligibility(id as string);
    if (gen === getDashboardCacheGeneration() && res.eligibility && res.data) {
      // Keyed by the boost's own business; the screen may be a superuser acting for it.
      storeBoostEligibility(res.eligibility, res.data.business_id);
    }
    return res.data;
  } : null);
}

/** The business's products the ad carousel can show; loaded only when a page shows the ad. */
export function useBoostCatalogPreview(enabled: boolean, businessId?: string | null) {
  return useCached<BoostCatalogPreview>(
    enabled ? boostKeys.catalogPreviewFor(businessId) : null,
    enabled ? (a) => a.catalogPreview(businessId) : null,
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
  return useCached<BoostTarget>(on ? boostKeys.targetFor(businessId) : null, on ? async (a) => {
    const gen = getDashboardCacheGeneration();
    const res = await a.target(businessId);
    if (gen === getDashboardCacheGeneration() && res?.eligibility) {
      storeBoostEligibility(res.eligibility, businessId, res.id);
    }
    return res;
  } : null, BOOST_CACHE_FRESH_MS);
}

/** Target stores in the shape the boost pages read from the owner's locations list. */
export function boostTargetLocations(target: BoostTarget | null | undefined): BoostLocation[] {
  return (target?.locations ?? [])
    .filter((l) => l.is_active !== false)
    .map((l) => ({
      id: l.id,
      name: l.name,
      is_active: l.is_active !== false,
      is_primary: l.is_primary === true,
      ...(typeof l.has_active_inventory === 'boolean'
        ? { has_active_inventory: l.has_active_inventory, active_inventory_count: l.active_inventory_count }
        : {}),
      address: l.address
        ? { city: l.address.city ?? l.city, latitude: l.address.latitude ?? l.latitude, longitude: l.address.longitude ?? l.longitude }
        : l.city || l.latitude != null
          ? { city: l.city, latitude: l.latitude, longitude: l.longitude }
          : null,
    }));
}

export function useBoostStats(id: string | null) {
  return useCached<BoostStats>(id ? boostKeys.stats(id) : null, id ? (a) => a.stats(id) : null, 5 * 60_000);
}

export function useBoostLocations(enabled = true) {
  return useCached<BoostLocation[]>(enabled ? boostKeys.locations : null, enabled ? (a) => a.locations() : null, 5 * 60_000);
}

export function locationCanBoost(location: BoostLocation | null | undefined): boolean {
  const a = location?.address;
  if (!a) return false;
  const hasCoords = a.latitude != null && a.longitude != null && Number.isFinite(Number(a.latitude)) && Number.isFinite(Number(a.longitude));
  return hasCoords || !!a.city;
}
