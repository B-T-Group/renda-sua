import { clientUnitPrice } from '../order-pricing/order-pricing.util';
import { attachClientPrices, buyerSortPrice } from './client-price.interceptor';

describe('attachClientPrices: pickup / eat-in prices (additive)', () => {
  it('adds client_pickup_* at 6 % and leaves every existing field as before', () => {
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
    // Unchanged delivery fields.
    expect(row.selling_price).toBe(88);
    expect(row.commission_bps).toBe(1200);
    expect(row.client_price).toBe(100);
    expect(row.client_original_price).toBe(100);
    expect(row.client_discounted_price).toBe(50);
    expect(row.variant_price_overrides[0].client_price).toBe(10);
    expect(row.item.item_variants[0].client_price).toBe(5);
    // New pickup fields.
    expect(row.client_pickup_price).toBe(93.62);
    expect(row.client_pickup_original_price).toBe(93.62);
    expect(row.client_pickup_discounted_price).toBe(clientUnitPrice(44, 600, 'CAD'));
    expect(row.variant_price_overrides[0].client_pickup_price).toBe(9.36);
    expect(row.item.item_variants[0].client_pickup_price).toBe(4.68);
  });

  it('XAF: net 1,000 at 7 % is 1,075 for delivery and 1,064 for pickup', () => {
    const row: any = { selling_price: 1000, commission_bps: 700, item: { currency: 'XAF' } };
    attachClientPrices(row);
    expect(row.client_price).toBe(1075);
    expect(row.client_pickup_price).toBe(1064);
  });

  it('pickup price is the same for every plan rate', () => {
    for (const bps of [700, 1200, 1500, 2000]) {
      const row: any = { selling_price: 1000, commission_bps: bps, item: { currency: 'XAF' } };
      attachClientPrices(row);
      expect(row.client_pickup_price).toBe(1064);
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
    expect(pct.client_discounted_price).toBeCloseTo(967.5, 6);
    expect(pct.client_pickup_discounted_price).toBeCloseTo(957.6, 6);

    const fixed: any = { ...pct, discounted_price: 900, deal_discount_type: 'fixed', deal_discount_value: 100 };
    delete fixed.client_price;
    attachClientPrices(fixed);
    expect(fixed.client_discounted_price).toBe(975);
    expect(fixed.client_pickup_discounted_price).toBe(964);
  });

  it('a legacy-anchored row keeps its delivery anchor; pickup uses the formula', () => {
    const row: any = {
      selling_price: 1000,
      commission_bps: 700,
      legacy_client_price: 1076,
      legacy_commission_bps: 700,
      item: { currency: 'XAF' },
    };
    attachClientPrices(row);
    expect(row.client_price).toBe(1076);
    expect(row.client_pickup_price).toBe(1064);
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
    expect(buyerSortPrice(row)).toBe(1075);
  });
});
