import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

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

function errorText(err: any, fallback: string): string {
  const message = err?.response?.data?.message;
  if (Array.isArray(message) && message.length) return String(message[0]);
  return typeof message === 'string' && message ? message : fallback;
}

/** Pickup window and return buffer settings for the signed-in business (GET/PATCH /rentals/business/settings). */
export function useRentalBufferSettings() {
  const api = useApiClient();
  const [settings, setSettings] = useState<RentalBufferSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<SettingsResponse>('/rentals/business/settings');
      setSettings(data.data?.settings ?? null);
      setError(null);
    } catch (err: any) {
      setError(errorText(err, 'Failed to load rental rules'));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveBusiness = useCallback(
    async (body: RentalBufferColumns) => {
      const { data } = await api.patch<SettingsResponse>('/rentals/business/settings', body);
      if (data.data?.settings) setSettings(data.data.settings);
    },
    [api]
  );

  const saveLocation = useCallback(
    async (locationId: string, body: RentalBufferColumns) => {
      await api.patch(`/business-items/locations/${locationId}`, body);
      await load();
    },
    [api, load]
  );

  return { settings, loading, error, reload: load, saveBusiness, saveLocation, errorText };
}
