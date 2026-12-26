import { buildSteps } from './buildSteps';
import {
  DEFAULT_SIGNUP_VALUES,
  mainInterestFromIntent,
  type PersonaId,
} from './types';
import { resolveRestoredIsRestaurant } from './useSignupWizard';

describe('buildSteps', () => {
  const cases: Array<{
    personas: PersonaId[];
    expectStore: boolean;
    expectFocus?: boolean;
    expectedLength: number;
  }> = [
    { personas: ['client'], expectStore: false, expectedLength: 2 },
    { personas: ['agent'], expectStore: false, expectFocus: true, expectedLength: 3 },
    { personas: ['business'], expectStore: true, expectedLength: 6 },
    { personas: ['client', 'business'], expectStore: true, expectedLength: 6 },
    { personas: ['agent', 'business'], expectStore: true, expectFocus: true, expectedLength: 7 },
    { personas: ['client', 'agent'], expectStore: false, expectFocus: true, expectedLength: 3 },
    {
      personas: ['client', 'agent', 'business'],
      expectStore: true,
      expectFocus: true,
      expectedLength: 7,
    },
  ];

  it.each(cases)(
    'personas $personas → storeLocation=$expectStore, len=$expectedLength',
    ({ personas, expectStore, expectFocus, expectedLength }) => {
      const steps = buildSteps({ personas, country: 'CA' });
      const ids = steps.map((s) => s.id);
      expect(ids).toHaveLength(expectedLength);
      expect(ids[0]).toBe('contact');
      expect(ids[1]).toBe('personas');
      expect(ids).not.toContain('country');
      expect(ids).not.toContain('review');
      expect(ids.includes('storeLocation')).toBe(expectStore);
      expect(ids.includes('restaurant')).toBe(expectStore);
      expect(ids.includes('commissionModel')).toBe(expectStore);
      expect(ids.includes('workingHours')).toBe(expectStore);
      expect(ids.includes('agentFocus')).toBe(Boolean(expectFocus));
      if (expectStore) {
        const storeIdx = ids.indexOf('storeLocation');
        expect(storeIdx).toBeGreaterThan(ids.indexOf('personas'));
        expect(ids.slice(storeIdx, storeIdx + 4)).toEqual([
          'storeLocation',
          'restaurant',
          'commissionModel',
          'workingHours',
        ]);
      }
    }
  );

  it('defaults business mainInterest to sell_items and preserves rent_items for business_rent intent', () => {
    expect(DEFAULT_SIGNUP_VALUES.business.mainInterest).toBe('sell_items');
    expect(mainInterestFromIntent(null)).toBe('sell_items');
    expect(mainInterestFromIntent('business_sell')).toBe('sell_items');
    expect(mainInterestFromIntent('business_rent')).toBe('rent_items');
  });

  it('preserves an explicit No on Restaurant when restoring a draft from a restaurant link', () => {
    expect(resolveRestoredIsRestaurant(false, 'business_restaurant')).toBe(false);
    expect(resolveRestoredIsRestaurant(true, 'business_sell')).toBe(true);
    expect(resolveRestoredIsRestaurant(null, 'business_restaurant')).toBe(true);
    expect(resolveRestoredIsRestaurant(undefined, 'business_restaurant')).toBe(true);
    expect(resolveRestoredIsRestaurant(null, 'business_sell')).toBeNull();
  });
});
