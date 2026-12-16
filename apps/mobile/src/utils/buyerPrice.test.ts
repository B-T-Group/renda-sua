import { describe, expect, it } from 'vitest';
import { buyerPriceFromMerchant } from './buyerPrice';

describe('buyerPriceFromMerchant (gross-up, same as checkout)', () => {
  it('adds the commission on top of the business price', () => {
    expect(buyerPriceFromMerchant(88, 12, 'CAD')).toBe(100);
    expect(buyerPriceFromMerchant(85, 15, 'CAD')).toBe(100);
    expect(buyerPriceFromMerchant(80, 20, 'CAD')).toBe(100);
  });

  it('rounds to whole units for XAF/XOF and to cents otherwise', () => {
    expect(buyerPriceFromMerchant(2325, 7, 'XAF')).toBe(2500);
    expect(buyerPriceFromMerchant(9.99, 12, 'CAD')).toBe(11.35);
  });

  it('shows nothing until the price and the rate are known', () => {
    expect(buyerPriceFromMerchant(null, 12, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(Number.NaN, 12, 'CAD')).toBeNull();
    expect(buyerPriceFromMerchant(10, null, 'CAD')).toBeNull();
  });

  it('no commission keeps the business price', () => {
    expect(buyerPriceFromMerchant(10, 0, 'CAD')).toBe(10);
  });
});
