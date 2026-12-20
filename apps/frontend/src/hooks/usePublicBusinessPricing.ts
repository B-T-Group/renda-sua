import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

export interface PublicBusinessPlanRate {
  id: 'STANDARD';
  commissionPercent: number;
}

export interface PublicBusinessPricing {
  countryCode: string | null;
  itemCommissionPercent: number;
  restaurantCommissionPercent: number;
  plans: PublicBusinessPlanRate[];
  launchPromo: null;
}

type PricingApi = {
  get: <T>(
    url: string,
    config?: { params?: Record<string, string> }
  ) => Promise<{ data: T }>;
};

type CacheEntry = {
  pricing: PublicBusinessPricing;
  expiresAt: number;
};

const CACHE_TTL_MS = 60_000;
const pricingCache = new Map<string, CacheEntry>();
const inflightByKey = new Map<string, Promise<PublicBusinessPricing>>();

export function resetPublicBusinessPricingCache() {
  pricingCache.clear();
  inflightByKey.clear();
}

function cacheKey(countryCode?: string | null): string {
  return (countryCode ?? '').trim().toUpperCase() || '_default';
}

function readFreshCache(
  countryCode?: string | null
): PublicBusinessPricing | null {
  const entry = pricingCache.get(cacheKey(countryCode));
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry.pricing;
}

async function requestPricing(
  api: PricingApi,
  countryCode?: string | null
): Promise<PublicBusinessPricing> {
  const key = cacheKey(countryCode);
  const existing = inflightByKey.get(key);
  if (existing) return existing;

  const params =
    countryCode && countryCode.trim()
      ? { countryCode: countryCode.trim().toUpperCase() }
      : undefined;

  const promise = api
    .get<{
      success: boolean;
      data: PublicBusinessPricing;
      message?: string;
    }>('/marketplace/business-pricing', { params })
    .then(({ data }) => {
      if (!data.success || !data.data) {
        throw new Error(data.message || 'Failed to load business pricing');
      }
      pricingCache.set(key, {
        pricing: data.data,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return data.data;
    })
    .finally(() => {
      inflightByKey.delete(key);
    });

  inflightByKey.set(key, promise);
  return promise;
}

export function usePublicBusinessPricing(
  countryCode?: string | null,
  options: { enabled?: boolean } = {}
) {
  const enabled = options.enabled ?? true;
  const api = useApiClient();
  const key = cacheKey(countryCode);
  const [pricing, setPricing] = useState<PublicBusinessPricing | null>(() =>
    readFreshCache(countryCode)
  );
  const [loading, setLoading] = useState(() => !readFreshCache(countryCode));
  const [error, setError] = useState<string | null>(null);

  const fetchPricing = useCallback(async () => {
    const cached = readFreshCache(countryCode);
    if (cached) {
      setPricing(cached);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await requestPricing(api, countryCode);
      setPricing(result);
    } catch (err: any) {
      setError(err?.message || 'Failed to load business pricing');
      setPricing(null);
    } finally {
      setLoading(false);
    }
  }, [api, countryCode]);

  useEffect(() => {
    if (!enabled) {
      // Caller is still resolving which market to price; do not fetch a default.
      setLoading(true);
      return;
    }
    const cached = readFreshCache(countryCode);
    setPricing(cached);
    setLoading(!cached);
    setError(null);
    void fetchPricing();
  }, [fetchPricing, key, countryCode, enabled]);

  return { pricing, loading, error, refetch: fetchPricing };
}
