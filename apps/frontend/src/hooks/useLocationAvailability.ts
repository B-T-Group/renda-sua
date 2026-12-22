import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';
import type { PauseDuration } from './useBusinessAvailability';

export type LocationAvailability = {
  location_id: string;
  accepting_orders: boolean;
  paused_until: string | null;
  business_accepting_orders: boolean;
  business_paused_until: string | null;
  effective_accepting: boolean;
};

export function useLocationAvailability(locationId: string | null | undefined) {
  const apiClient = useApiClient();
  const [data, setData] = useState<LocationAvailability | null>(null);
  const [loading, setLoading] = useState(Boolean(locationId));
  const [mutating, setMutating] = useState(false);

  const refresh = useCallback(async () => {
    if (!apiClient || !locationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.get<LocationAvailability & { success: boolean }>(
        `/business-locations/${locationId}/availability`
      );
      setData(res.data);
    } catch {
      // keep last known
    } finally {
      setLoading(false);
    }
  }, [apiClient, locationId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pause = useCallback(
    async (duration: PauseDuration) => {
      if (!apiClient || !locationId) return;
      setMutating(true);
      try {
        const res = await apiClient.post<LocationAvailability>(
          `/business-locations/${locationId}/availability/pause`,
          { duration }
        );
        setData(res.data);
      } finally {
        setMutating(false);
      }
    },
    [apiClient, locationId]
  );

  const resume = useCallback(async () => {
    if (!apiClient || !locationId) return;
    setMutating(true);
    try {
      const res = await apiClient.post<LocationAvailability>(
        `/business-locations/${locationId}/availability/resume`,
        {}
      );
      setData(res.data);
    } finally {
      setMutating(false);
    }
  }, [apiClient, locationId]);

  return { data, loading, mutating, refresh, pause, resume };
}
