import { describe, expect, it } from 'vitest';
import type { BusinessLocation } from '../types/business/locations';
import {
  canSubmitWorkingHours,
  currencyForCountryCode,
  getPrimaryLocationSetupPrefill,
  PRESET_EVERY_DAY_HOURS,
  PRESET_MON_SAT_HOURS,
  resolveWorkingHoursPayload,
  samplePriceForCurrency,
} from './locationSetupHelpers';

function makeLocation(overrides: Partial<BusinessLocation> = {}): BusinessLocation {
  return {
    id: 'loc-1',
    name: 'Maison Awa - Akwa',
    is_active: true,
    is_primary: true,
    location_type: 'store',
    address: {
      address_line_1: 'Rue Joss',
      city: 'Douala',
      state: 'LT',
      country: 'CM',
    },
    commission_pricing_mode: 'included_in_price',
    hours_confirmed: true,
    operating_hours: {
      monday: { open: '10:00', close: '20:00' },
      sunday: { closed: true },
    },
    ...overrides,
  };
}

describe('locationSetupHelpers', () => {
  it('prefills commission mode and confirmed hours from primary location', () => {
    const prefill = getPrimaryLocationSetupPrefill([makeLocation()]);
    expect(prefill.hasPrimaryLocation).toBe(true);
    expect(prefill.primaryLocationName).toBe('Maison Awa - Akwa');
    expect(prefill.commissionPricingMode).toBe('included_in_price');
    expect(prefill.primaryConfirmedHours).toEqual({
      monday: { open: '10:00', close: '20:00' },
      sunday: { closed: true },
    });
  });

  it('does NOT prefill hours when primary location has hours_confirmed === false', () => {
    const prefill = getPrimaryLocationSetupPrefill([
      makeLocation({ hours_confirmed: false }),
    ]);
    expect(prefill.hasPrimaryLocation).toBe(true);
    expect(prefill.commissionPricingMode).toBe('included_in_price');
    expect(prefill.primaryConfirmedHours).toBeNull();
  });

  it('resolves working hours payload for presets, primary, custom, and skip', () => {
    expect(resolveWorkingHoursPayload('skip', PRESET_MON_SAT_HOURS)).toBeUndefined();
    expect(resolveWorkingHoursPayload('mon_sat', PRESET_EVERY_DAY_HOURS)).toEqual(
      PRESET_MON_SAT_HOURS
    );
    expect(resolveWorkingHoursPayload('every_day', PRESET_MON_SAT_HOURS)).toEqual(
      PRESET_EVERY_DAY_HOURS
    );
    const primary = { monday: { open: '10:00', close: '18:00' } };
    expect(resolveWorkingHoursPayload('primary', PRESET_MON_SAT_HOURS, primary)).toEqual(
      primary
    );
  });

  it('blocks all-closed custom hours for restaurants while allowing skip or retail', () => {
    const allClosed = {
      monday: { closed: true },
      tuesday: { closed: true },
      wednesday: { closed: true },
      thursday: { closed: true },
      friday: { closed: true },
      saturday: { closed: true },
      sunday: { closed: true },
    };
    expect(canSubmitWorkingHours('custom', allClosed, null, true)).toBe(false);
    expect(canSubmitWorkingHours('custom', allClosed, null, false)).toBe(true);
    expect(canSubmitWorkingHours('skip', allClosed, null, true)).toBe(true);
  });

  it('maps country codes to currencies and sample prices', () => {
    expect(currencyForCountryCode('CM')).toBe('XAF');
    expect(currencyForCountryCode('CA')).toBe('CAD');
    expect(currencyForCountryCode('CA', 'USD')).toBe('USD');
    expect(samplePriceForCurrency('XAF')).toBe(10000);
    expect(samplePriceForCurrency('CAD')).toBe(20);
  });
});
