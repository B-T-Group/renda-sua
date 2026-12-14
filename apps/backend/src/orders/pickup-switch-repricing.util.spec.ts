import { computePickupSwitchRepricing } from './pickup-switch-repricing.util';

const base = {
  currency: 'XAF',
  pricing_version: 2,
  commission_rate_bps: 700,
  commission_amount: 225,
  commission_promo_applied: false,
  commission_tax_amount: 0,
  client_charged_total: 3340,
  subtotal: 3225,
  order_items: [
    {
      id: 'l1',
      quantity: 3,
      unit_price: 1075,
      total_price: 3225,
      merchant_unit_price: 1000,
      commission_amount: 225,
    },
  ],
};

describe('computePickupSwitchRepricing', () => {
  it('7 % -> 6 %: 33 XAF back, merchant part unchanged', () => {
    const r = computePickupSwitchRepricing(base)!;
    expect(r).toMatchObject({
      oldRateBps: 700,
      newRateBps: 600,
      newCommissionAmount: 192,
      commissionRefund: 33,
      taxRefund: 0,
      newSubtotal: 3192,
      newClientChargedTotal: 3307,
    });
    expect(r.lines[0]).toEqual({
      id: 'l1',
      unitPrice: 1064,
      totalPrice: 3192,
      commissionAmount: 192,
      commissionTaxAmount: 0,
    });
    // merchant part = total - commission, before and after
    expect(r.lines[0].totalPrice - r.lines[0].commissionAmount).toBe(3000);
  });

  it('ELITE CA 20 % -> 6 % with commission tax', () => {
    const r = computePickupSwitchRepricing({
      ...base,
      currency: 'CAD',
      commission_rate_bps: 2000,
      commission_amount: 2.5,
      commission_tax_amount: 0.37,
      client_charged_total: 13.86,
      subtotal: 12.5,
      order_items: [
        { id: 'l1', quantity: 1, unit_price: 12.5, total_price: 12.5, merchant_unit_price: 10, commission_amount: 2.5, commission_tax_amount: 0.37 },
      ],
    })!;
    expect(r.newCommissionAmount).toBe(0.64);
    expect(r.commissionRefund).toBe(1.86);
    expect(r.newCommissionTaxAmount).toBe(0.09); // 37 x 64 / 250 = 9.47 -> 9
    expect(r.taxRefund).toBe(0.28);
    expect(r.newClientChargedTotal).toBe(11.72);
    expect(r.lines[0].commissionTaxAmount).toBe(0.09);
  });

  it('deal line (fractional merchant per unit) keeps the exact merchant line', () => {
    const r = computePickupSwitchRepricing({
      ...base,
      commission_amount: 68,
      subtotal: 967,
      order_items: [
        // deal: buyer line 967, merchant 899 (967 x 0.93), commission 68
        { id: 'l1', quantity: 1, unit_price: 967, total_price: 967, merchant_unit_price: 899, commission_amount: 68 },
      ],
    })!;
    expect(r.newCommissionAmount).toBe(57); // 899 x 6/94 = 57.38
    expect(r.commissionRefund).toBe(11);
    expect(r.lines[0].totalPrice).toBe(956);
  });

  it('multi-unit line whose merchant total is not divisible keeps whole-line rounding', () => {
    const r = computePickupSwitchRepricing({
      ...base,
      commission_amount: 150,
      subtotal: 2151,
      order_items: [
        { id: 'l1', quantity: 2, unit_price: 1075.5, total_price: 2151, merchant_unit_price: 1000.5, commission_amount: 150 },
      ],
    })!;
    // merchant line 2001 (odd, qty 2): 2001 x 6/94 = 127.72 -> 128
    expect(r.lines[0].commissionAmount).toBe(128);
    expect(r.lines[0].unitPrice).toBe(1064.5);
    expect(r.commissionRefund).toBe(22);
  });

  it.each([
    ['promo', { commission_promo_applied: true }],
    ['legacy pricing', { pricing_version: 1 }],
    ['already pickup rate', { commission_rate_bps: 600 }],
    ['no rate saved', { commission_rate_bps: null }],
    ['missing merchant price', { order_items: [{ ...base.order_items[0], merchant_unit_price: null }] }],
    ['no lines', { order_items: [] }],
  ])('%s: nothing owed', (_label, over) => {
    expect(computePickupSwitchRepricing({ ...base, ...(over as any) })).toBeNull();
  });

  it('zero difference (tiny line rounds to the same commission) is skipped', () => {
    expect(
      computePickupSwitchRepricing({
        ...base,
        commission_amount: 0,
        subtotal: 1,
        order_items: [{ id: 'l1', quantity: 1, unit_price: 1, total_price: 1, merchant_unit_price: 1, commission_amount: 0 }],
      })
    ).toBeNull();
  });
});
