import {
  bpsToPercent,
  computeNetMarginPreview,
  percentToBps,
} from '../../hooks/usePaymentMethodFees';

describe('PaymentMethodFeesPanel helpers', () => {
  it('converts basis points to percentage strings and back cleanly', () => {
    expect(bpsToPercent(250)).toBe('2.5');
    expect(bpsToPercent(216)).toBe('2.16');
    expect(bpsToPercent(300)).toBe('3');
    expect(percentToBps('2.16')).toBe(216);
    expect(percentToBps('2.5')).toBe(250);
    expect(percentToBps(-1)).toBe(0);
  });

  it('computes net margin preview for independent collection and disbursement bearers', () => {
    // PawaPay DRC Vodacom M-Pesa: 7% commission, 2.5% collection + 2.0% disbursement both PLATFORM -> 2.5% net
    const bothPlatform = computeNetMarginPreview({
      itemCommissionBps: 700,
      collectionFeeRateBps: 250,
      collectionFeeBearer: 'PLATFORM',
      disbursementFeeRateBps: 200,
      disbursementFeeBearer: 'PLATFORM',
    });
    expect(bothPlatform.totalPlatformPaymentCostBps).toBe(450);
    expect(bothPlatform.netMarginBps).toBe(250);

    // Collection borne by CUSTOMER, disbursement borne by MERCHANT -> full 7% commission retained
    const shifted = computeNetMarginPreview({
      itemCommissionBps: 700,
      collectionFeeRateBps: 320,
      collectionFeeBearer: 'CUSTOMER',
      disbursementFeeRateBps: 216,
      disbursementFeeBearer: 'MERCHANT',
    });
    expect(shifted.totalPlatformPaymentCostBps).toBe(0);
    expect(shifted.netMarginBps).toBe(700);

    // Only disbursement borne by PLATFORM
    const disbOnly = computeNetMarginPreview({
      itemCommissionBps: 700,
      collectionFeeRateBps: 300,
      collectionFeeBearer: 'MERCHANT',
      disbursementFeeRateBps: 100,
      disbursementFeeBearer: 'PLATFORM',
    });
    expect(disbOnly.platformCollectionCostBps).toBe(0);
    expect(disbOnly.platformDisbursementCostBps).toBe(100);
    expect(disbOnly.netMarginBps).toBe(600);
  });
});
