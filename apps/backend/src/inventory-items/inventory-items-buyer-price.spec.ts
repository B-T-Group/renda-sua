jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../addresses/addresses.service', () => ({
  AddressesService: class AddressesService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { readFileSync } from 'fs';
import { join } from 'path';
import { buyerSortPrice } from './client-price.interceptor';
import { InventoryItemsService, parseCatalogPriceBound } from './inventory-items.service';
import { listingBuyerPrice } from '../order-pricing/order-pricing.util';

describe('browse price filter and sort use the buyer price', () => {
  function createService() {
    const hasura = {
      executeQuery: jest.fn().mockImplementation(async (query: string) => {
        if (query.includes('ValidateLocationSupport')) {
          return { supported_country_states: [{ id: '1' }] };
        }
        if (query.includes('GetSupportedCountryCodes')) {
          return { supported_country_states: [{ country_code: 'CM' }] };
        }
        return {};
      }),
    };
    return new InventoryItemsService(
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
  }

  async function where(params: Record<string, unknown>): Promise<string> {
    const built = await (createService() as any).buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      ...params,
    });
    return JSON.stringify(built.where);
  }

  it('min_price and max_price compare the indexed buyer_price, not the merchant price', async () => {
    const json = await where({ country_code: 'CM', min_price: 500, max_price: 1136 });
    expect(json).toContain('"buyer_price":{"_gte":500}');
    expect(json).toContain('"buyer_price":{"_lte":1136}');
    expect(json).not.toContain('selling_price');
  });

  it('adds no price condition without bounds', async () => {
    expect(await where({ country_code: 'CM' })).not.toContain('buyer_price');
  });

  it('keeps a zero bound so free items can be filtered', async () => {
    const json = await where({ country_code: 'CM', min_price: 0, max_price: 0 });
    expect(json).toContain('"buyer_price":{"_gte":0}');
    expect(json).toContain('"buyer_price":{"_lte":0}');
  });

  it('parses the query string, including zero, and drops junk', () => {
    expect(parseCatalogPriceBound('0')).toBe(0);
    expect(parseCatalogPriceBound('1136')).toBe(1136);
    expect(parseCatalogPriceBound(' 500 ')).toBe(500);
    expect(parseCatalogPriceBound('')).toBeUndefined();
    expect(parseCatalogPriceBound('abc')).toBeUndefined();
    expect(parseCatalogPriceBound(undefined)).toBeUndefined();
    const src = readFileSync(join(__dirname, 'inventory-items.controller.ts'), 'utf8');
    expect(src).toContain('parseCatalogPriceBound(query.min_price)');
    expect(src).toContain('parseCatalogPriceBound(query.max_price)');
  });

  it('a 1000 XAF business price at 12% passes a max of 1120 and fails 1119 (stored buyer_price = 1120)', () => {
    const stored = listingBuyerPrice({
      selling_price: 1000,
      commission_bps: 1200,
      item: { currency: 'XAF' },
    });
    expect(stored).toBe(1120);
    expect((stored as number) <= 1120).toBe(true);
    expect((stored as number) <= 1119).toBe(false);
  });

  it('sort=cheapest orders by the buyer price, deals included', async () => {
    const row = (id: string, net: number, bps: number, deal?: number) => ({
      id,
      selling_price: net,
      commission_bps: bps,
      item: { currency: 'XAF' },
      created_at: '2026-12-01T00:00:00Z',
      ...(deal !== undefined
        ? {
            hasActiveDeal: true,
            original_price: net,
            discounted_price: net - deal,
            deal_discount_type: 'fixed',
            deal_discount_value: deal,
          }
        : {}),
    });
    // Net order a < b < c, but buyer order is b (1000 @7% = 1070) < a (1000 @20% = 1200)
    // and c has the lowest net yet the highest buyer price once its rate is 20%.
    const a = row('a', 1000, 2000); // 1200
    const b = row('b', 1000, 700); // 1070
    const c = row('c', 1100, 700, 200); // buyer list 1177 - 200 = 977
    const sorted = await (createService() as any).applySortByMode(
      [a, b, c] as any,
      'cheapest',
      null
    );
    expect(sorted.map((i: any) => i.id)).toEqual(['c', 'b', 'a']);
    expect(buyerSortPrice(b)).toBe(1070);
  });

  it('migration keeps the stored column in sync, with an index and a working down', () => {
    const dir = join(
      __dirname,
      '../../../hasura/migrations/Rendasua/20261213013700_business_inventory_buyer_price'
    );
    const up = readFileSync(join(dir, 'up.sql'), 'utf8');
    const down = readFileSync(join(dir, 'down.sql'), 'utf8');
    expect(up).toContain('business_inventory_client_price(NEW)');
    expect(up).toContain('CREATE INDEX IF NOT EXISTS idx_business_inventory_buyer_price');
    for (const table of ['businesses', 'business_locations', 'business_addresses', 'addresses', 'items']) {
      expect(up).toMatch(new RegExp('ON public\\.' + table + '\\b'));
    }
    expect(down).toContain('DROP COLUMN IF EXISTS buyer_price');
    expect(down).toContain('DROP INDEX IF EXISTS public.idx_business_inventory_buyer_price');
  });
});
