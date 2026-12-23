import { useCallback, useEffect, useState } from 'react';
import type { LocationAggregate } from '../utils/businessLocationStats';
import {
  dashboardCacheKeys,
  isDashboardCacheFresh,
  readDashboardCache,
  shareInflight,
  writeDashboardCache,
} from '../utils/dashboardDataCache';
import { useApiClient } from './useApiClient';

const CACHE_KEY = dashboardCacheKeys.locationAggregates('self');

/**
 * Per-location stats for a location overview. A failure never hides
 * settings: `failed` is true and numbers show a dash.
 */
export function useLocationAggregates(enabled: boolean) {
  const api = useApiClient();
  const cached = readDashboardCache<Record<string, LocationAggregate>>(CACHE_KEY);
  const [byId, setById] = useState<Record<string, LocationAggregate>>(cached?.value ?? {});
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async (force = false) => {
    if (!api || !enabled) return;
    const hit = readDashboardCache<Record<string, LocationAggregate>>(CACHE_KEY);
    if (!force && hit && isDashboardCacheFresh(CACHE_KEY)) {
      setById(hit.value);
      setFailed(false);
      return;
    }
    setLoading(!hit);
    try {
      const rows = await shareInflight(CACHE_KEY, async () => {
        const res = await api.get<{
          success?: boolean;
          data?: { locations?: LocationAggregate[] };
        }>('/dashboard/location-aggregates');
        if (res.data?.success === false) throw new Error('stats failed');
        return res.data?.data?.locations ?? [];
      });
      const next = Object.fromEntries(rows.map((row) => [row.locationId, row]));
      setById(next);
      writeDashboardCache(CACHE_KEY, next);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [api, enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { statsByLocation: byId, loading, failed, refresh: () => refresh(true) };
}
