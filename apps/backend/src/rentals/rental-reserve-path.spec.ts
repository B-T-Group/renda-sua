import { reservePathTerms } from './rental-reserve-path';

describe('reserve path terms', () => {
  it('stamps a free card pickup path for the v1 pilot', () => {
    expect(
      reservePathTerms({
        rail: 'stripe',
        pilot: true,
        chargeAtPickup: false,
        feeEnabled: true,
        total: 60,
      })
    ).toEqual({ cardPath: true, fee: 0, feeRef: null });
  });

  it('keeps the listing fee off the pilot and on only when the non-pilot path applies', () => {
    const card = reservePathTerms(
      { rail: 'stripe', pilot: false, chargeAtPickup: true, feeEnabled: true, total: 60 },
      'fee-1'
    );
    expect(card).toEqual({ cardPath: true, fee: 1, feeRef: 'fee-1' });
    const momo = reservePathTerms(
      { rail: 'mobile_money', pilot: false, chargeAtPickup: false, feeEnabled: true, total: 12000 },
      'fee-2'
    );
    expect(momo.fee).toBe(150);
    expect(momo.cardPath).toBe(false);
  });

  it('leaves a legacy Stripe booking on the upfront path when pickup charge is off', () => {
    expect(
      reservePathTerms({
        rail: 'stripe',
        pilot: false,
        chargeAtPickup: false,
        feeEnabled: true,
        total: 60,
      })
    ).toEqual({ cardPath: false, fee: 0, feeRef: null });
  });

  it('keeps the Mobile Money pilot on pay-at-pickup with no reservation fee', () => {
    expect(
      reservePathTerms({
        rail: 'mobile_money',
        pilot: true,
        chargeAtPickup: false,
        feeEnabled: true,
        total: 12000,
      })
    ).toEqual({ cardPath: false, fee: 0, feeRef: null });
  });
});
