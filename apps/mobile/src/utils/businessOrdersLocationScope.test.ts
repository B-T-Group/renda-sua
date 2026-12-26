import { describe, expect, it } from 'vitest';
import {
  lockedDelegateOrdersScope,
  ownerOrdersLocationScope,
} from './businessOrdersLocationScope';

const loc = (id: string, name: string) => ({ id, name });

describe('lockedDelegateOrdersScope', () => {
  it('keeps the grant location and never lists stores or pauses every store', () => {
    const scope = lockedDelegateOrdersScope('loc-grant', 'Akwa');
    expect(scope).toEqual({
      locationId: 'loc-grant',
      locationName: 'Akwa',
      locations: [],
      showPicker: false,
      showLocationOnRow: false,
      pauseAllLocations: false,
      pauseLocationId: 'loc-grant',
      pauseLocationName: 'Akwa',
    });
  });
});

describe('ownerOrdersLocationScope', () => {
  it('hides the picker for a single loaded store and pauses that store', () => {
    const scope = ownerOrdersLocationScope({
      locations: [loc('loc-1', 'Akwa')],
      loaded: true,
    });
    expect(scope.locationId).toBeUndefined();
    expect(scope.showPicker).toBe(false);
    expect(scope.showLocationOnRow).toBe(false);
    expect(scope.pauseAllLocations).toBe(false);
    expect(scope.pauseLocationId).toBe('loc-1');
    expect(scope.pauseLocationName).toBe('Akwa');
  });

  it('shows every store until one is picked, then filters and pauses that store', () => {
    const locations = [loc('loc-1', 'Akwa'), loc('loc-2', 'Bonanjo')];
    const all = ownerOrdersLocationScope({ locations, loaded: true });
    expect(all.locationId).toBeUndefined();
    expect(all.showPicker).toBe(true);
    expect(all.showLocationOnRow).toBe(true);
    expect(all.pauseAllLocations).toBe(true);
    expect(all.pauseLocationId).toBeUndefined();

    const picked = ownerOrdersLocationScope({
      locations,
      loaded: true,
      selectedId: 'loc-2',
    });
    expect(picked.locationId).toBe('loc-2');
    expect(picked.locationName).toBe('Bonanjo');
    expect(picked.showLocationOnRow).toBe(false);
    expect(picked.pauseAllLocations).toBe(false);
    expect(picked.pauseLocationId).toBe('loc-2');
  });

  it('does not treat an unloaded list as a single-store owner', () => {
    const scope = ownerOrdersLocationScope({
      locations: [loc('loc-1', 'Akwa')],
      loaded: false,
      selectedId: 'loc-1',
      routeLocationName: 'Akwa',
    });
    expect(scope.showPicker).toBe(false);
    expect(scope.locationId).toBe('loc-1');
    expect(scope.pauseLocationId).toBe('loc-1');
  });

  it('keeps a stale selected id as the orders filter', () => {
    const scope = ownerOrdersLocationScope({
      locations: [loc('loc-1', 'Akwa'), loc('loc-2', 'Bonanjo')],
      loaded: true,
      selectedId: 'loc-gone',
      routeLocationName: 'Old store',
    });
    expect(scope.locationId).toBe('loc-gone');
    expect(scope.locationName).toBe('Old store');
    expect(scope.pauseLocationId).toBe('loc-gone');
  });
});
