import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  copiedIdsFromSetupResponse,
  formatSetupStatus,
  normalizeStoreSetupStatus,
  remainingSetupSteps,
  setupLocationName,
  type SetupLocationShape,
} from './storeSetupLocations';

const serverStatus = {
  locationId: 'store-1',
  locationName: 'Chez Awa',
  needsRestaurantChoice: false,
  locations: [
    {
      id: 'store-1',
      name: 'Chez Awa',
      isPrimary: true,
      isRestaurant: false,
      hoursConfirmed: false,
      storeSetupCompleted: false,
      commissionPricingMode: 'included_in_price',
    },
    {
      id: 'restaurant-1',
      name: 'Chez Awa',
      isPrimary: false,
      isRestaurant: true,
      hoursConfirmed: true,
      storeSetupCompleted: true,
      commissionPricingMode: 'added_to_price',
    },
  ],
};

describe('store setup locations', () => {
  it('reads names, identifiers and completion from the API response', () => {
    const result = normalizeStoreSetupStatus(serverStatus) as {
      locations: SetupLocationShape[];
    };
    expect(result.locations).toEqual([
      expect.objectContaining({
        locationId: 'store-1',
        locationName: 'Chez Awa',
        isRestaurant: false,
        completed: false,
      }),
      expect.objectContaining({
        locationId: 'restaurant-1',
        locationName: 'Chez Awa',
        isRestaurant: true,
        completed: true,
      }),
    ]);
    expect(normalizeStoreSetupStatus(result)).toEqual(result);
  });

  it('supports the normalized client shape and the legacy single-location response', () => {
    const legacy = normalizeStoreSetupStatus({
      locationId: 'one',
      locationName: 'Marché',
      completed: false,
      needsRestaurantChoice: true,
      hoursConfirmed: false,
      isRestaurant: false,
    }) as { locations: SetupLocationShape[] };
    expect(legacy.locations[0].locationName).toBe('Marché');
    expect(remainingSetupSteps(legacy.locations[0])).toBe(3);

    const current = normalizeStoreSetupStatus({
      locations: [{ locationId: 'two', locationName: ' Deux ', completed: true }],
    }) as { locations: SetupLocationShape[] };
    expect(current.locations[0]).toMatchObject({
      locationId: 'two',
      locationName: 'Deux',
      completed: true,
    });
    expect(normalizeStoreSetupStatus({ locations: [], missingLocation: true })).toEqual({
      locations: [],
      missingLocation: true,
    });
  });

  it('shows bilingual status and a fallback name', () => {
    const result = normalizeStoreSetupStatus(serverStatus) as {
      locations: SetupLocationShape[];
    };
    const [store, restaurant] = result.locations;
    expect(formatSetupStatus(store, true)).toBe('2 étapes restantes');
    expect(formatSetupStatus(store, false)).toBe('2 steps left');
    expect(formatSetupStatus({ ...store, hoursConfirmed: true }, true)).toBe('1 étape restante');
    expect(formatSetupStatus({ ...store, hoursConfirmed: true }, false)).toBe('1 step left');
    expect(formatSetupStatus(restaurant, true)).toBe('Prête');
    expect(formatSetupStatus(restaurant, false)).toBe('Ready');
    expect(setupLocationName({ locationName: '' }, 'Chez Awa', true)).toBe('Chez Awa');
    expect(setupLocationName({}, null, false)).toBe('Location');
  });

  it('marks only locations that the server actually copied', () => {
    expect(
      copiedIdsFromSetupResponse({ data: { location: { copiedLocationIds: ['restaurant-1'] } } })
    ).toEqual(['restaurant-1']);
    expect(copiedIdsFromSetupResponse({ data: { location: {} } })).toEqual([]);
    expect(copiedIdsFromSetupResponse(null)).toEqual([]);
  });
});

import { loadCachedBusinessLocations } from './cachedBusinessLocations';
import { invalidateLocationsCache, writeLocationsCache } from './locationsListCache';
import type { BusinessLocation } from '../types/business/locations';

const list = vi.hoisted(() => vi.fn());
vi.mock('../services/businessApi', () => ({ businessApi: { locations: { list } } }));

describe('cached business locations', () => {
  beforeEach(() => {
    invalidateLocationsCache();
    list.mockReset();
  });

  it('reuses fresh locations without another request', async () => {
    const location = { id: 'a', name: 'Chez Awa' } as BusinessLocation;
    writeLocationsCache([location], 'CM');
    expect(await loadCachedBusinessLocations()).toEqual([location]);
    expect(list).not.toHaveBeenCalled();
  });

  it('shares simultaneous requests and reloads after invalidation', async () => {
    list.mockResolvedValue({
      success: true,
      data: { business_locations: [{ id: 'a', name: 'Chez Awa' }], primary_address_country: 'CM' },
    });
    await Promise.all([loadCachedBusinessLocations(), loadCachedBusinessLocations()]);
    expect(list).toHaveBeenCalledTimes(1);
    invalidateLocationsCache();
    await loadCachedBusinessLocations();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
