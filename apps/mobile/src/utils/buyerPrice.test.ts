import { describe, expect, it } from 'vitest';
import { buyerPriceFromMerchant } from './buyerPrice';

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
    expect(buyerPriceFromMerchant(1000, 12, ' xaf ')).toBe(1120);
  });
});
