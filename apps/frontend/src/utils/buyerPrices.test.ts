import { buildCartItemFromInventory, catalogUnitPriceForVariant } from './catalogVariantCart';
import { applyBuyerPrices } from './buyerPrices';

/** A 1000 XAF business price at 12% commission costs a client 1136 XAF (gross-up). */
function apiListing(): any {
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
    business_location: {
      id: 'loc-1',
      business_id: 'biz-1',
      address: { country: 'CM' },
      business: { id: 'biz-1', name: 'Shop', can_accept_orders: true },
    },
    item: {
      id: 'item-1',
      name: 'Rice',
      currency: 'XAF',
      price: 900,
      item_variants: [
        { id: 'v1', name: 'Large', price: 1500, client_price: 1705, is_active: true, quantity: 1 },
      ],
      item_images: [],
    },
  };
}

describe('applyBuyerPrices', () => {
  it('shows a 1000 XAF business price at 12% as 1136 on a browse card and the detail page', () => {
    const [card] = applyBuyerPrices([apiListing()]);
    expect(card.selling_price).toBe(1136);
    expect(catalogUnitPriceForVariant(card, null).unit).toBe(1136);
    const plain = apiListing();
    plain.item.item_variants = [];
    const detail = applyBuyerPrices(plain);
    expect(detail.selling_price).toBe(1136);
    const line = buildCartItemFromInventory(detail, 1);
    expect(line).not.toBe('needs_variant');
    expect((line as any).itemData.price).toBe(1136);
  });

  it('prices variants and location overrides at the buyer price', () => {
    const item = applyBuyerPrices(apiListing());
    expect(item.variant_price_overrides[0].selling_price).toBe(2273);
    expect(item.item.item_variants[0].price).toBe(1705);
    expect(catalogUnitPriceForVariant(item, 'v1').unit).toBe(2273);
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
    const item = applyBuyerPrices(deal);
    expect(item.original_price).toBe(1136);
    expect(item.discounted_price).toBe(1022.4);
  });

  it('leaves rows without a buyer price (business views, older API) untouched', () => {
    const businessRow = { id: 'x', selling_price: 1000, item: { price: 900 } };
    expect(applyBuyerPrices(businessRow)).toEqual({
      id: 'x',
      selling_price: 1000,
      item: { price: 900 },
    });
  });
});
