import { attachClientPrices, buyerSortPrice } from './client-price.interceptor';

describe('attachClientPrices: pickup / eat-in prices (additive)', () => {
  it('adds client_pickup_* at the same flat rate as delivery', () => {
    const row: any = {
      id: 'inv-1',
      selling_price: 88,
      commission_bps: 1200,
      original_price: 88,
      discounted_price: 44,
      variant_price_overrides: [{ item_variant_id: 'v1', selling_price: 8.8 }],
      item: { currency: 'CAD', item_variants: [{ id: 'v1', price: 4.4 }] },
    };
    attachClientPrices(row);
    expect(row.selling_price).toBe(88);
    expect(row.commission_bps).toBe(1200);
    expect(row.client_price).toBe(98.56);
    expect(row.client_original_price).toBe(98.56);
    expect(row.client_discounted_price).toBe(49.28);
    expect(row.variant_price_overrides[0].client_price).toBe(9.86);
    expect(row.item.item_variants[0].client_price).toBe(4.93);
    expect(row.client_pickup_price).toBe(98.56);
    expect(row.client_pickup_original_price).toBe(98.56);
    expect(row.client_pickup_discounted_price).toBe(49.28);
    expect(row.variant_price_overrides[0].client_pickup_price).toBe(9.86);
    expect(row.item.item_variants[0].client_pickup_price).toBe(4.93);
  });

  it('XAF: net 1,000 at 7% is 1,070 for delivery and pickup', () => {
    const row: any = { selling_price: 1000, commission_bps: 700, item: { currency: 'XAF' } };
    attachClientPrices(row);
    expect(row.client_price).toBe(1070);
    expect(row.client_pickup_price).toBe(1070);
  });

  it('pickup price follows the listing rate, same as delivery', () => {
    for (const [bps, expected] of [
      [700, 1070],
      [1200, 1120],
      [1500, 1150],
      [2000, 1200],
    ] as const) {
      const row: any = { selling_price: 1000, commission_bps: bps, item: { currency: 'XAF' } };
      attachClientPrices(row);
      expect(row.client_price).toBe(expected);
      expect(row.client_pickup_price).toBe(expected);
    }
  });

  it('deals apply to the pickup buyer price like checkout (percentage and fixed)', () => {
    const pct: any = {
      selling_price: 1000,
      commission_bps: 700,
      original_price: 1000,
      discounted_price: 900,
      deal_discount_type: 'percentage',
      deal_discount_value: 10,
      item: { currency: 'XAF' },
    };
    attachClientPrices(pct);
    expect(pct.client_discounted_price).toBe(963);
    expect(pct.client_pickup_discounted_price).toBe(963);

    const fixed: any = { ...pct, discounted_price: 900, deal_discount_type: 'fixed', deal_discount_value: 100 };
    delete fixed.client_price;
    attachClientPrices(fixed);
    expect(fixed.client_discounted_price).toBe(970);
    expect(fixed.client_pickup_discounted_price).toBe(970);
  });

  it('ignores a legacy gross-up anchor under the flat formula', () => {
    const row: any = {
      selling_price: 1000,
      commission_bps: 700,
      legacy_client_price: 1076,
      legacy_commission_bps: 700,
      item: { currency: 'XAF' },
    };
    attachClientPrices(row);
    expect(row.client_price).toBe(1070);
    expect(row.client_pickup_price).toBe(1070);
  });

  it('rows without a rate get no client prices at all (unchanged behaviour)', () => {
    const row: any = { selling_price: 1000, commission_bps: null, item: { currency: 'XAF' } };
    const stats = attachClientPrices(row);
    expect(stats.missingRate).toBe(1);
    expect(row.client_price).toBeUndefined();
    expect(row.client_pickup_price).toBeUndefined();
  });

  it('browse sort still uses the delivery buyer price', () => {
    const row: any = { selling_price: 1000, commission_bps: 700, item: { currency: 'XAF' } };
    expect(buyerSortPrice(row)).toBe(1070);
  });
});
