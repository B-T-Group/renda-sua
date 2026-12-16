import { useCallback, useEffect, useState } from 'react';
import type { LocationAggregate } from '../utils/businessLocationStats';
import { useApiClient } from './useApiClient';

/**
 * Per-location stats for the Locations page. A failure never hides the
 * locations: `failed` is true and cards render without numbers.
 */
export function useLocationAggregates(enabled: boolean) {
  const api = useApiClient();
  const [byId, setById] = useState<Record<string, LocationAggregate>>({});
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!api || !enabled) return;
    setLoading(true);
    try {
      const res = await api.get<{
        success?: boolean;
        data?: { locations?: LocationAggregate[] };
      }>('/dashboard/location-aggregates');
      const rows = res.data?.data?.locations ?? [];
      setById(Object.fromEntries(rows.map((row) => [row.locationId, row])));
      setFailed(res.data?.success === false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [api, enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { statsByLocation: byId, loading, failed, refresh };
}
