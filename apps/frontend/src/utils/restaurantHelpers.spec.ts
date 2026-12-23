import {
  dishBuyerPrice,
  offeredModes,
  restaurantPath,
  type RestaurantDish,
} from '../types/restaurants';
import { matchesRestaurantFilter } from './restaurantFilters';
import { restaurantOpenLabel, weekdayLong } from '../utils/restaurantLabels';
import type { RestaurantRow } from '../types/restaurants';

jest.mock('../hooks/useRestaurants', () => ({ useRestaurants: () => ({ restaurants: [], total: 0 }) }));

const dish = (over: Partial<RestaurantDish> = {}): RestaurantDish => ({
  inventory_item_id: 'd1',
  item_id: 'i1',
  name: 'Ndolé & plantain',
  description: null,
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
  subcategory: null,
  food_availability: null,
  ...over,
});

const t = (_k: string, fallback: string, opts?: Record<string, unknown>) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(opts?.[k] ?? ''));

describe('restaurant price helpers', () => {
  it('uses the delivery buyer price for delivery', () => {
    expect(dishBuyerPrice(dish(), 'delivery')).toEqual({ price: 3500, original: null });
  });

  it('uses the pickup buyer price for pickup and eat-in', () => {
    expect(dishBuyerPrice(dish(), 'pickup').price).toBe(3300);
    expect(dishBuyerPrice(dish(), 'eat_in').price).toBe(3300);
  });

  it('falls back to the delivery price when no pickup price is sent', () => {
    expect(dishBuyerPrice(dish({ client_pickup_price: null }), 'pickup').price).toBe(3500);
  });

  it('shows the deal price with the original struck through', () => {
    const d = dish({ has_active_deal: true, client_discounted_price: 3000 });
    expect(dishBuyerPrice(d, 'delivery')).toEqual({ price: 3000, original: 3500 });
  });

  it('lists only offered modes in display order', () => {
    expect(offeredModes({ delivery: false, pickup: true, eat_in: true })).toEqual(['pickup', 'eat_in']);
    expect(offeredModes(undefined)).toEqual([]);
  });

  it('links to the store route with the food menu flag', () => {
    expect(restaurantPath('loc 1')).toBe('/store/loc%201?menu=food');
  });
});

describe('Food page filters and open labels', () => {
  const row = (over: Partial<RestaurantRow>) =>
    ({ is_open_now: true, order_modes: { delivery: true, pickup: false, eat_in: false }, ...over }) as RestaurantRow;

  it('filters by open now and by order mode', () => {
    expect(matchesRestaurantFilter(row({}), 'all')).toBe(true);
    expect(matchesRestaurantFilter(row({ is_open_now: false }), 'open')).toBe(false);
    expect(matchesRestaurantFilter(row({}), 'pickup')).toBe(false);
    expect(matchesRestaurantFilter(row({}), 'delivery')).toBe(true);
  });

  it('labels open and closed restaurants with the next change', () => {
    const open = restaurantOpenLabel(
      { is_open_now: true, next_change: { type: 'closes', at: '', local_time: '22:00', day: 'monday', is_today: true } },
      t as never,
      'en'
    );
    expect(open).toEqual({ open: true, text: 'Open', detail: 'Closes 22:00' });
    const closed = restaurantOpenLabel(
      { is_open_now: false, next_change: { type: 'opens', at: '', local_time: '11:00', day: 'tuesday', is_today: false } },
      t as never,
      'en'
    );
    expect(closed?.detail).toBe('Opens Tue 11:00');
    const closedToday = restaurantOpenLabel(
      { is_open_now: false, next_change: { type: 'opens', at: '', local_time: '09:00', day: 'monday', is_today: true } },
      t as never,
      'en'
    );
    expect(closedToday?.detail).toBe('Opens 09:00');
    expect(restaurantOpenLabel({ is_open_now: null, next_change: null }, t as never, 'en')).toBeNull();
  });

  it('localizes weekday names', () => {
    expect(weekdayLong('monday', 'fr').toLowerCase()).toBe('lundi');
  });
});
