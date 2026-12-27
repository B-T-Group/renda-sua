import { readFileSync } from 'fs';
import { join } from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BusinessLocation } from '../types/business/locations';

import {
  reconcileLocationPricing,
  getLocationPricingRevision,
  invalidateLocationsCache,
  onLocationPricingChanged,
  publishLocationPricingChange,
  readLocationsCache,
  readPrimaryAddressCountry,
  writeLocationsCache,
} from './locationsListCache';

const first = {
  id: 'one',
  name: 'One',
  is_primary: true,
  commission_pricing_mode: 'added_to_price',
} as BusinessLocation;
const second = {
  id: 'two',
  name: 'Two',
  is_primary: false,
  commission_pricing_mode: 'added_to_price',
} as BusinessLocation;

describe('location pricing cache', () => {
  beforeEach(() => {
    invalidateLocationsCache();
   });

  it('updates only the changed location and notifies subscribers until they unsubscribe', () => {
    writeLocationsCache([first, second], 'CM');
    const listener = vi.fn();
    const unsubscribe = onLocationPricingChanged(listener);

    publishLocationPricingChange({ locationId: 'two', mode: 'included_in_price' }, []);

    expect(readLocationsCache()?.map((l) => [l.id, l.commission_pricing_mode])).toEqual([
      ['one', 'added_to_price'],
      ['two', 'included_in_price'],
    ]);
    expect(readPrimaryAddressCountry()).toBe('CM');
    expect(listener).toHaveBeenCalledWith({ locationId: 'two', mode: 'included_in_price' });

    unsubscribe();
    publishLocationPricingChange({ locationId: 'two', mode: 'added_to_price' }, []);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('populates an empty cache from the locations already loaded by the editor', () => {
    publishLocationPricingChange(
      { locationId: 'one', mode: 'included_in_price' },
      [first, second],
      'CM'
    );
    expect(readLocationsCache()?.[0].commission_pricing_mode).toBe('included_in_price');
    expect(readPrimaryAddressCountry()).toBe('CM');
  });

  it('does not let a request started before saving restore the old pricing model', () => {
    const before = getLocationPricingRevision();
    publishLocationPricingChange({ locationId: 'one', mode: 'included_in_price' }, [first], 'CM');

    expect(reconcileLocationPricing([first], before)[0].commission_pricing_mode).toBe(
      'included_in_price'
    );
    expect(readLocationsCache()?.[0].commission_pricing_mode).toBe('included_in_price');
    expect(getLocationPricingRevision()).toBe(before + 1);

    // A later request reflects the server, including changes made on another device.
    expect(
      reconcileLocationPricing([first], getLocationPricingRevision())[0].commission_pricing_mode
    ).toBe('added_to_price');
  });

  it('connects the shared phone and tablet location overview to the pricing editor', () => {
    const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
    expect(read('components/business/locations/LocationDetailView.tsx')).toContain(
      "openSection('commission-pricing')"
    );
    expect(read('screens/business/BusinessLocationSectionScreen.tsx')).toContain(
      "section === 'commission-pricing' ? <CommissionPricingEditor form={form} />"
    );
    expect(read('components/business/locations/LocationsHub.tsx')).toContain(
      '<BusinessLocationSectionScreen'
    );
  });
});
