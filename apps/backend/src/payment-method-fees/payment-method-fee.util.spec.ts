import {
  computeNetMarginPreview,
  computePaymentMethodFee,
  inferCountryCodeFromProvider,
} from './payment-method-fee.util';

describe('computePaymentMethodFee', () => {
  it('computes PawaPay DRC CDF fees with 2-decimal minor units', () => {
    // Vodacom M-Pesa: 2.5% collection (250 bps) on 10,000 CDF -> 250 CDF
    const vodacom = computePaymentMethodFee({
      amount: 10000,
      currency: 'CDF',
      rateBps: 250,
    });
    expect(vodacom.feeAmount).toBe(250);
    expect(vodacom.grossAmount).toBe(10000);
    expect(vodacom.netAmount).toBe(9750);

    // Airtel Money disbursement: 2.16% (216 bps) on 100 USD -> 2.16 USD
    const airtel = computePaymentMethodFee({
      amount: 100,
      currency: 'USD',
      rateBps: 216,
    });
    expect(airtel.feeAmount).toBe(2.16);
    expect(airtel.netAmount).toBe(97.84);
  });

  it('rounds XAF/XOF zero-decimal currencies to whole units', () => {
    // 2.5% of 1050 XAF = 26.25 -> 26 XAF
    const res = computePaymentMethodFee({
      amount: 1050,
      currency: 'XAF',
      rateBps: 250,
    });
    expect(res.feeAmount).toBe(26);
    expect(res.netAmount).toBe(1024);
  });

  it('applies percentage + fixed fee for Stripe CAD (2.9% + $0.30)', () => {
    const res = computePaymentMethodFee({
      amount: 50,
      currency: 'CAD',
      rateBps: 290,
      fixedFee: 0.3,
    });
    // 50 * 0.029 = 1.45 + 0.30 = 1.75
    expect(res.feeAmount).toBe(1.75);
    expect(res.netAmount).toBe(48.25);
  });

  it('clamps fee to minFee and maxFee when set', () => {
    const minClamped = computePaymentMethodFee({
      amount: 10,
      currency: 'USD',
      rateBps: 200, // 0.20
      minFee: 1.0,
      maxFee: 25.0,
    });
    expect(minClamped.feeAmount).toBe(1);
    expect(minClamped.netAmount).toBe(9);

    const maxClamped = computePaymentMethodFee({
      amount: 5000,
      currency: 'USD',
      rateBps: 200, // 100.00
      minFee: 1.0,
      maxFee: 25.0,
    });
    expect(maxClamped.feeAmount).toBe(25);
    expect(maxClamped.netAmount).toBe(4975);
  });

  it('caps fee at gross amount when capAtAmount is true', () => {
    const res = computePaymentMethodFee({
      amount: 0.5,
      currency: 'USD',
      rateBps: 250,
      minFee: 2.0,
      capAtAmount: true,
    });
    expect(res.feeAmount).toBe(0.5);
    expect(res.netAmount).toBe(0);
  });

  it('returns zero for non-positive amounts', () => {
    const res = computePaymentMethodFee({
      amount: 0,
      currency: 'USD',
      rateBps: 300,
      minFee: 1,
    });
    expect(res.feeAmount).toBe(0);
    expect(res.netAmount).toBe(0);
  });

  it('clamps rates above 10000 bps and treats non-finite rates as zero', () => {
    const over = computePaymentMethodFee({
      amount: 100,
      currency: 'USD',
      rateBps: 15000,
    });
    expect(over.rateBps).toBe(10000);
    expect(over.feeAmount).toBe(100);
    expect(over.netAmount).toBe(0);

    const invalid = computePaymentMethodFee({
      amount: 100,
      currency: 'USD',
      rateBps: Number.NaN,
      fixedFee: 1.5,
    });
    expect(invalid.rateBps).toBe(0);
    expect(invalid.feeAmount).toBe(1.5);
    expect(invalid.netAmount).toBe(98.5);
  });

  it('lets a PLATFORM min fee exceed the charge unless capAtAmount is set', () => {
    const uncapped = computePaymentMethodFee({
      amount: 0.5,
      currency: 'USD',
      rateBps: 250,
      minFee: 2,
    });
    expect(uncapped.feeAmount).toBe(2);
    expect(uncapped.netAmount).toBe(0);
  });
});

describe('computeNetMarginPreview', () => {
  it('subtracts only PLATFORM-borne collection and disbursement fees from item commission', () => {
    const bothPlatform = computeNetMarginPreview({
      itemCommissionBps: 700,
      collectionFeeRateBps: 250,
      collectionFeeBearer: 'PLATFORM',
      disbursementFeeRateBps: 200,
      disbursementFeeBearer: 'PLATFORM',
    });
    expect(bothPlatform.totalPlatformPaymentCostBps).toBe(450);
    expect(bothPlatform.netMarginBps).toBe(250);

    const customerCollectionMerchantDisbursement = computeNetMarginPreview({
      itemCommissionBps: 700,
      collectionFeeRateBps: 320,
      collectionFeeBearer: 'CUSTOMER',
      disbursementFeeRateBps: 216,
      disbursementFeeBearer: 'MERCHANT',
    });
    expect(customerCollectionMerchantDisbursement.totalPlatformPaymentCostBps).toBe(0);
    expect(customerCollectionMerchantDisbursement.netMarginBps).toBe(700);
  });
});

describe('inferCountryCodeFromProvider', () => {
  it('infers country codes for known providers', () => {
    expect(inferCountryCodeFromProvider('freemopay', 'XAF')).toBe('CM');
    expect(inferCountryCodeFromProvider('mypvit', 'XAF')).toBe('GA');
    expect(inferCountryCodeFromProvider('fedapay', 'XOF')).toBe('TG');
    expect(inferCountryCodeFromProvider('pawapay', 'CDF')).toBe('CD');
    expect(inferCountryCodeFromProvider('pawapay', 'USD')).toBe('CD');
    expect(inferCountryCodeFromProvider('stripe', 'CAD')).toBe('CA');
    expect(inferCountryCodeFromProvider('stripe', 'USD')).toBeNull();
    expect(inferCountryCodeFromProvider('unknown', 'EUR')).toBeNull();
  });
});
