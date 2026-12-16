import { splitOutsideTaxDiscount } from './checkout-outside-tax.util';

describe('splitOutsideTaxDiscount', () => {
  it('takes the discount off nontaxable delivery when delivery covers it', () => {
    expect(splitOutsideTaxDiscount(500, 60)).toEqual({
      shippingMinor: 440,
      couponMinor: 0,
    });
  });

  it('coupons the remainder when delivery does not cover the discount', () => {
    expect(splitOutsideTaxDiscount(0, 1000)).toEqual({
      shippingMinor: 0,
      couponMinor: 1000,
    });
    expect(splitOutsideTaxDiscount(200, 1000)).toEqual({
      shippingMinor: 0,
      couponMinor: 800,
    });
  });

  it('ignores a zero or negative discount', () => {
    expect(splitOutsideTaxDiscount(500, 0)).toEqual({
      shippingMinor: 500,
      couponMinor: 0,
    });
    expect(splitOutsideTaxDiscount(500, -10)).toEqual({
      shippingMinor: 500,
      couponMinor: 0,
    });
  });
});
