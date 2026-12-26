import {
  buildNetPricing,
  businessNetTotal,
  clientChargedTotal,
  clientUnitPrice,
  COMMISSION_FORMULA,
  commissionMinorFor,
  commissionPercentToBps,
  includedUnitCommissionMinor,
  listingBuyerPrice,
  merchantMinorFromBuyerMinor,
  merchantUnitPriceFromListed,
  prorate,
} from './order-pricing.util';

describe('order-pricing.util', () => {
  it('converts percent to bps', () => {
    expect(commissionPercentToBps(12)).toBe(1200);
    expect(commissionPercentToBps(7)).toBe(700);
    expect(commissionPercentToBps(5)).toBe(500);
    expect(commissionPercentToBps(null)).toBe(0);
    expect(commissionPercentToBps(150)).toBe(10000);
  });

  it('both formulas round per unit to the minor unit', () => {
    expect(commissionMinorFor(1000, 1200, 'flat')).toBe(120);
    expect(commissionMinorFor(999, 1200, 'flat')).toBe(120); // 119.88
    expect(commissionMinorFor(2333, 700, 'flat')).toBe(163); // 163.31
    expect(commissionMinorFor(2500, 500, 'flat')).toBe(125); // 2500 * 5% = 125
    expect(commissionMinorFor(8800, 1200, 'gross_up')).toBe(1200); // 88 -> 100 CAD
    expect(commissionMinorFor(2325, 700, 'gross_up')).toBe(175); // 2325 -> 2500 XAF
    expect(commissionMinorFor(1000, 0, 'flat')).toBe(0);
  });

  it('adds commission with the active flat formula (business_price * (1 + r))', () => {
    expect(COMMISSION_FORMULA).toBe('flat');
    expect(clientUnitPrice(100, 1200, 'CAD')).toBe(112);
    expect(clientUnitPrice(2500, 500, 'XAF')).toBe(2625);
    expect(clientUnitPrice(1000, 700, 'XAF')).toBe(1070);
    expect(clientUnitPrice(10, 0, 'CAD')).toBe(10);
    expect(clientUnitPrice(null, 1200, 'CAD')).toBe(0);
  });

  it('builds order totals from lines under flat markup', () => {
    const p = buildNetPricing({
      lines: [
        { merchantUnitPrice: 9.99, quantity: 2 },
        { merchantUnitPrice: 5, quantity: 1 },
      ],
      commissionRateBps: 1200,
      promoApplied: false,
      currency: 'CAD',
    });
    // flat 12%: 9.99 -> +1.20 (119.88 cents), 5.00 -> +0.60 (60 cents)
    expect(p.merchantItemsSubtotal).toBe(24.98);
    expect(p.commissionAmount).toBe(3);
    expect(p.clientItemsSubtotal).toBe(27.98);
    expect(p.lines[0]).toMatchObject({ clientUnitPrice: 11.19, commissionAmount: 2.4 });
    expect(p.lines.reduce((s, l) => s + l.clientLineTotal, 0)).toBeCloseTo(27.98, 2);
  });

  it('promoApplied=true yields zero commission and buyer pays merchant price', () => {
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

  it('ignores legacy anchors under flat formula so flat markup always applies', () => {
    expect(
      clientUnitPrice(88, 1200, 'CAD', { legacy_client_price: '100.00', legacy_commission_bps: '1200' })
    ).toBe(98.56);
    expect(
      listingBuyerPrice({
        selling_price: 1000,
        commission_bps: 1200,
        legacy_client_price: 9000,
        legacy_commission_bps: 1200,
        item: { currency: 'XAF' },
      })
    ).toBe(1120);
    expect(listingBuyerPrice({ selling_price: '', commission_bps: 1200 })).toBeNull();
  });

  it('a 100% rate stays finite, and a negative rate does not discount', () => {
    expect(Number.isFinite(clientUnitPrice(10, 10000, 'CAD'))).toBe(true);
    expect(clientUnitPrice(10, 10000, 'CAD')).toBe(20);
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
    expect(p.commissionAmount).toBe(2.4);
    expect(p.clientItemsSubtotal).toBe(22.4);
  });

  it('a negative item tax does not reduce what the business is paid', () => {
    expect(businessNetTotal(24.98, -5, 'CAD')).toBe(24.98);
    expect(businessNetTotal(24.98, '-1.50', 'CAD')).toBe(24.98);
  });

  describe('included_in_price commission pricing mode (direct deduction)', () => {
    it('deducts commission directly from listed price in XAF and CAD', () => {
      expect(includedUnitCommissionMinor(10000, 700, 'XAF')).toBe(700);
      expect(clientUnitPrice(10000, 700, 'XAF', null, 'included_in_price')).toBe(10000);
      expect(merchantUnitPriceFromListed(10000, 700, 'XAF', 'included_in_price')).toBe(9300);

      expect(includedUnitCommissionMinor(10, 1200, 'CAD')).toBe(120);
      expect(clientUnitPrice(10, 1200, 'CAD', null, 'included_in_price')).toBe(10);
      expect(merchantUnitPriceFromListed(10, 1200, 'CAD', 'included_in_price')).toBe(8.8);

      expect(includedUnitCommissionMinor(10000, 0, 'XAF')).toBe(0);
      expect(merchantUnitPriceFromListed(10000, 0, 'XAF', 'included_in_price')).toBe(10000);
    });

    it('listingBuyerPrice returns selling_price unchanged for included_in_price locations', () => {
      expect(
        listingBuyerPrice({
          selling_price: 10000,
          commission_bps: 700,
          currency: 'XAF',
          business_location: { commission_pricing_mode: 'included_in_price' },
        })
      ).toBe(10000);
      expect(
        listingBuyerPrice({
          selling_price: 10000,
          commission_bps: 700,
          currency: 'XAF',
          commission_pricing_mode: 'added_to_price',
        })
      ).toBe(10700);
    });

    it('buildNetPricing computes buyer = listed, commission = round(listed * r), merchant = listed - commission', () => {
      const p = buildNetPricing({
        lines: [{ merchantUnitPrice: 10000, quantity: 2 }],
        commissionRateBps: 700,
        promoApplied: false,
        currency: 'XAF',
        pricingMode: 'included_in_price',
      });
      expect(p.commissionPricingMode).toBe('included_in_price');
      expect(p.clientItemsSubtotal).toBe(20000);
      expect(p.commissionAmount).toBe(1400);
      expect(p.merchantItemsSubtotal).toBe(18600);
      expect(p.lines[0]).toEqual({
        merchantUnitPrice: 9300,
        clientUnitPrice: 10000,
        quantity: 2,
        merchantLineTotal: 18600,
        clientLineTotal: 20000,
        commissionAmount: 1400,
      });
    });

    it('buildNetPricing keeps 0% commission for Cash at Pickup in included_in_price mode', () => {
      const p = buildNetPricing({
        lines: [{ merchantUnitPrice: 10000, quantity: 1 }],
        commissionRateBps: 0,
        promoApplied: false,
        currency: 'XAF',
        pricingMode: 'included_in_price',
      });
      expect(p.clientItemsSubtotal).toBe(10000);
      expect(p.commissionAmount).toBe(0);
      expect(p.merchantItemsSubtotal).toBe(10000);
    });

    it('buildNetPricing applies direct deduction on discounted buyer price for deal lines', () => {
      const p = buildNetPricing({
        lines: [{ merchantUnitPrice: 10000, quantity: 1, buyerUnitPrice: 8000 }],
        commissionRateBps: 700,
        promoApplied: false,
        currency: 'XAF',
        pricingMode: 'included_in_price',
      });
      expect(p.clientItemsSubtotal).toBe(8000);
      expect(p.commissionAmount).toBe(560);
      expect(p.merchantItemsSubtotal).toBe(7440);
      expect(merchantMinorFromBuyerMinor(8000, 700, 'included_in_price')).toBe(7440);
    });
  });
});
