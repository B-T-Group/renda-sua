import type { BusinessLocation } from '../types/business/locations';
import { businessApi } from '../services/businessApi';
import {
  getDashboardCacheGeneration,
  shareInflight,
} from './dashboardDataCache';
import {
  cachedLocationsSnapshot,
  getLocationPricingRevision,
  isLocationsCacheFresh,
  reconcileLocationPricing,
  writeLocationsCache,
} from './locationsListCache';

/** Reuse the shared locations cache, including simultaneous requests. */
export async function loadCachedBusinessLocations(): Promise<
  BusinessLocation[]
> {
  const cached = cachedLocationsSnapshot();
  if (cached && isLocationsCacheFresh()) return cached.value;
  return shareInflight('locations:list', async () => {
    const gen = getDashboardCacheGeneration();
    const revision = getLocationPricingRevision();
    const response = await businessApi.locations.list();
    if (!response.success) throw new Error('Failed to load locations');
    const locations = reconcileLocationPricing(
      response.data.business_locations ?? [],
      revision
    );
    if (gen === getDashboardCacheGeneration()) {
      writeLocationsCache(
        locations,
        response.data.primary_address_country ?? null
      );
    }
    return locations;
  });
}
