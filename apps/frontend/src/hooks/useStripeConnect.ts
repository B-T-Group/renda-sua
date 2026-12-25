import { useCallback, useEffect, useState } from 'react';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useApiClient } from './useApiClient';

export interface StripeConnectStatus {
  connected: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  status: string;
  paymentRail?: 'stripe' | 'mobile_money';
}

const STRIPE_CONNECT_CACHE_TTL_MS = 10_000;
let cachedStripeStatus: {
  value: StripeConnectStatus;
  updatedAt: number;
  apiClient: unknown;
} | null = null;
let inflightStripeStatus: {
  promise: Promise<StripeConnectStatus>;
  apiClient: unknown;
} | null = null;

export function clearStripeConnectCache(): void {
  cachedStripeStatus = null;
  inflightStripeStatus = null;
}

export function useStripeConnect(enabled = true) {
  const apiClient = useApiClient();
  const { isAuthenticated, isSessionReady } = useSessionAuth();
  // Guests never have a Connect account — skip /stripe-connect/status.
  const shouldFetch = enabled && isAuthenticated && isSessionReady;
  const freshCached =
    shouldFetch &&
    cachedStripeStatus &&
    cachedStripeStatus.apiClient === apiClient &&
    Date.now() - cachedStripeStatus.updatedAt < STRIPE_CONNECT_CACHE_TTL_MS
      ? cachedStripeStatus.value
      : null;

  const [status, setStatus] = useState<StripeConnectStatus | null>(freshCached);
  const [loading, setLoading] = useState(!!shouldFetch && !freshCached);
  const [settled, setSettled] = useState(!enabled || !!freshCached);
  const [error, setError] = useState<string | null>(null);

  // Clear cache when session logs out.
  useEffect(() => {
    if (isSessionReady && !isAuthenticated) {
      clearStripeConnectCache();
    }
  }, [isAuthenticated, isSessionReady]);

  // Same-render reset when enablement changes, so callers never see a stale
  // "settled" default (isStripeRail is false until the first status arrives).
  const [prevEnabled, setPrevEnabled] = useState(enabled);
  const [prevShouldFetch, setPrevShouldFetch] = useState(shouldFetch);
  if (enabled !== prevEnabled || shouldFetch !== prevShouldFetch) {
    setPrevEnabled(enabled);
    setPrevShouldFetch(shouldFetch);
    if (!enabled) {
      setLoading(false);
      setSettled(true);
    } else if (shouldFetch) {
      if (freshCached) {
        setStatus(freshCached);
        setLoading(false);
        setSettled(true);
      } else {
        setLoading(true);
        setSettled(false);
      }
    } else if (!isSessionReady) {
      setLoading(false);
      setSettled(false);
    } else {
      setLoading(false);
      setSettled(true);
    }
  }

  const fetchStatus = useCallback(
    async (force = false): Promise<void> => {
      if (!shouldFetch) {
        setLoading(false);
        if (!enabled || (isSessionReady && !isAuthenticated)) {
          setSettled(true);
        }
        return;
      }
      if (
        !force &&
        cachedStripeStatus &&
        cachedStripeStatus.apiClient === apiClient &&
        Date.now() - cachedStripeStatus.updatedAt < STRIPE_CONNECT_CACHE_TTL_MS
      ) {
        setStatus(cachedStripeStatus.value);
        setLoading(false);
        setSettled(true);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        let promise: Promise<StripeConnectStatus>;
        if (!force && inflightStripeStatus && inflightStripeStatus.apiClient === apiClient) {
          promise = inflightStripeStatus.promise;
        } else {
          promise = apiClient
            .get('/stripe-connect/status')
            .then((response) => {
              const data = response.data.data as StripeConnectStatus;
              cachedStripeStatus = { value: data, updatedAt: Date.now(), apiClient };
              return data;
            })
            .finally(() => {
              if (inflightStripeStatus?.promise === promise) {
                inflightStripeStatus = null;
              }
            });
          inflightStripeStatus = { promise, apiClient };
        }
        const data = await promise;
        setStatus(data);
      } catch (err: any) {
        setError(err.response?.data?.message || err.message);
      } finally {
        setLoading(false);
        setSettled(true);
      }
    },
    [apiClient, shouldFetch, enabled, isSessionReady, isAuthenticated]
  );

  const startOnboarding = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.post('/stripe-connect/account-link', {});
      const url = response.data.data?.url;
      if (url) {
        window.location.href = url;
      }
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to start Stripe onboarding'
      );
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  const openDashboard = useCallback(async (): Promise<void> => {
    try {
      const response = await apiClient.post('/stripe-connect/login-link', {});
      const url = response.data.data?.url;
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || err.message);
    }
  }, [apiClient]);

  useEffect(() => {
    void fetchStatus(false);
  }, [fetchStatus]);

  const refetchStatus = useCallback(() => fetchStatus(true), [fetchStatus]);

  return {
    status,
    loading,
    settled,
    error,
    fetchStatus: refetchStatus,
    startOnboarding,
    openDashboard,
  };
}
