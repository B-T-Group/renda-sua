import { attachClientPrices } from './client-price.interceptor';

describe('attachClientPrices (inventory-items API)', () => {
  it('adds buyer prices and keeps every existing field', () => {
    const body = {
      items: [
        {
          id: 'inv-1',
          selling_price: 88,
          commission_bps: 1200,
          original_price: 88,
          discounted_price: 44,
          variant_price_overrides: [{ item_variant_id: 'v1', selling_price: 8.8 }],
          item: { currency: 'CAD', item_variants: [{ id: 'v1', price: 4.4 }] },
        },
      ],
      total: 1,
    };
    const stats = attachClientPrices(body);
    const row: any = body.items[0];
    expect(stats).toEqual({ priced: 1, missingRate: 0 });
    expect(row.selling_price).toBe(88);
    expect(row.discounted_price).toBe(44);
    expect(row.client_price).toBe(100);
    expect(row.client_original_price).toBe(100);
    expect(row.client_discounted_price).toBe(50);
    expect(row.variant_price_overrides[0].client_price).toBe(10);
    expect(row.item.item_variants[0].client_price).toBe(5);
    expect(body.total).toBe(1);
  });

  it('rounds XAF to whole units', () => {
    const row: any = { selling_price: 2325, commission_bps: 700, item: { currency: 'XAF' } };
    attachClientPrices(row);
    expect(row.client_price).toBe(2500);
  });

  it('counts rows whose rate is missing and leaves them unpriced', () => {
    const row: any = { selling_price: 10, commission_bps: null, item: { currency: 'CAD' } };
    expect(attachClientPrices([row])).toEqual({ priced: 0, missingRate: 1 });
    expect(row.client_price).toBeUndefined();
  });

  it('ignores rows without commission_bps (other APIs)', () => {
    const row: any = { selling_price: 10 };
    expect(attachClientPrices(row)).toEqual({ priced: 0, missingRate: 0 });
    expect(row.client_price).toBeUndefined();
  });
});
