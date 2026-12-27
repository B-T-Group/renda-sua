import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

export interface PublicAgentDelivery {
  agentShareBasePercent: number;
  agentSharePerKmPercent: number;
}

export interface PublicAgentReferral {
  currency: string;
  salePercent: number | null;
  netProfitPercent?: number;
}

export interface PublicAgentEarnings {
  countryCode: string | null;
  currency: string;
  delivery: PublicAgentDelivery;
  referral: PublicAgentReferral;
}

type EarningsApi = {
  get: <T>(
    url: string,
    config?: { params?: Record<string, string> }
  ) => Promise<{ data: T }>;
};

type CacheEntry = {
  earnings: PublicAgentEarnings;
  expiresAt: number;
};

const CACHE_TTL_MS = 60_000;
const earningsCache = new Map<string, CacheEntry>();
const inflightByKey = new Map<string, Promise<PublicAgentEarnings>>();

export function resetPublicAgentEarningsCache() {
  earningsCache.clear();
  inflightByKey.clear();
}

function cacheKey(countryCode?: string | null): string {
  return (countryCode ?? '').trim().toUpperCase() || '_default';
}

function readFreshCache(
  countryCode?: string | null
): PublicAgentEarnings | null {
  const entry = earningsCache.get(cacheKey(countryCode));
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry.earnings;
}

async function requestEarnings(
  api: EarningsApi,
  countryCode?: string | null
): Promise<PublicAgentEarnings> {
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
      data: PublicAgentEarnings;
      message?: string;
    }>('/marketplace/agent-earnings', { params })
    .then(({ data }) => {
      if (!data.success || !data.data) {
        throw new Error(data.message || 'Failed to load agent earnings');
      }
      earningsCache.set(key, {
        earnings: data.data,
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

export function usePublicAgentEarnings(countryCode?: string | null) {
  const api = useApiClient();
  const key = cacheKey(countryCode);
  const [earnings, setEarnings] = useState<PublicAgentEarnings | null>(() =>
    readFreshCache(countryCode)
  );
  const [loading, setLoading] = useState(() => !readFreshCache(countryCode));
  const [error, setError] = useState<string | null>(null);

  const fetchEarnings = useCallback(async () => {
    const cached = readFreshCache(countryCode);
    if (cached) {
      setEarnings(cached);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setEarnings(await requestEarnings(api, countryCode));
    } catch (err: any) {
      setError(err?.message || 'Failed to load agent earnings');
      setEarnings(null);
    } finally {
      setLoading(false);
    }
  }, [api, countryCode]);

  useEffect(() => {
    setEarnings(readFreshCache(countryCode));
    setLoading(!readFreshCache(countryCode));
    setError(null);
    void fetchEarnings();
  }, [fetchEarnings, key, countryCode]);

  return { earnings, loading, error, refetch: fetchEarnings };
}
