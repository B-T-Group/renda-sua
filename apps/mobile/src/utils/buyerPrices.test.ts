import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/auth0', () => ({
  getEnv: () => ({ apiUrl: 'https://dev.api.rendasua.com/api' }),
}));

import { publicApiGet } from '../services/publicApiClient';
import { applyBuyerPrices } from './buyerPrices';
import { buildCartLineFromCatalog } from './buildCartLineFromCatalog';
import { catalogSalePrice } from './catalogInventoryDisplay';
import type { CatalogInventoryItem } from '../types/inventoryCatalog';

/** A 1000 XAF business price at 12% commission costs a client 1136 XAF (gross-up). */
function apiListing(): Record<string, unknown> {
  return {
    id: 'inv-1',
    selling_price: 1000,
    commission_bps: 1200,
    client_price: 1136,
    computed_available_quantity: 5,
    is_active: true,
    variant_price_overrides: [
      { id: 'o1', item_variant_id: 'v1', selling_price: 2000, client_price: 2273 },
    ],
    business_location: { id: 'loc-1', business_id: 'biz-1', address: { country: 'CM' } },
    item: {
      id: 'item-1',
      name: 'Rice',
      currency: 'XAF',
      price: 900,
      item_variants: [{ id: 'v1', name: 'Large', price: 1500, client_price: 1705 }],
      item_images: [],
    },
  };
}

describe('applyBuyerPrices', () => {
  it('shows a 1000 XAF business price at 12% as 1136 on a browse card and the detail page', () => {
    const [card] = applyBuyerPrices([apiListing()]) as unknown as CatalogInventoryItem[];
    expect(card.selling_price).toBe(1136);
    expect(catalogSalePrice(card)).toBe(1136);
    const plain = apiListing();
    (plain.item as { item_variants: unknown[] }).item_variants = [];
    const detail = applyBuyerPrices(plain) as unknown as CatalogInventoryItem;
    expect(detail.selling_price).toBe(1136);
    expect(buildCartLineFromCatalog(detail, 1, null).itemData.price).toBe(1136);
  });

  it('prices variants and location overrides at the buyer price', () => {
    const item = applyBuyerPrices(apiListing()) as unknown as CatalogInventoryItem;
    expect(item.variant_price_overrides?.[0].selling_price).toBe(2273);
    expect(item.item.item_variants?.[0].price).toBe(1705);
    expect(buildCartLineFromCatalog(item, 1, 'v1').itemData.price).toBe(2273);
  });

  it('uses the buyer price for the deal strike-through and the sale price', () => {
    const deal = {
      ...apiListing(),
      hasActiveDeal: true,
      original_price: 1000,
      discounted_price: 900,
      client_original_price: 1136,
      client_discounted_price: 1022.4,
    };
    const item = applyBuyerPrices(deal) as unknown as CatalogInventoryItem;
    expect(item.original_price).toBe(1136);
    expect(item.discounted_price).toBe(1022.4);
    expect(catalogSalePrice(item)).toBe(1022.4);
  });

  it('leaves rows without a buyer price (business views, older API) untouched', () => {
    const businessRow = { id: 'x', selling_price: 1000, item: { price: 900 } };
    expect(applyBuyerPrices(businessRow)).toEqual({ id: 'x', selling_price: 1000, item: { price: 900 } });
  });

  it('is applied to every public API response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        statusText: 'OK',
        text: async () => JSON.stringify({ success: true, data: [apiListing()] }),
      })
    );
    const res = await publicApiGet<{ data: CatalogInventoryItem[] }>('/inventory-items');
    expect(res.data[0].selling_price).toBe(1136);
    vi.unstubAllGlobals();
  });
});

afterEach(() => vi.restoreAllMocks());
