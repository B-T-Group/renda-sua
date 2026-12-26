import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BusinessLocation } from '../types/business/locations';
import {
  invalidateLocationsCache,
  isLocationsCacheFresh,
  readLocationsCache,
  readPrimaryAddressCountry,
  writeLocationsCache,
} from './locationsListCache';

const loc = (id: string, name: string, primary = false): BusinessLocation =>
  ({
    id,
    name,
    is_active: true,
    is_primary: primary,
    location_type: 'store',
    address: { address_line_1: 'x', city: 'Douala', state: 'LT', country: 'CM' },
  }) as BusinessLocation;

describe('locationsListCache', () => {
  afterEach(() => {
    invalidateLocationsCache();
    vi.useRealTimers();
  });

  it('sorts primary first and remembers the primary country', () => {
    writeLocationsCache(
      [loc('b', 'Bonanjo'), loc('a', 'Akwa', true)],
      'CM'
    );
    expect(readLocationsCache()?.map((row) => row.id)).toEqual(['a', 'b']);
    expect(readPrimaryAddressCountry()).toBe('CM');
  });

  it('is fresh inside 10s and stale at the window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    writeLocationsCache([loc('a', 'Akwa', true)], 'CM');
    expect(isLocationsCacheFresh()).toBe(true);
    vi.setSystemTime(1_700_000_000_000 + 9_999);
    expect(isLocationsCacheFresh()).toBe(true);
    vi.setSystemTime(1_700_000_000_000 + 10_000);
    expect(isLocationsCacheFresh()).toBe(false);
  });

  it('drops every store on logout so the next session cannot paint the previous list', () => {
    writeLocationsCache([loc('a', 'Akwa', true)], 'CM');
    invalidateLocationsCache();
    expect(readLocationsCache()).toBeNull();
    expect(readPrimaryAddressCountry()).toBeNull();
    expect(isLocationsCacheFresh()).toBe(false);
  });
});
