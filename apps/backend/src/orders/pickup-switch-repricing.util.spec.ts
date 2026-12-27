import { computePickupSwitchRepricing } from './pickup-switch-repricing.util';

const base = {
  currency: 'XAF',
  pricing_version: 2,
  commission_rate_bps: 700,
  commission_amount: 210,
  commission_promo_applied: false,
  commission_tax_amount: 0,
  client_charged_total: 4210,
  subtotal: 3210,
  order_items: [
    {
      id: 'oi-1',
      quantity: 1,
      unit_price: 3210,
      total_price: 3210,
      merchant_unit_price: 3000,
      commission_amount: 210,
    },
  ],
};

describe('computePickupSwitchRepricing', () => {
  it('returns null by default because pickup and delivery share the same commission rate', () => {
    expect(computePickupSwitchRepricing(base)).toBeNull();
  });

  it('computes exact flat refund when an explicit lower targetRateBps is supplied', () => {
    const r = computePickupSwitchRepricing(base, 500)!;
    // 3000 * 7% = 210 -> 3000 * 5% = 150, refund = 60 XAF
    expect(r.oldRateBps).toBe(700);
    expect(r.newRateBps).toBe(500);
    expect(r.newCommissionAmount).toBe(150);
    expect(r.commissionRefund).toBe(60);
    expect(r.newSubtotal).toBe(3150);
    expect(r.newClientChargedTotal).toBe(4150);
    expect(r.lines[0].totalPrice - r.lines[0].commissionAmount).toBe(3000);
  });

  it.each([
    ['legacy pricing', { pricing_version: 1 }],
    ['launch promo', { commission_promo_applied: true }],
    ['target rate >= current', { commission_rate_bps: 500 }],
    ['no lines', { order_items: [] }],
    ['included_in_price mode', { commission_pricing_mode: 'included_in_price' }],
  ])('returns null for %s', (_label, over) => {
    expect(computePickupSwitchRepricing({ ...base, ...(over as any) }, 500)).toBeNull();
  });
});
