import {
  capDeliveryFee,
  collectedDeliveryFee,
  isBeyondFeeRange,
  maxClientDistanceKm,
  normalizeDeliveryCountryCode,
  platformCommissionFromBuyerSubtotal,
  shouldWaiveDeliveryFee,
  waivedCustomerDeliveryFee,
} from './delivery-pricing.util';

describe('delivery pricing', () => {
  it('derives 5 km from a 1000 cap, 500 base, and 100 per km', () => {
    expect(maxClientDistanceKm(500, 100, 1000)).toBe(5);
  });

  const canada = {
    baseFee: 2,
    perKmRate: 0.7,
    maxDeliveryFee: 52,
    maxPerKmFee: 0,
  };

  it('charges $37 for a 50 km Canada drop-off at $0.70 per km', () => {
    expect(capDeliveryFee({ ...canada, distanceKm: 50 })).toEqual({
      baseFee: 2,
      perKmFee: 35,
      totalFee: 37,
    });
  });

  it('rounds a 3 km Canada trip to $4.10', () => {
    expect(capDeliveryFee({ ...canada, distanceKm: 3 })).toEqual({
      baseFee: 2,
      perKmFee: 2.1,
      totalFee: 4.1,
    });
  });

  it('keeps a 71 km Canada drop-off under the $52 cap and inside the range', () => {
    const maxKm = maxClientDistanceKm(2, 0.7, 52);
    expect(maxKm).toBe((52 - 2) / 0.7);
    expect(isBeyondFeeRange(71, maxKm)).toBe(false);
    expect(isBeyondFeeRange(71.42, maxKm)).toBe(false);
    expect(isBeyondFeeRange(maxKm as number, maxKm)).toBe(false);
    expect(isBeyondFeeRange(71.43, maxKm)).toBe(true);
    expect(capDeliveryFee({ ...canada, distanceKm: 71 })).toEqual({
      baseFee: 2,
      perKmFee: 49.7,
      totalFee: 51.7,
    });
  });

  it('caps an 80 km Canada trip at $52 by trimming the per-km slice', () => {
    expect(capDeliveryFee({ ...canada, distanceKm: 80 })).toEqual({
      baseFee: 2,
      perKmFee: 50,
      totalFee: 52,
    });
    const maxKm = (52 - 2) / 0.7;
    expect(capDeliveryFee({ ...canada, distanceKm: maxKm })).toEqual({
      baseFee: 2,
      perKmFee: 50,
      totalFee: 52,
    });
  });

  it('derives 0 km when the base equals the cap', () => {
    expect(maxClientDistanceKm(1000, 100, 1000)).toBe(0);
  });

  it('has no price-derived distance when the cap or per-km rate is unset', () => {
    expect(maxClientDistanceKm(500, 100, 0)).toBeNull();
    expect(maxClientDistanceKm(500, 0, 1000)).toBeNull();
    expect(isBeyondFeeRange(20, null)).toBe(false);
  });

  it('trims the per-km slice so the total stays at the cap', () => {
    expect(
      capDeliveryFee({
        baseFee: 500,
        perKmRate: 100,
        distanceKm: 8,
        maxDeliveryFee: 1000,
        maxPerKmFee: 1500,
      })
    ).toEqual({ baseFee: 500, perKmFee: 500, totalFee: 1000 });
  });

  it('charges base plus per km when that is under the cap', () => {
    expect(
      capDeliveryFee({
        baseFee: 500,
        perKmRate: 100,
        distanceKm: 3,
        maxDeliveryFee: 1000,
        maxPerKmFee: 1500,
      })
    ).toEqual({ baseFee: 500, perKmFee: 300, totalFee: 800 });
  });

  it('falls back to the per-km cap when the total cap is unset', () => {
    expect(
      capDeliveryFee({
        baseFee: 1000,
        perKmRate: 100,
        distanceKm: 20,
        maxDeliveryFee: 0,
        maxPerKmFee: 1500,
      })
    ).toEqual({ baseFee: 1000, perKmFee: 1500, totalFee: 2500 });
  });

  it('shrinks the base when it alone is above the total cap', () => {
    expect(
      capDeliveryFee({
        baseFee: 1800,
        perKmRate: 100,
        distanceKm: 4,
        maxDeliveryFee: 1000,
        maxPerKmFee: 1500,
      })
    ).toEqual({ baseFee: 1000, perKmFee: 0, totalFee: 1000 });
  });

  it('treats a negative distance or rate as zero', () => {
    expect(
      capDeliveryFee({
        baseFee: 500,
        perKmRate: -100,
        distanceKm: -3,
        maxDeliveryFee: 1000,
        maxPerKmFee: 1500,
      })
    ).toEqual({ baseFee: 500, perKmFee: 0, totalFee: 500 });
  });

  it('reads flat-markup commission from the buyer subtotal, not r% of it', () => {
    expect(platformCommissionFromBuyerSubtotal(150000, 7, 'flat')).toBeCloseTo(
      9813.084,
      3
    );
    expect(platformCommissionFromBuyerSubtotal(160000, 7, 'flat')).toBeCloseTo(
      10467.29,
      2
    );
    expect(platformCommissionFromBuyerSubtotal(150000, 7, 'gross_up')).toBe(10500);
    expect(platformCommissionFromBuyerSubtotal(0, 7, 'flat')).toBe(0);
  });

  it('defaults to flat markup and treats a missing rate or subtotal as zero commission', () => {
    expect(platformCommissionFromBuyerSubtotal(1120, 12)).toBeCloseTo(120, 5);
    expect(platformCommissionFromBuyerSubtotal(100000, 12, 'flat')).toBeCloseTo(
      10714.2857,
      3
    );
    expect(platformCommissionFromBuyerSubtotal(100000, 5, 'flat')).toBeCloseTo(
      4761.9048,
      3
    );
    expect(platformCommissionFromBuyerSubtotal(-10, 7, 'flat')).toBe(0);
    expect(platformCommissionFromBuyerSubtotal(150000, 0, 'flat')).toBe(0);
    expect(platformCommissionFromBuyerSubtotal(150000, -7, 'flat')).toBe(0);
    expect(platformCommissionFromBuyerSubtotal(Number.NaN, 7, 'flat')).toBe(0);
  });

  it('waives only inside the deduced distance at the commission threshold', () => {
    expect(
      shouldWaiveDeliveryFee({
        distanceKm: 5,
        maxClientKm: 5,
        commissionAmount: 10000,
        threshold: 10000,
      })
    ).toBe(true);
    expect(
      shouldWaiveDeliveryFee({
        distanceKm: 5.1,
        maxClientKm: 5,
        commissionAmount: 20000,
        threshold: 10000,
      })
    ).toBe(false);
    expect(
      shouldWaiveDeliveryFee({
        distanceKm: 2,
        maxClientKm: 5,
        commissionAmount: 9999,
        threshold: 10000,
      })
    ).toBe(false);
    expect(
      shouldWaiveDeliveryFee({
        distanceKm: 1,
        maxClientKm: null,
        commissionAmount: 20000,
        threshold: 10000,
      })
    ).toBe(false);
    expect(
      shouldWaiveDeliveryFee({
        distanceKm: 1,
        maxClientKm: 5,
        commissionAmount: 20000,
        threshold: 0,
      })
    ).toBe(false);
  });

  it('maps country names to the ISO codes used by delivery config', () => {
    expect(normalizeDeliveryCountryCode('Gabon')).toBe('GA');
    expect(normalizeDeliveryCountryCode('cameroon')).toBe('CM');
    expect(normalizeDeliveryCountryCode('Cameroun')).toBe('CM');
    expect(normalizeDeliveryCountryCode('GA')).toBe('GA');
    expect(normalizeDeliveryCountryCode("Cote d'Ivoire")).toBe('CI');
    expect(normalizeDeliveryCountryCode('Ivory Coast')).toBe('CI');
    expect(normalizeDeliveryCountryCode('')).toBe('GA');
    expect(normalizeDeliveryCountryCode('Nigeria')).toBe('NI');
  });

  it('ignores stored base and per-km when the customer delivery fee was waived', () => {
    expect(
      collectedDeliveryFee({
        base_delivery_fee: 500,
        per_km_delivery_fee: 300,
        delivery_fee_waived: true,
      })
    ).toBe(0);
    expect(
      collectedDeliveryFee({
        base_delivery_fee: 500,
        per_km_delivery_fee: 300,
        delivery_fee_waived: false,
      })
    ).toBe(800);
  });

  it('charges the customer 0 and restores the pre-waiver base, skipping the first-order promo', () => {
    expect(
      waivedCustomerDeliveryFee({
        baseDeliveryFeeBeforeDiscount: 500,
        perKmDeliveryFee: 300,
      })
    ).toEqual({
      deliveryFee: 0,
      deliveryFeeBeforeWaiver: 800,
      baseDeliveryFee: 500,
      firstOrderDeliveryFeePromo: false,
      firstOrderBaseDeliveryDiscountAmount: 0,
    });
  });

  it('computes direct r% platform commission for included_in_price buyer subtotals', () => {
    expect(platformCommissionFromBuyerSubtotal(100000, 7, 'flat', 'included_in_price')).toBe(7000);
    expect(platformCommissionFromBuyerSubtotal(100000, 12, 'flat', 'included_in_price')).toBe(12000);
    expect(platformCommissionFromBuyerSubtotal(107000, 7, 'flat', 'added_to_price')).toBeCloseTo(7000, 5);
  });
});
