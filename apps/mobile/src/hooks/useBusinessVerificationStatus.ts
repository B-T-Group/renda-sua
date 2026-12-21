import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  businessVerificationApi,
  type BusinessVerificationStatus,
} from '../services/businessVerificationApi';
import {
  DASHBOARD_CACHE_KEYS,
  getDashboardCacheGeneration,
  getVerificationStatusCache,
  setVerificationStatusCache,
  getVerificationStatusEpoch,
  isVerificationStatusOutdated,
  shareInflight,
  settleVerificationStatusOutdated,
  subscribeVerificationStatusOutdated,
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

  const refetch = useCallback(async function refetchStatus(options?: { silent?: boolean }): Promise<void> {
    if (!enabled) return;
    const silent = options?.silent || !!getVerificationStatusCache();
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const gen = getDashboardCacheGeneration();
    const outdatedAtStart = isVerificationStatusOutdated();
    const epoch = getVerificationStatusEpoch();
    let superseded = false;
    try {
      const res = await shareInflight(DASHBOARD_CACHE_KEYS.verification, () =>
        businessVerificationApi.getStatus()
      );
      if (getDashboardCacheGeneration() !== gen) return;
      // The contract changed while this request was in flight: drop its
      // (possibly older) answer. The follow-up request settles the flag.
      if (getVerificationStatusEpoch() !== epoch) {
        superseded = true;
      } else if (res.success) {
        setVerificationStatusCache(res.data);
        setStatus(res.data);
      }
    } catch (e) {
      if (getDashboardCacheGeneration() !== gen) return;
      setError(e instanceof Error ? e.message : 'Error');
      if (!silent) setStatus(null);
    } finally {
      if (!silent) setLoading(false);
      // Success or failure: never leave the setup card skeleton stuck.
      if (!superseded) settleVerificationStatusOutdated(outdatedAtStart);
    }
    if (superseded && getDashboardCacheGeneration() === gen) {
      await refetchStatus({ silent: true });
    }
  }, [enabled]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const outdated = useSyncExternalStore(
    subscribeVerificationStatusOutdated,
    isVerificationStatusOutdated,
    isVerificationStatusOutdated
  );

  // The status can be marked outdated while no request is in flight (e.g. Home
  // regained focus and skipped its refresh because the cache was still fresh,
  // then the agreement screen marked it on the way out). Refetch once so the
  // setup card skeleton never stays up. Concurrent callers share one request.
  useEffect(() => {
    if (enabled && outdated) {
      void refetch({ silent: true });
    }
  }, [enabled, outdated, refetch]);


  return { status, loading, error, refetch, outdated };
}
