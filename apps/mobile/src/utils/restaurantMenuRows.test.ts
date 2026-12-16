import { describe, expect, it } from 'vitest';
import type { CartLine } from '../types/cart';
import type { RestaurantDish } from '../types/restaurants';
import { activeSectionFor, buildMenuRows, locationCartSummary } from './restaurantMenuRows';

function dish(over: Partial<RestaurantDish> = {}): RestaurantDish {
  return {
    inventory_item_id: 'inv-1',
    item_id: 'item-1',
    name: 'Ndolé & plantain',
    description: 'Ndolé, beef, shrimp and fried ripe plantain.',
    image_url: null,
    currency: 'XAF',
    client_price: 3500,
    client_pickup_price: 3300,
    client_original_price: null,
    client_discounted_price: null,
    client_pickup_discounted_price: null,
    has_active_deal: false,
    deal_end_at: null,
    preparation_minutes: 20,
    pay_at_pickup_enabled: true,
    subcategory: { id: 'sub-mains', name: 'Mains' },
    food_availability: null,
    ...over,
  };
}

describe('buildMenuRows', () => {
  it('titles fixed sections in the reader’s language', () => {
    const sections = [
      { id: 'a', key: 'mains', name: 'Main Dishes', name_en: 'Main Dishes', name_fr: 'Plats principaux', dishes: [dish()] },
      { id: 'section:alcohol', key: 'alcohol', name: 'Alcohol', name_en: 'Alcohol', name_fr: 'Alcools', dishes: [dish({ inventory_item_id: 'w', is_alcohol: true })] },
      { id: 'o', key: 'other', name: 'Local Dishes', dishes: [dish({ inventory_item_id: 'l' })] },
    ];
    expect(buildMenuRows(sections, 'Autres', 'fr').titles).toEqual(['Plats principaux', 'Alcools', 'Autres plats']);
    expect(buildMenuRows(sections, 'Other', 'en').titles).toEqual(['Main Dishes', 'Alcohol', 'Other dishes']);
  });

  it('puts header and chips first, then each non-empty section with its dishes', () => {
    const { rows, sectionRowIndex, titles } = buildMenuRows(
      [
        { id: 's1', name: 'Starters', dishes: [dish({ inventory_item_id: 'a' })] },
        { id: 's2', name: 'Empty', dishes: [] },
        { id: null, name: null, dishes: [dish({ inventory_item_id: 'b' }), dish({ inventory_item_id: 'c' })] },
      ],
      'Other'
    );
    expect(rows.map((r) => r.type)).toEqual(['header', 'chips', 'section', 'dish', 'section', 'dish', 'dish']);
    expect(titles).toEqual(['Starters', 'Other']);
    expect(sectionRowIndex).toEqual([2, 4]);
    const last = rows[6];
    expect(last.type === 'dish' && last.last).toBe(true);
  });
});

describe('activeSectionFor', () => {
  it('returns the last section that starts at or above the first visible row', () => {
    expect(activeSectionFor(2, [2, 5, 9])).toBe(0);
    expect(activeSectionFor(6, [2, 5, 9])).toBe(1);
    expect(activeSectionFor(30, [2, 5, 9])).toBe(2);
  });
});

describe('locationCartSummary', () => {
  const line = (over: Partial<CartLine>): CartLine => ({
    inventoryItemId: 'a',
    quantity: 1,
    businessId: 'b1',
    businessLocationId: 'loc-1',
    itemData: { name: 'x', price: 3500, pickupPrice: 3300, currency: 'XAF' },
    ...over,
  });
  it('counts and totals only this location, with the pickup price for pickup', () => {
    const lines = [line({ quantity: 2 }), line({ businessLocationId: 'loc-2', quantity: 5 })];
    expect(locationCartSummary(lines, 'loc-1', 'delivery')).toEqual({ count: 2, total: 7000, currency: 'XAF' });
    expect(locationCartSummary(lines, 'loc-1', 'pickup')).toEqual({ count: 2, total: 6600, currency: 'XAF' });
    expect(locationCartSummary([], 'loc-1', 'pickup')).toEqual({ count: 0, total: 0, currency: null });
  });
});
