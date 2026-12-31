import { useCallback, useEffect, useState } from 'react';
import { invalidateLocationsCache } from '../../utils/locationsListCache';
import {
  fetchLocationRestaurant,
  saveLocationRestaurant,
  type LocationRestaurantSettings,
} from '../../services/locationRestaurantApi';

function ownerOnly(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 403;
}

/**
 * Restaurant settings of one location. `settings` stays null for non-owners (Hasura returns
 * no row) and while loading; screens hide the restaurant controls then.
 */
export function useLocationRestaurant(locationId: string | undefined, enabled = true) {
  const [settings, setSettings] = useState<LocationRestaurantSettings | null>(null);
  const [loading, setLoading] = useState(Boolean(enabled && locationId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<'owner_only' | 'failed' | null>(null);

  useEffect(() => {
    if (!enabled || !locationId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchLocationRestaurant(locationId)
      .then((next) => {
        if (!cancelled) setSettings(next);
      })
      .catch(() => {
        if (!cancelled) setSettings(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, locationId]);

  const save = useCallback(
    async (next: { is_restaurant?: boolean; cuisine_label?: string | null }): Promise<boolean> => {
      if (!locationId) return false;
      setSaving(true);
      setError(null);
      try {
        setSettings(await saveLocationRestaurant(locationId, next));
        invalidateLocationsCache();
        return true;
      } catch (e: unknown) {
        setError(ownerOnly(e) ? 'owner_only' : 'failed');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [locationId]
  );

  return { settings, loading, saving, error, save };
}
