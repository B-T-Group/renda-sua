import { buildSteps } from './buildSteps';
import {
  DEFAULT_SIGNUP_VALUES,
  mainInterestFromIntent,
  type PersonaId,
} from './types';

describe('buildSteps', () => {
  const cases: Array<{
    personas: PersonaId[];
    expectStore: boolean;
    expectFocus?: boolean;
    expectedLength: number;
  }> = [
    { personas: ['client'], expectStore: false, expectedLength: 2 },
    { personas: ['agent'], expectStore: false, expectFocus: true, expectedLength: 3 },
    { personas: ['business'], expectStore: true, expectedLength: 3 },
    { personas: ['client', 'business'], expectStore: true, expectedLength: 3 },
    { personas: ['agent', 'business'], expectStore: true, expectFocus: true, expectedLength: 4 },
    { personas: ['client', 'agent'], expectStore: false, expectFocus: true, expectedLength: 3 },
    {
      personas: ['client', 'agent', 'business'],
      expectStore: true,
      expectFocus: true,
      expectedLength: 4,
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
      expect(ids.includes('agentFocus')).toBe(Boolean(expectFocus));
      if (expectStore) {
        expect(ids.indexOf('storeLocation')).toBeGreaterThan(
          ids.indexOf('personas')
        );
      }
    }
  );

  it('defaults business mainInterest to sell_items and preserves rent_items for business_rent intent', () => {
    expect(DEFAULT_SIGNUP_VALUES.business.mainInterest).toBe('sell_items');
    expect(mainInterestFromIntent(null)).toBe('sell_items');
    expect(mainInterestFromIntent('business_sell')).toBe('sell_items');
    expect(mainInterestFromIntent('business_rent')).toBe('rent_items');
  });
});
