import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/apiClient';

export type RentalBufferSource = 'listing' | 'location' | 'business' | 'country' | 'global' | 'fallback';

export interface RentalBufferColumns {
  rental_pickup_window_hours: number | null;
  rental_return_buffer_hours: number | null;
}

export interface RentalBufferEffective {
  pickup_window_hours: number;
  pickup_window_source: RentalBufferSource;
  return_buffer_hours: number;
  return_buffer_source: RentalBufferSource;
  country_code: string | null;
}

export interface RentalBufferLocationSettings extends RentalBufferColumns {
  id: string;
  name: string;
  is_primary: boolean;
  effective: RentalBufferEffective;
}

export interface RentalBufferSettings {
  enabled: boolean;
  platform_defaults: RentalBufferEffective;
  business: RentalBufferColumns;
  locations: RentalBufferLocationSettings[];
}

interface SettingsResponse {
  success: boolean;
  data?: { settings: RentalBufferSettings };
}

export function bufferErrorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Pickup window and return buffer settings for the signed-in business (GET/PATCH /rentals/business/settings). */
export function useRentalBufferSettings() {
  const [settings, setSettings] = useState<RentalBufferSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<SettingsResponse>('/rentals/business/settings');
      setSettings(res.data?.settings ?? null);
      setError(null);
    } catch (err: unknown) {
      setError(bufferErrorText(err, 'Failed to load rental rules'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveBusiness = useCallback(async (body: RentalBufferColumns) => {
    const res = await api.patch<SettingsResponse>('/rentals/business/settings', body);
    if (res.data?.settings) setSettings(res.data.settings);
  }, []);

  const saveLocation = useCallback(
    async (locationId: string, body: RentalBufferColumns) => {
      await api.patch(`/business-items/locations/${encodeURIComponent(locationId)}`, body);
      await load();
    },
    [load]
  );

  return { settings, loading, error, reload: load, saveBusiness, saveLocation };
}
