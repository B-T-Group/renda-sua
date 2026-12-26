import { lastValueFrom, of } from 'rxjs';
import { clientUnitPrice } from '../order-pricing/order-pricing.util';
import {
  attachClientPrices,
  buyerSortPrice,
  ClientPriceInterceptor,
} from './client-price.interceptor';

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
    expect(row.client_price).toBe(98.56);
    expect(row.client_original_price).toBe(98.56);
    expect(row.client_discounted_price).toBe(49.28);
    expect(row.variant_price_overrides[0].client_price).toBe(9.86);
    expect(row.item.item_variants[0].client_price).toBe(4.93);
    expect(body.total).toBe(1);
  });

  it('rounds XAF to whole units', () => {
    const row: any = { selling_price: 2325, commission_bps: 700, item: { currency: 'XAF' } };
    attachClientPrices(row);
    expect(row.client_price).toBe(2488);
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

  it('treats a blank rate as missing, not as 0% commission', () => {
    const row: any = { selling_price: 88, commission_bps: '', item: { currency: 'CAD' } };
    expect(attachClientPrices(row)).toEqual({ priced: 0, missingRate: 1 });
    expect(row.client_price).toBeUndefined();
  });

  it('does not let a strike-through price borrow the sale anchor', () => {
    const row: any = {
      selling_price: 88,
      commission_bps: 1200,
      legacy_client_price: 100,
      legacy_commission_bps: 1200,
      original_price: 87.99,
      item: { currency: 'CAD' },
    };
    attachClientPrices(row);
    expect(row.client_price).toBe(98.56);
    expect(row.client_original_price).toBe(clientUnitPrice(87.99, 1200, 'CAD'));
    expect(row.client_original_price).not.toBe(98.56);
  });

  it('clamps a deal that would show a negative buyer price to zero', () => {
    const row: any = {
      selling_price: 88,
      commission_bps: 1200,
      original_price: 88,
      discounted_price: 0,
      deal_discount_type: 'percentage',
      deal_discount_value: 150,
      item: { currency: 'CAD' },
    };
    attachClientPrices(row);
    expect(row.client_discounted_price).toBe(0);
    row.deal_discount_type = 'fixed';
    row.deal_discount_value = 250;
    attachClientPrices(row);
    expect(row.client_discounted_price).toBe(0);
  });

  it('sorts a non-numeric price last and a missing rate by the merchant deal price', () => {
    expect(buyerSortPrice({ selling_price: 'free', commission_bps: 1200 })).toBe(
      Number.POSITIVE_INFINITY
    );
    expect(
      buyerSortPrice({ selling_price: 10, commission_bps: null, discounted_price: 4 })
    ).toBe(4);
  });
});

describe('ClientPriceInterceptor', () => {
  it('adds buyer prices without changing the merchant price', async () => {
    const body = {
      items: [{ selling_price: 88, commission_bps: 1200, item: { currency: 'CAD' } }],
    };
    const interceptor = new ClientPriceInterceptor();
    const result: any = await lastValueFrom(
      interceptor.intercept({} as any, { handle: () => of(body) })
    );
    expect(result.items[0].selling_price).toBe(88);
    expect(result.items[0].client_price).toBe(98.56);
  });

  it('still returns the body when pricing throws', async () => {
    const body: any = { ok: true };
    Object.defineProperty(body, 'items', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    const interceptor = new ClientPriceInterceptor();
    const result: any = await lastValueFrom(
      interceptor.intercept({} as any, { handle: () => of(body) })
    );
    expect(result).toBe(body);
    expect(result.ok).toBe(true);
  });

  it('keeps client_price equal to selling_price for included_in_price locations (including variants and deals)', () => {
    const body = {
      items: [
        {
          id: 'inv-inc',
          selling_price: 10000,
          original_price: 10000,
          discounted_price: 8000,
          deal_discount_type: 'percentage',
          deal_discount_value: 20,
          commission_bps: 700,
          business_location: { id: 'loc-1', commission_pricing_mode: 'included_in_price' },
          item: {
            currency: 'XAF',
            item_variants: [{ id: 'v1', price: 15000 }],
          },
          variant_price_overrides: [{ item_variant_id: 'v1', selling_price: 14000 }],
        },
      ],
    };
    attachClientPrices(body);
    const row: any = body.items[0];
    expect(row.selling_price).toBe(10000);
    expect(row.client_price).toBe(10000);
    expect(row.client_original_price).toBe(10000);
    expect(row.client_discounted_price).toBe(8000);
    expect(row.client_pickup_price).toBe(10000);
    expect(row.client_pickup_discounted_price).toBe(8000);
    expect(row.variant_price_overrides[0].client_price).toBe(14000);
    expect(row.item.item_variants[0].client_price).toBe(15000);
  });
});
