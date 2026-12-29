import {
  buyerPriceFromMerchant,
  NEW_LOCATION_COMMISSION_PRICING_MODE,
  normalizeCommissionPricingMode,
  priceBreakdownForMode,
  resolveNewLocationCommissionPricingMode,
} from './buyerPrice';

describe('buyerPriceFromMerchant (flat markup, same as checkout)', () => {
  it('adds the flat commission on top of the business price', () => {
    expect(buyerPriceFromMerchant(100, 12, 'CAD')).toBe(112);
    expect(buyerPriceFromMerchant(1000, 7, 'XAF')).toBe(1070);
    expect(buyerPriceFromMerchant(1000, 5, 'XAF')).toBe(1050);
    expect(buyerPriceFromMerchant(25, 0, 'CAD')).toBe(25);
  });

  it('rounds to whole units for XAF/XOF and to cents otherwise', () => {
    expect(buyerPriceFromMerchant(1000, 12, 'XAF')).toBe(1120);
    expect(buyerPriceFromMerchant(1000, 7, 'XOF')).toBe(1070);
    expect(buyerPriceFromMerchant(17.6, 12, 'CAD')).toBe(19.71);
    expect(buyerPriceFromMerchant(19.99, 5, 'USD')).toBe(20.99);
    expect(buyerPriceFromMerchant(1000, 12, ' xaf ')).toBe(1120);
  });

  it('returns null for missing, negative, or non-finite inputs', () => {
    expect(buyerPriceFromMerchant(null, 12, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(undefined, 12, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(-5, 12, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(100, null, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(Number.NaN, 12, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(100, Number.NaN, 'CAD')).toBeNull();
  });

  it('treats a negative commission as 0% and caps a rate above 99.99%', () => {
    expect(buyerPriceFromMerchant(100, -4, 'CAD')).toBe(100);
    expect(buyerPriceFromMerchant(100, 150, 'CAD')).toBe(199.99);
  });
});

describe('priceBreakdownForMode (dual commission pricing models)', () => {
  it('defaults unknown or missing modes to added_to_price', () => {
    expect(normalizeCommissionPricingMode(null)).toBe('added_to_price');
    expect(normalizeCommissionPricingMode(undefined)).toBe('added_to_price');
    expect(normalizeCommissionPricingMode('other')).toBe('added_to_price');
    expect(normalizeCommissionPricingMode('included_in_price')).toBe('included_in_price');
  });

  it('computes added_to_price breakdown (XAF and CAD)', () => {
    expect(priceBreakdownForMode(10000, 7, 'XAF', 'added_to_price')).toEqual({
      mode: 'added_to_price',
      listedPrice: 10000,
      buyerPrice: 10700,
      commissionAmount: 700,
      merchantNet: 10000,
    });
    expect(priceBreakdownForMode(100, 12, 'CAD', 'added_to_price')).toEqual({
      mode: 'added_to_price',
      listedPrice: 100,
      buyerPrice: 112,
      commissionAmount: 12,
      merchantNet: 100,
    });
  });

  it('computes included_in_price breakdown via direct deduction (XAF and CAD)', () => {
    expect(priceBreakdownForMode(10000, 7, 'XAF', 'included_in_price')).toEqual({
      mode: 'included_in_price',
      listedPrice: 10000,
      buyerPrice: 10000,
      commissionAmount: 700,
      merchantNet: 9300,
    });
    expect(priceBreakdownForMode(100, 12, 'CAD', 'included_in_price')).toEqual({
      mode: 'included_in_price',
      listedPrice: 100,
      buyerPrice: 100,
      commissionAmount: 12,
      merchantNet: 88,
    });
  });

  it('keeps merchantNet equal to listedPrice when commission is 0% (e.g. Cash at Pickup)', () => {
    expect(priceBreakdownForMode(10000, 0, 'XAF', 'included_in_price')).toEqual({
      mode: 'included_in_price',
      listedPrice: 10000,
      buyerPrice: 10000,
      commissionAmount: 0,
      merchantNet: 10000,
    });
  });
});

describe('new location commission pricing default', () => {
  it('defaults new locations to included_in_price', () => {
    expect(NEW_LOCATION_COMMISSION_PRICING_MODE).toBe('included_in_price');
    expect(resolveNewLocationCommissionPricingMode(undefined)).toBe('included_in_price');
    expect(resolveNewLocationCommissionPricingMode(null)).toBe('included_in_price');
    expect(resolveNewLocationCommissionPricingMode('unknown')).toBe('included_in_price');
  });

  it('keeps an explicit choice', () => {
    expect(resolveNewLocationCommissionPricingMode('added_to_price')).toBe('added_to_price');
    expect(resolveNewLocationCommissionPricingMode('included_in_price')).toBe('included_in_price');
  });

  it('still reads an existing location with a missing mode as added_to_price', () => {
    expect(normalizeCommissionPricingMode(null)).toBe('added_to_price');
  });
});
