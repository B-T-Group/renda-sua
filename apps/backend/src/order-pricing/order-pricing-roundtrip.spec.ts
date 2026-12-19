import {
  buildNetPricing,
  clientUnitPrice,
  COMMISSION_FORMULA,
  merchantMinorFromBuyerMinor,
} from './order-pricing.util';

describe('flat markup net pricing (business_price * (1 + r))', () => {
  it('uses the flat formula', () => {
    expect(COMMISSION_FORMULA).toBe('flat');
  });

  it.each([
    { label: 'XAF restaurant 5%', currency: 'XAF', bps: 500, net: 2500, expected: 2625 },
    { label: 'XAF item 7%', currency: 'XAF', bps: 700, net: 2500, expected: 2675 },
    { label: 'CAD item 12%', currency: 'CAD', bps: 1200, net: 25, expected: 28 },
    { label: 'CAD restaurant 5%', currency: 'CAD', bps: 500, net: 19.99, expected: 20.99 },
  ])('$label computes exact flat buyer price', ({ currency, bps, net, expected }) => {
    expect(clientUnitPrice(net, bps, currency)).toBe(expected);
  });

  it('derives merchant share cleanly from discounted buyer price using buyer / (1 + r)', () => {
    // 112.00 CAD buyer price at 12% flat -> 100.00 CAD merchant net
    expect(merchantMinorFromBuyerMinor(11200, 1200)).toBe(10000);
    // 2625 XAF buyer price at 5% flat -> 2500 XAF merchant net
    expect(merchantMinorFromBuyerMinor(2625, 500)).toBe(2500);
    // 1070 XAF buyer price at 7% flat -> 1000 XAF merchant net
    expect(merchantMinorFromBuyerMinor(1070, 700)).toBe(1000);
  });

  it('basket totals sum merchant subtotal + flat commission cleanly', () => {
    const p = buildNetPricing({
      lines: [
        { merchantUnitPrice: 2500, quantity: 2 },
        { merchantUnitPrice: 1000, quantity: 1 },
      ],
      commissionRateBps: 500,
      promoApplied: false,
      currency: 'XAF',
    });
    expect(p.merchantItemsSubtotal).toBe(6000);
    expect(p.commissionAmount).toBe(300);
    expect(p.clientItemsSubtotal).toBe(6300);
  });
});
