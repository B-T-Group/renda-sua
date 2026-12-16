import { readLocationRestaurantSettings } from './locationRestaurantSettingsQuery';
import type { LocationRestaurantSettings } from './locationRestaurantSettingsQuery';
import { useCallback, useEffect, useState } from 'react';
import useGraphQLClient from './useGraphQLClient';

export const CUISINE_LABEL_MAX_LENGTH = 60;

export function useLocationRestaurantSettings(locationId: string | undefined) {
  const { client } = useGraphQLClient();
  const [settings, setSettings] = useState<LocationRestaurantSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!client || !locationId) return;
    setLoading(true);
    setFailed(false);
    try {
      setSettings(await readLocationRestaurantSettings(client, locationId));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [client, locationId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { settings, setSettings, loading: loading || (!client && !failed), failed, reload: load };
}

export type { LocationRestaurantSettings } from './locationRestaurantSettingsQuery';
