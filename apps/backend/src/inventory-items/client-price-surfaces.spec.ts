import { attachClientPrices } from './client-price.interceptor';
import { buildInventoryItemShareHtml } from './inventory-item-share-page.util';
import { StoreBrowseContextService } from './store-browse-context.service';
import { listingBuyerPrice } from '../order-pricing/order-pricing.util';
import { buildFacebookCatalogRowsFromInventories } from '../facebook-catalog-feed/facebook-catalog-csv.util';

/** A 1000 XAF net listing at 12% commission costs a client 1136 XAF (gross-up). */
const NET_ROW = {
  selling_price: 1000,
  commission_bps: 1200,
  legacy_client_price: null,
  legacy_commission_bps: null,
};

describe('client sees the buyer price on every browse surface', () => {
  it('listingBuyerPrice adds the commission, anchors migrated rows and falls back without a rate', () => {
    expect(listingBuyerPrice({ ...NET_ROW, item: { currency: 'XAF' } })).toBe(1136);
    expect(
      listingBuyerPrice({
        selling_price: 1000,
        commission_bps: 1200,
        legacy_client_price: 1137,
        legacy_commission_bps: 1200,
        item: { currency: 'XAF' },
      })
    ).toBe(1137);
    expect(listingBuyerPrice({ selling_price: 1000, item: { currency: 'XAF' } })).toBe(1000);
    expect(listingBuyerPrice(null)).toBeNull();
  });

  it('browse-context deals carry the buyer price and buyer strike-through', async () => {
    const hasura = { executeQuery: jest.fn() };
    const inventory = { getInventoryStoreById: jest.fn() };
    const variants = { attachAvailableQuantities: jest.fn().mockResolvedValue(undefined) };
    const service = new StoreBrowseContextService(hasura as any, inventory as any, variants as any);
    inventory.getInventoryStoreById.mockResolvedValue({ business_location_id: 'loc-1' });
    hasura.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('item_deals')) {
        return {
          item_deals: [
            {
              discount_type: 'fixed',
              discount_value: 100,
              end_at: '2099-01-01T00:00:00Z',
              business_inventory: {
                id: 'inv-1',
                ...NET_ROW,
                variant_price_overrides: [
                  { id: 'o1', item_variant_id: 'v1', selling_price: 2000 },
                ],
                item: { id: 'i1', name: 'Rice', currency: 'XAF' },
              },
            },
          ],
        };
      }
      return { business_inventory: [] };
    });
    const context = await service.getBrowseContext('loc-1');
    const dealQuery = hasura.executeQuery.mock.calls
      .map(([q]: [string]) => q)
      .find((q: string) => q.includes('item_deals'));
    expect(dealQuery).toContain('commission_bps');
    expect(dealQuery).toContain('legacy_client_price');
    attachClientPrices(context); // what ClientPriceInterceptor does on the response
    const deal: any = context?.deals[0];
    expect(deal.selling_price).toBe(1000); // merchant price is untouched
    expect(deal.client_price).toBe(1136);
    expect(deal.client_original_price).toBe(1136);
    expect(deal.client_discounted_price).toBe(1036);
    expect(deal.variant_price_overrides[0].client_price).toBe(2273);
  });

  it('share page previews show the buyer price', () => {
    const html = buildInventoryItemShareHtml('https://rendasua.com', {
      id: 'inv-1',
      ...NET_ROW,
      item: { id: 'i1', name: 'Rice', currency: 'XAF', description: '', item_images: [] },
    } as any);
    expect(html).toContain('1136');
    expect(html).not.toContain('content="1000"');
  });

  it('the Facebook catalog feed lists the buyer price', () => {
    const { rows } = buildFacebookCatalogRowsFromInventories({
      inventories: [
        {
          id: 'inv-1',
          ...NET_ROW,
          computed_available_quantity: 3,
          is_active: true,
          item: { name: 'Rice', currency: 'XAF', item_images: [] },
        } as any,
      ],
      webOrigin: 'https://rendasua.com',
    });
    expect(rows[0].price).toBe('1136 XAF');
  });
});
