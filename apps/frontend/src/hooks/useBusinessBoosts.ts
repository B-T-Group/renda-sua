import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AxiosInstance } from 'axios';
import { useApiClient } from './useApiClient';
import { getDashboardCacheGeneration, shareInflight } from '../utils/dashboardDataCache';
import type { BoostCurrency, BoostStatus } from '../utils/businessBoosts';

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
  target_radius_km: number;
  payment_rail: 'mobile_money' | 'stripe' | 'wallet' | null;
  paid_at: string | null;
  submitted_at: string | null;
  activated_at: string | null;
  starts_at: string | null;
  ends_at: string | null;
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

export type BoostMedia = { inventory_id?: string; item_name?: string; image_url: string };

export type BoostCreative = {
  id: string;
  format: 'image' | 'carousel';
  language: 'fr' | 'en';
  headline: string;
  primary_text: string;
  description: string | null;
  call_to_action: 'ORDER_NOW' | 'SHOP_NOW' | 'LEARN_MORE';
  media: BoostMedia[];
  source: 'ai' | 'business' | 'ops';
  is_selected: boolean;
  policy_status: 'pending' | 'passed' | 'flagged';
};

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
};

export type CreateBoostInput = {
  businessLocationId: string;
  packageId: string;
  languages?: string[];
  customText?: string;
  websiteUrl?: string;
  contactPhone?: string;
  targetRadiusKm?: number;
};

export type BoostPayResult = {
  success: boolean;
  payment_rail: 'wallet' | 'stripe' | 'mobile_money';
  payment_method?: 'checkout' | 'payment_sheet';
  paymentUrl?: string;
  paymentPending: boolean;
  amount: number;
  currency: string;
};


export type BoostLocation = {
  id: string;
  name: string;
  is_active: boolean;
  is_primary: boolean;
  address?: { city?: string | null; latitude?: number | string | null; longitude?: number | string | null } | null;
};

type Envelope<T> = { success?: boolean; data: T };

export function boostApi(client: AxiosInstance) {
  const id = (boostId: string) => '/business-boosts/' + encodeURIComponent(boostId);
  const get = async <T,>(path: string) => (await client.get<Envelope<T>>(path)).data.data;
  const post = async <T,>(path: string, body: unknown = {}) => (await client.post<Envelope<T>>(path, body)).data.data;
  const patch = async <T,>(path: string, body: unknown) => (await client.patch<Envelope<T>>(path, body)).data.data;
  return {
    packages: () => get<BoostPackage[]>('/business-boosts/packages'),
    list: (limit = 30) => get<BusinessBoost[]>('/business-boosts?limit=' + limit),
    get: (boostId: string) => get<BusinessBoost>(id(boostId)),
    create: (input: CreateBoostInput) => post<BusinessBoost>('/business-boosts', input),
    generateCreatives: (boostId: string) => post<BoostCreative[]>(id(boostId) + '/creatives/generate'),
    creatives: (boostId: string) => get<BoostCreative[]>(id(boostId) + '/creatives'),
    updateCreative: (
      boostId: string,
      creativeId: string,
      body: { headline?: string; primaryText?: string; description?: string; isSelected?: boolean }
    ) => patch<BoostCreative>(id(boostId) + '/creatives/' + encodeURIComponent(creativeId), body),
    stats: (boostId: string) => get<BoostStats>(id(boostId) + '/stats'),
    pay: (
      boostId: string,
      body: { method: 'wallet' | 'rail'; phone_number?: string; stripe_payment_method?: 'checkout' | 'payment_sheet' }
    ) => post<BoostPayResult>(id(boostId) + '/pay', body),
    refund: (boostId: string) => post<{ refunded: number }>(id(boostId) + '/refund'),
    resubmit: (boostId: string) => post<{ status: string }>(id(boostId) + '/resubmit'),
    unspent: (boostId: string, choice: 'extend' | 'wallet') =>
      post<{ choice: string; refunded?: number; extra_days?: number }>(id(boostId) + '/unspent', { choice }),
    locations: async () => {
      const res = await client.get<{ success: boolean; data?: { business_locations?: BoostLocation[] } }>('/business-items/locations');
      return (res.data?.data?.business_locations ?? []).filter((l) => l.is_active !== false);
    },
  };
}

export type BoostApi = ReturnType<typeof boostApi>;

/** The boost API bound to the signed-in client. */
export function useBoostApi(): BoostApi | null {
  const client = useApiClient();
  return useMemo(() => (client ? boostApi(client as unknown as AxiosInstance) : null), [client]);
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

export const boostKeys = {
  packages: 'boosts:packages',
  list: 'boosts:list',
  locations: 'boosts:locations',
  boost: (id: string) => 'boosts:one:' + id,
  creatives: (id: string) => 'boosts:creatives:' + id,
  stats: (id: string) => 'boosts:stats:' + id,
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

export function storeBoost(boost: BusinessBoost): void {
  writeBoostCache(boostKeys.boost(boost.id), boost);
  const list = readBoostCache<BusinessBoost[]>(boostKeys.list);
  if (list) {
    const has = list.value.some((b) => b.id === boost.id);
    writeBoostCache(boostKeys.list, has ? list.value.map((b) => (b.id === boost.id ? boost : b)) : [boost, ...list.value]);
  }
}

export function invalidateBoost(id: string): void {
  cache.delete(boostKeys.boost(id));
  cache.delete(boostKeys.stats(id));
  cache.delete(boostKeys.list);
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

export function useBoostPackages(enabled = true) {
  return useCached<BoostPackage[]>(enabled ? boostKeys.packages : null, enabled ? (a) => a.packages() : null, 60 * 60_000);
}

export function useBoostList() {
  return useCached<BusinessBoost[]>(boostKeys.list, (a) => a.list(30));
}

export function useBoost(id: string | null) {
  const listRow = id ? readBoostCache<BusinessBoost[]>(boostKeys.list)?.value.find((b) => b.id === id) ?? null : null;
  if (id && listRow && !readBoostCache(boostKeys.boost(id))) {
    cache.set(boostKeys.boost(id), { value: listRow, at: 0, gen: getDashboardCacheGeneration() });
  }
  return useCached<BusinessBoost>(id ? boostKeys.boost(id) : null, id ? (a) => a.get(id) : null);
}

export function useBoostCreatives(id: string | null) {
  return useCached<BoostCreative[]>(id ? boostKeys.creatives(id) : null, id ? (a) => a.creatives(id) : null, 5 * 60_000);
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
