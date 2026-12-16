import { describe, expect, it } from 'vitest';
import type { CatalogInventoryItem } from '../types/inventoryCatalog';
import { applyBuyerPrices } from './buyerPrices';
import {
  cartLineUnitPrice,
  catalogPickupFromPrice,
  catalogPickupUnitPrice,
  checkoutItemsSubtotal,
  isPickupOnlyFulfillment,
  itemForPickupOnlyStore,
  itemOffersPickup,
  pickupPriceToShow,
  singleCheckoutLineSubtotal,
  unitPriceFromLineSubtotal,
} from './pickupPrices';
import { buildCartLineFromCatalog } from './buildCartLineFromCatalog';

function row(over: Record<string, unknown> = {}): CatalogInventoryItem {
  // Shape of GET /inventory-items after applyBuyerPrices (net 1,000 XAF, 7 % delivery, 6 % pickup).
  const raw: any = {
    id: 'inv-1',
    business_location_id: 'loc-1',
    item_id: 'item-1',
    computed_available_quantity: 10,
    selling_price: 1000,
    client_price: 1075,
    client_pickup_price: 1064,
    is_active: true,
    created_at: '',
    updated_at: '',
    item: {
      id: 'item-1',
      name: 'Poulet DG',
      currency: 'XAF',
      pay_at_pickup_enabled: true,
      item_variants: [],
    },
    business_location: {
      id: 'loc-1',
      business_id: 'biz-1',
      name: 'Chez Mama',
      location_type: 'store',
      is_primary: true,
      business: { id: 'biz-1', name: 'Chez Mama', is_verified: true },
      address: { id: 'a', address_line_1: '', city: 'Douala', state: '', postal_code: '', country: 'CM' },
    },
    ...over,
  };
  return applyBuyerPrices(raw);
}

describe('pickup prices (order-type commissions)', () => {
  it('base listing: delivery 1,075, pickup 1,064', () => {
    const item = row();
    expect(item.selling_price).toBe(1075);
    expect(catalogPickupUnitPrice(item, null)).toBe(1064);
  });

  it('deals apply to the pickup buyer price like delivery', () => {
    const item = row({
      hasActiveDeal: true,
      original_price: 1000,
      client_original_price: 1075,
      client_pickup_original_price: 1064,
      discounted_price: 900,
      client_discounted_price: 967.5,
      client_pickup_discounted_price: 957.6,
    });
    expect(catalogPickupUnitPrice(item, null)).toBeCloseTo(957.6, 6);
  });

  it('options: overrides and catalog variants use their pickup prices', () => {
    const item = row({
      variant_price_overrides: [
        { item_variant_id: 'v1', selling_price: 2000, client_price: 2151, client_pickup_price: 2128 },
      ],
      item: {
        id: 'item-1',
        name: 'Poulet DG',
        currency: 'XAF',
        pay_at_pickup_enabled: true,
        item_variants: [
          { id: 'v1', name: 'Large', price: 2000, client_price: 2151, client_pickup_price: 2128, is_active: true },
          { id: 'v2', name: 'Small', price: 500, client_price: 538, client_pickup_price: 532, is_active: true },
        ],
      },
    });
    expect(catalogPickupUnitPrice(item, 'v1')).toBe(2128);
    expect(catalogPickupUnitPrice(item, 'v2')).toBe(532);
    expect(catalogPickupFromPrice(item, ['v1', 'v2'])).toBe(532);
  });

  it('no pickup price from the API: nothing to show', () => {
    const item = row({ client_pickup_price: undefined });
    expect(catalogPickupUnitPrice(item, null)).toBeNull();
    expect(pickupPriceToShow(1075, null, true)).toBeNull();
  });

  it('shows the pickup line only when pickup is offered and cheaper', () => {
    expect(pickupPriceToShow(1075, 1064, true)).toBe(1064);
    expect(pickupPriceToShow(1075, 1064, false)).toBeNull();
    expect(pickupPriceToShow(1000, 1000, true)).toBeNull(); // launch promo: same price
    expect(itemOffersPickup(row())).toBe(true);
    expect(itemOffersPickup(row({ item: { id: 'i', name: 'x', currency: 'XAF' } }))).toBe(false);
  });

  it('cart lines snapshot the pickup price', () => {
    const line = buildCartLineFromCatalog(row(), 2);
    expect(line.itemData.price).toBe(1075);
    expect(line.itemData.pickupPrice).toBe(1064);
    expect(cartLineUnitPrice(line, 'pickup')).toBe(1064);
    expect(cartLineUnitPrice(line, 'delivery')).toBe(1075);
    expect(cartLineUnitPrice({ itemData: { price: 1075 } }, 'pickup')).toBe(1075); // older line
  });

  it('checkout subtotal: preflight group subtotals win for pickup', () => {
    const lines = [{ quantity: 3, itemData: { price: 1075, pickupPrice: 1064 } }];
    expect(checkoutItemsSubtotal({ lines, fulfillment: 'delivery' })).toBe(3225);
    expect(checkoutItemsSubtotal({ lines, fulfillment: 'pickup' })).toBe(3192);
    expect(
      checkoutItemsSubtotal({ lines, fulfillment: 'pickup', preflightGroupSubtotals: [3190] })
    ).toBe(3190);
    expect(
      checkoutItemsSubtotal({ lines, fulfillment: 'pickup', preflightGroupSubtotals: [null] })
    ).toBe(3192);
    expect(
      checkoutItemsSubtotal({ lines, fulfillment: 'delivery', preflightGroupSubtotals: [1] })
    ).toBe(3225);
  });

  describe('item page of a pickup-only store', () => {
    const pickupOnly = { delivery: false, pickup: true, eat_in: false };

    it('detects pickup-only from the store summary', () => {
      expect(isPickupOnlyFulfillment(pickupOnly)).toBe(true);
      expect(isPickupOnlyFulfillment({ delivery: false, pickup: false, eat_in: true })).toBe(true);
      expect(isPickupOnlyFulfillment({ delivery: true, pickup: true, eat_in: false })).toBe(false);
      expect(isPickupOnlyFulfillment({ delivery: false, pickup: false, eat_in: false })).toBe(false);
      expect(isPickupOnlyFulfillment(null)).toBe(false);
      expect(isPickupOnlyFulfillment(undefined)).toBe(false);
    });

    it('shows the pickup price as the main price, with no "with pickup" line', () => {
      const item = itemForPickupOnlyStore(row({ store_fulfillment: pickupOnly }));
      expect(item.selling_price).toBe(1064);
      expect(catalogPickupUnitPrice(item, null)).toBe(1064);
      expect(pickupPriceToShow(1064, catalogPickupUnitPrice(item, null), true)).toBeNull();
    });

    it('applies the pickup deal price and option prices as the main prices', () => {
      const item = itemForPickupOnlyStore(
        row({
          store_fulfillment: pickupOnly,
          hasActiveDeal: true,
          original_price: 1000,
          client_original_price: 1075,
          client_pickup_original_price: 1064,
          discounted_price: 800,
          client_discounted_price: 860,
          client_pickup_discounted_price: 851,
        })
      );
      expect(item.original_price).toBe(1064);
      expect(item.discounted_price).toBe(851);
    });

    it('leaves the item unchanged when the store delivers, is unknown, or pickup is not offered', () => {
      const delivers = row({ store_fulfillment: { delivery: true, pickup: true, eat_in: false } });
      expect(itemForPickupOnlyStore(delivers)).toBe(delivers);
      const unknown = row();
      expect(itemForPickupOnlyStore(unknown)).toBe(unknown);
      const noPickup = row({ store_fulfillment: pickupOnly });
      noPickup.item.pay_at_pickup_enabled = false;
      expect(itemForPickupOnlyStore(noPickup)).toBe(noPickup);
      expect(itemForPickupOnlyStore(null)).toBeNull();
    });

    it('is a no-op during the 0 % launch promo (pickup price equals delivery)', () => {
      const item = itemForPickupOnlyStore(
        row({ store_fulfillment: pickupOnly, client_price: 1000, client_pickup_price: 1000 })
      );
      expect(item.selling_price).toBe(1000);
    });
  });
});

describe('single-item (buy-now) checkout pickup price', () => {
  const base = { variantId: null, quantity: 2, deliveryUnitPrice: 1075 };

  it('pickup uses the item pickup price before the preflight loads', () => {
    const item = row();
    expect(
      singleCheckoutLineSubtotal({ ...base, item, fulfillment: 'pickup' })
    ).toBe(2128);
  });

  it('pickup uses the server preflight group subtotal once loaded', () => {
    const item = row();
    expect(
      singleCheckoutLineSubtotal({
        ...base,
        item,
        fulfillment: 'pickup',
        preflightGroupSubtotal: 2128,
      })
    ).toBe(2128);
  });

  it('delivery and shipping keep the delivery price, even with a preflight subtotal', () => {
    const item = row();
    expect(singleCheckoutLineSubtotal({ ...base, item, fulfillment: 'delivery' })).toBe(2150);
    expect(
      singleCheckoutLineSubtotal({
        ...base,
        item,
        fulfillment: 'shipping',
        preflightGroupSubtotal: 2128,
      })
    ).toBe(2150);
  });

  it('falls back to the delivery price when the API sent no pickup price', () => {
    const item = row({ client_pickup_price: undefined });
    expect(singleCheckoutLineSubtotal({ ...base, item, fulfillment: 'pickup' })).toBe(2150);
  });

  it('launch promo (0 %): pickup equals delivery', () => {
    const item = row({ client_pickup_price: 1075 });
    expect(singleCheckoutLineSubtotal({ ...base, item, fulfillment: 'pickup' })).toBe(2150);
  });

  it('unit price from the line subtotal, cents rounded', () => {
    expect(unitPriceFromLineSubtotal(2128, 2)).toBe(1064);
    expect(unitPriceFromLineSubtotal(24.47, 3)).toBe(8.16);
    expect(unitPriceFromLineSubtotal(10, 0)).toBe(10);
  });
});
