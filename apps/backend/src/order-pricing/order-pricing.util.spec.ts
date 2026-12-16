import {
  buildNetPricing,
  businessNetTotal,
  clientChargedTotal,
  clientUnitPrice,
  COMMISSION_FORMULA,
  commissionMinorFor,
  commissionPercentToBps,
  listingBuyerPrice,
  prorate,
} from './order-pricing.util';

describe('order-pricing.util', () => {
  it('converts percent to bps', () => {
    expect(commissionPercentToBps(12)).toBe(1200);
    expect(commissionPercentToBps(7)).toBe(700);
    expect(commissionPercentToBps(null)).toBe(0);
    expect(commissionPercentToBps(150)).toBe(10000);
  });

  it('both formulas round per unit to the minor unit', () => {
    expect(commissionMinorFor(1000, 1200, 'flat')).toBe(120);
    expect(commissionMinorFor(999, 1200, 'flat')).toBe(120); // 119.88
    expect(commissionMinorFor(2333, 700, 'flat')).toBe(163); // 163.31
    expect(commissionMinorFor(8800, 1200, 'gross_up')).toBe(1200); // 88 -> 100 CAD
    expect(commissionMinorFor(2325, 700, 'gross_up')).toBe(175); // 2325 -> 2500 XAF
    expect(commissionMinorFor(1000, 0, 'gross_up')).toBe(0);
  });

  it('adds commission with the active formula (gross-up keeps today\'s buyer price)', () => {
    expect(COMMISSION_FORMULA).toBe('gross_up');
    expect(clientUnitPrice(88, 1200, 'CAD')).toBe(100);
    expect(clientUnitPrice(2325, 700, 'XAF')).toBe(2500);
    expect(clientUnitPrice(10, 0, 'CAD')).toBe(10);
    expect(clientUnitPrice(null, 1200, 'CAD')).toBe(0);
  });

  it('builds order totals from lines', () => {
    const p = buildNetPricing({
      lines: [
        { merchantUnitPrice: 9.99, quantity: 2 },
        { merchantUnitPrice: 5, quantity: 1 },
      ],
      commissionRateBps: 1200,
      promoApplied: false,
      currency: 'CAD',
    });
    // gross-up 12%: 9.99 -> +1.36 (136.23), 5 -> +0.68 (68.18)
    expect(p.merchantItemsSubtotal).toBe(24.98);
    expect(p.commissionAmount).toBe(3.4);
    expect(p.clientItemsSubtotal).toBe(28.38);
    expect(p.lines[0]).toMatchObject({ clientUnitPrice: 11.35, commissionAmount: 2.72 });
    expect(p.lines.reduce((s, l) => s + l.clientLineTotal, 0)).toBeCloseTo(28.38, 2);
  });

  it('launch promo means zero commission and buyer pays the merchant price', () => {
    const p = buildNetPricing({
      lines: [{ merchantUnitPrice: 3000, quantity: 2 }],
      commissionRateBps: 700,
      promoApplied: true,
      currency: 'XAF',
    });
    expect(p.commissionAmount).toBe(0);
    expect(p.commissionRateBps).toBe(0);
    expect(p.clientItemsSubtotal).toBe(6000);
  });

  it('business net = merchant items + item tax; client total adds every tax', () => {
    expect(businessNetTotal(24.98, 3.74, 'CAD')).toBe(28.72);
    expect(businessNetTotal(6000, 0, 'XAF')).toBe(6000);
    expect(
      clientChargedTotal(31.97, { item: 3.74, commission: 0.45, serviceFee: 0.15 }, 'CAD')
    ).toBe(36.31);
  });

  it('prorates without exceeding the total', () => {
    expect(prorate(28.72, 27.98, 27.98, 'CAD')).toBe(28.72);
    expect(prorate(28.72, 50, 27.98, 'CAD')).toBe(28.72);
    expect(prorate(28.72, 13.99, 27.98, 'CAD')).toBe(14.36);
    expect(prorate(6000, 1000, 3000, 'XAF')).toBe(2000);
    expect(prorate(10, 5, 0, 'CAD')).toBe(0);
    expect(prorate(10, -5, 10, 'CAD')).toBe(0);
    expect(prorate(-10, 5, 10, 'CAD')).toBe(0);
  });

  it('ignores a legacy anchor that would move the buyer price by more than 1 minor unit', () => {
    const honest = { legacy_client_price: '100.00', legacy_commission_bps: '1200' };
    expect(clientUnitPrice(88, 1200, 'CAD', honest)).toBe(100);
    expect(clientUnitPrice(88, 1200, 'CAD', { legacy_client_price: 500, legacy_commission_bps: 1200 })).toBe(100);
    expect(clientUnitPrice(88, 1200, 'CAD', { legacy_client_price: '', legacy_commission_bps: 1200 })).toBe(100);
    expect(
      listingBuyerPrice({
        selling_price: 1000,
        commission_bps: 1200,
        legacy_client_price: 9000,
        legacy_commission_bps: 1200,
        item: { currency: 'XAF' },
      })
    ).toBe(1136);
    expect(listingBuyerPrice({ selling_price: '', commission_bps: 1200 })).toBeNull();
  });

  it('a 100% rate stays finite, and a negative rate does not discount', () => {
    expect(clientUnitPrice(10, 10000, 'CAD')).toBe(100000);
    expect(Number.isFinite(clientUnitPrice(10, 10000, 'CAD'))).toBe(true);
    expect(clientUnitPrice(10, -1200, 'CAD')).toBe(10);
    expect(clientUnitPrice(-4, 1200, 'CAD')).toBe(0);
  });

  it('floors quantity and treats a zero buyer price as free', () => {
    const p = buildNetPricing({
      lines: [
        { merchantUnitPrice: 10, quantity: 2.9 },
        { merchantUnitPrice: 10, quantity: -3 },
        { merchantUnitPrice: 10, quantity: 1, buyerUnitPrice: 0 },
      ],
      commissionRateBps: 1200,
      promoApplied: false,
      currency: 'CAD',
    });
    expect(p.lines.map((l) => l.quantity)).toEqual([2, 0, 1]);
    expect(p.merchantItemsSubtotal).toBe(20);
    expect(p.commissionAmount).toBe(2.72);
    expect(p.clientItemsSubtotal).toBe(22.72);
  });

  it('a negative item tax does not reduce what the business is paid', () => {
    expect(businessNetTotal(24.98, -5, 'CAD')).toBe(24.98);
    expect(businessNetTotal(24.98, '-1.50', 'CAD')).toBe(24.98);
  });
});
