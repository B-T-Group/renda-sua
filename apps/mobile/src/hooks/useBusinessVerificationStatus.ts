import { useCallback, useEffect, useState } from 'react';
import {
  businessVerificationApi,
  type BusinessVerificationStatus,
} from '../services/businessVerificationApi';
import {
  DASHBOARD_CACHE_KEYS,
  getDashboardCacheGeneration,
  getVerificationStatusCache,
  setVerificationStatusCache,
  shareInflight,
} from '../utils/dashboardDataCache';

export function useBusinessVerificationStatus(enabled = true) {
  const cached = enabled ? getVerificationStatusCache() : null;
  const [status, setStatus] = useState<BusinessVerificationStatus | null>(
    cached?.value ?? null
  );
  // Start true so consumers do not flash full UI before the first fetch,
  // unless Home (or another screen) already loaded this status.
  const [loading, setLoading] = useState(enabled && !cached);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async (options?: { silent?: boolean }) => {
    if (!enabled) return;
    const silent = options?.silent || !!getVerificationStatusCache();
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const gen = getDashboardCacheGeneration();
    try {
      const res = await shareInflight(DASHBOARD_CACHE_KEYS.verification, () =>
        businessVerificationApi.getStatus()
      );
      if (getDashboardCacheGeneration() !== gen) return;
      if (res.success) {
        setVerificationStatusCache(res.data);
        setStatus(res.data);
      }
    } catch (e) {
      if (getDashboardCacheGeneration() !== gen) return;
      setError(e instanceof Error ? e.message : 'Error');
      if (!silent) setStatus(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { status, loading, error, refetch };
}
