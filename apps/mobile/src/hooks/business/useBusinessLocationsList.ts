import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { businessApi } from '../../services/businessApi';
import type { BusinessLocation } from '../../types/business/locations';
import {
  getDashboardCacheGeneration,
  shareInflight,
} from '../../utils/dashboardDataCache';
import { sortLocations } from '../../utils/businessLocationStats';
import {
  applyLocationPricingChange,
  cachedLocationsSnapshot,
  getLocationPricingRevision,
  invalidateLocationsCache,
  onLocationPricingChanged,
  reconcileLocationPricing,
  isLocationsCacheFresh,
  readLocationsCache,
  readPrimaryAddressCountry,
  writeLocationsCache,
} from '../../utils/locationsListCache';

export {
  invalidateLocationsCache,
  readLocationsCache,
  writeLocationsCache,
} from '../../utils/locationsListCache';

export async function fetchBusinessLocations(): Promise<BusinessLocation[]> {
  const gen = getDashboardCacheGeneration();
  const revision = getLocationPricingRevision();
  const response = await businessApi.locations.list();
  const locations = response.success
    ? reconcileLocationPricing(response.data.business_locations ?? [], revision)
    : [];
  const country = response.success
    ? (response.data.primary_address_country ?? null)
    : null;
  if (gen === getDashboardCacheGeneration()) writeLocationsCache(locations, country);
  return sortLocations(locations);
}

/** Locations list only. Does not load stats, accounts, or per-row agents. */
export function useBusinessLocationsList() {
  const cached = readLocationsCache();
  const [locations, setLocations] = useState<BusinessLocation[]>(cached ?? []);
  const [primaryAddressCountry, setPrimaryAddressCountry] = useState<string | null>(
    readPrimaryAddressCountry()
  );
  const [loading, setLoading] = useState(!cached);
  const [loaded, setLoaded] = useState(Boolean(cached));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    const snapshot = cachedLocationsSnapshot();
    if (!force && isLocationsCacheFresh() && snapshot) {
      setLocations(snapshot.value);
      setPrimaryAddressCountry(snapshot.primaryAddressCountry);
      setLoaded(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const revision = getLocationPricingRevision();
    try {
      const rows = await shareInflight('locations:list', fetchBusinessLocations);
      setLocations(reconcileLocationPricing(rows, revision));
      setPrimaryAddressCountry(readPrimaryAddressCountry());
      setLoaded(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load locations');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(
    () =>
      onLocationPricingChanged((change) => {
        setLocations((prev) => applyLocationPricingChange(prev, change));
      }),
    []
  );

  return {
    locations,
    primaryAddressCountry,
    loading,
    loaded,
    error,
    refresh: () => load(true),
  };
}
