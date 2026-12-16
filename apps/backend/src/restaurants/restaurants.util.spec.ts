import {
  buildRestaurantDirectoryWhere,
  clampRestaurantPage,
  compareRestaurants,
  groupMenuSections,
  ilikeContains,
  normalizeRestaurantQuery,
  RestaurantDish,
  toRestaurantDish,
} from './restaurants.util';
import { clientUnitPrice } from '../order-pricing/order-pricing.util';

const dish = (over: Partial<RestaurantDish>): RestaurantDish => ({
  inventory_item_id: 'inv',
  item_id: 'item',
  name: 'Dish',
  description: null,
  image_url: null,
  currency: 'XAF',
  client_price: 1000,
  client_pickup_price: 1000,
  client_original_price: 1000,
  client_discounted_price: null,
  client_pickup_discounted_price: null,
  has_active_deal: false,
  deal_end_at: null,
  preparation_minutes: null,
  pay_at_pickup_enabled: false,
  subcategory: null,
  food_availability: null,
  ...over,
});

describe('restaurants.util', () => {
  it('clamps paging', () => {
    expect(clampRestaurantPage(undefined, undefined)).toEqual({ limit: 20, offset: 0 });
    expect(clampRestaurantPage('500', '-3')).toEqual({ limit: 50, offset: 0 });
    expect(clampRestaurantPage('0', '99999')).toEqual({ limit: 20, offset: 1000 });
    expect(clampRestaurantPage('abc', '40')).toEqual({ limit: 20, offset: 40 });
  });

  it('normalises q and escapes ILIKE wildcards', () => {
    expect(normalizeRestaurantQuery('  ndolé   au  boeuf ')).toBe('ndolé au boeuf');
    expect(normalizeRestaurantQuery('a')).toBeUndefined();
    expect(normalizeRestaurantQuery('x'.repeat(200))).toHaveLength(80);
    expect(ilikeContains('50%_off\\')).toBe('%50\\%\\_off\\\\%');
  });

  it('directory where: restaurants only, visible storefront, a dish in the food lane', () => {
    const food = { marker: 'food' };
    const json = JSON.stringify(buildRestaurantDirectoryWhere(food));
    expect(json).toContain('"is_restaurant":{"_eq":true}');
    expect(json).toContain('"is_active":{"_eq":true}');
    expect(json).toContain('"is_storefront_visible":{"_eq":true}');
    expect(json).toContain('"business_inventory":{"marker":"food"}');
    expect(json).not.toContain('_ilike');
  });

  it('directory q matches restaurant, business, cuisine and dish names in the food lane', () => {
    const where = buildRestaurantDirectoryWhere({ marker: 'food' }, 'poulet');
    const or = (where._and as any[])[4]._or;
    expect(or).toEqual([
      { name: { _ilike: '%poulet%' } },
      { business: { name: { _ilike: '%poulet%' } } },
      { cuisine_label: { _ilike: '%poulet%' } },
      {
        business_inventory: {
          _and: [{ marker: 'food' }, { item: { name: { _ilike: '%poulet%' } } }],
        },
      },
    ]);
  });

  it('dish prices are buyer prices from the shared helper and never expose the net price', () => {
    const out = toRestaurantDish(
      {
        id: 'inv-1',
        item_id: 'item-1',
        selling_price: 2000,
        commission_bps: 1000,
        item: { name: ' Ndolé ', currency: 'XAF', item_sub_category: { id: 's1', name: 'Mains' } },
      },
      undefined,
      'CM'
    );
    expect(out.client_price).toBe(clientUnitPrice(2000, 1000, 'XAF'));
    expect(out.client_price).toBeGreaterThan(2000);
    expect(out.name).toBe('Ndolé');
    expect(out.subcategory).toEqual({ id: 's1', name: 'Mains' });
    expect(out.has_active_deal).toBe(false);
    expect(out.client_discounted_price).toBeNull();
    const keys = Object.keys(out);
    for (const merchant of ['selling_price', 'commission_bps', 'original_price', 'discounted_price', 'legacy_client_price']) {
      expect(keys).not.toContain(merchant);
    }
  });

  it('deals apply to the buyer price like checkout', () => {
    const out = toRestaurantDish(
      { id: 'inv-1', item_id: 'i', selling_price: 2000, commission_bps: 1000, item: { currency: 'XAF' } },
      { discount_type: 'percentage', discount_value: 10, end_at: '2026-12-31T00:00:00Z' },
      'CM'
    );
    const base = clientUnitPrice(2000, 1000, 'XAF');
    expect(out.has_active_deal).toBe(true);
    expect(out.client_discounted_price).toBeCloseTo(base * 0.9, 5);
    expect(out.deal_end_at).toBe('2026-12-31T00:00:00Z');
  });

  it('groups menu sections by subcategory in a stable order, Other last', () => {
    const sections = groupMenuSections([
      dish({ inventory_item_id: 'b', name: 'Soya', subcategory: { id: 's2', name: 'Grill' } }),
      dish({ inventory_item_id: 'c', name: 'Water', subcategory: null }),
      dish({ inventory_item_id: 'a', name: 'ndolé', subcategory: { id: 's1', name: 'Dishes' } }),
      dish({ inventory_item_id: 'd', name: 'Beignets', subcategory: { id: 's1', name: 'Dishes' } }),
    ]);
    expect(sections.map((s) => s.name)).toEqual(['Dishes', 'Grill', null]);
    expect(sections[0].dishes.map((d) => d.inventory_item_id)).toEqual(['d', 'a']);
    expect(sections[2].id).toBeNull();
  });

  it('ranks open first, then nearest, then name', () => {
    const rows = [
      { business_location_id: '1', name: 'B', is_open_now: false, distance_meters: 10 },
      { business_location_id: '2', name: 'C', is_open_now: true, distance_meters: null },
      { business_location_id: '3', name: 'A', is_open_now: true, distance_meters: 500 },
      { business_location_id: '4', name: 'a', is_open_now: null, distance_meters: null },
    ];
    expect([...rows].sort(compareRestaurants).map((r) => r.business_location_id)).toEqual([
      '3',
      '2',
      '1',
      '4',
    ]);
  });
});
