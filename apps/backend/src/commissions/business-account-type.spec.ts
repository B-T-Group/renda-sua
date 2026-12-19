import {
  AFRICA_ITEM_COMMISSION_PERCENT,
  BusinessAccountType,
  DEFAULT_ITEM_COMMISSION_PERCENT,
  DEFAULT_RESTAURANT_COMMISSION_PERCENT,
  getAccountTypePlansForCountry,
  getCommissionForBusinessAccountType,
  getCommissionMapForCountry,
  getDefaultItemCommissionPercent,
  getDefaultRestaurantCommissionPercent,
  getItemCommissionBps,
  getItemCommissionPercent,
  listingCommissionBpsFor,
  normalizeBusinessCountryCode,
} from './business-account-type';

describe('business-account-type commission defaults', () => {
  it('returns 12% default for Canada and non-Africa markets', () => {
    expect(getDefaultItemCommissionPercent('CA')).toBe(DEFAULT_ITEM_COMMISSION_PERCENT);
    expect(getDefaultItemCommissionPercent('Canada')).toBe(12);
    expect(getDefaultItemCommissionPercent('US')).toBe(12);
    expect(getDefaultItemCommissionPercent(null)).toBe(12);
  });

  it('returns 7% default for all Africa markets', () => {
    for (const country of ['CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD']) {
      expect(getDefaultItemCommissionPercent(country)).toBe(AFRICA_ITEM_COMMISSION_PERCENT);
      expect(getCommissionForBusinessAccountType('STANDARD', country)).toBe(7);
      expect(getCommissionForBusinessAccountType('PREMIUM', country)).toBe(7);
      expect(getCommissionForBusinessAccountType('ELITE', country)).toBe(7);
    }
  });

  it('normalizes country names to ISO alpha-2 codes', () => {
    expect(normalizeBusinessCountryCode('Cameroon')).toBe('CM');
    expect(normalizeBusinessCountryCode('Gabon')).toBe('GA');
    expect(normalizeBusinessCountryCode('Ivory Coast')).toBe('CI');
    expect(normalizeBusinessCountryCode('DR Congo')).toBe('CD');
    expect(normalizeBusinessCountryCode('Canada')).toBe('CA');
  });

  it('returns 5% for restaurant locations everywhere across all fulfillment types', () => {
    expect(getDefaultRestaurantCommissionPercent()).toBe(DEFAULT_RESTAURANT_COMMISSION_PERCENT);
    for (const country of ['CA', 'CM', 'GA', 'US', null]) {
      for (const fulfillment of ['delivery', 'pickup', 'eat_in', 'shipping'] as const) {
        expect(getItemCommissionPercent({ country, isRestaurant: true, fulfillment })).toBe(5);
        expect(getItemCommissionBps({ country, isRestaurant: true, fulfillment })).toBe(500);
      }
    }
  });

  it('applies the same item rate across all fulfillment types for non-restaurant stores', () => {
    for (const fulfillment of ['delivery', 'pickup', 'eat_in', 'shipping'] as const) {
      expect(getItemCommissionPercent({ country: 'CM', isRestaurant: false, fulfillment })).toBe(7);
      expect(getItemCommissionPercent({ country: 'CA', isRestaurant: false, fulfillment })).toBe(12);
    }
  });

  it('exposes only STANDARD in plans for a country and keeps map uniform', () => {
    expect(getAccountTypePlansForCountry('CM')).toEqual([
      { id: BusinessAccountType.STANDARD, commissionPercent: 7 },
    ]);
    expect(getAccountTypePlansForCountry('CA')).toEqual([
      { id: BusinessAccountType.STANDARD, commissionPercent: 12 },
    ]);
    expect(getCommissionMapForCountry('CM')).toEqual({
      STANDARD: 7,
      PREMIUM: 7,
      ELITE: 7,
    });
  });

  it('listingCommissionBpsFor keeps the row bps across all fulfillment types', () => {
    expect(listingCommissionBpsFor(700, 'delivery')).toBe(700);
    expect(listingCommissionBpsFor(700, 'pickup')).toBe(700);
    expect(listingCommissionBpsFor(500, 'eat_in')).toBe(500);
    expect(listingCommissionBpsFor(1200, 'shipping')).toBe(1200);
    expect(listingCommissionBpsFor(null, 'delivery')).toBe(0);
  });
});
