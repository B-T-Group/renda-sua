import { useCallback, useEffect, useState } from 'react';
import { businessApi } from '../../services/businessApi';
import type { DashboardAggregates } from '../../types/business/dashboard';
import {
  DASHBOARD_CACHE_KEYS,
  getDashboardAggregatesCache,
  getDashboardCacheGeneration,
  setDashboardAggregatesCache,
  shareInflight,
} from '../../utils/dashboardDataCache';

export function useDashboardAggregates(enabled = true) {
  const cached = enabled ? getDashboardAggregatesCache() : null;
  const [data, setData] = useState<DashboardAggregates | null>(cached?.value ?? null);
  const [loading, setLoading] = useState(enabled && !cached);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    if (!enabled) return;
    const silent = options?.silent || !!getDashboardAggregatesCache();
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    const gen = getDashboardCacheGeneration();
    try {
      const res = await shareInflight(DASHBOARD_CACHE_KEYS.aggregates, () =>
        businessApi.dashboard.getAggregates()
      );
      if (getDashboardCacheGeneration() !== gen) return;
      if (res.success && res.data) {
        setDashboardAggregatesCache(res.data);
        setData(res.data);
      } else if (!silent) {
        setData(null);
      }
    } catch (e: unknown) {
      if (getDashboardCacheGeneration() !== gen) return;
      setError(e instanceof Error ? e.message : 'Failed to load dashboard');
      if (!silent) setData(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, loading, error, refresh };
}
