import { describe, expect, it } from 'vitest';
import type { RestaurantDish } from '../types/restaurants';
import {
  defaultMode,
  dishPrice,
  isCookedFoodListing,
  normalizeCuisineLabel,
  offeredModes,
  restaurantCoverUri,
  restaurantInitials,
  restaurantName,
  restaurantPlaceParts,
  shouldOfferRestaurantPrompt,
  typicalPrepMinutes,
} from './restaurants';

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

describe('offeredModes / defaultMode', () => {
  it('keeps Delivery, Pickup, Eat in order and only what is offered', () => {
    expect(offeredModes({ delivery: false, pickup: true, eat_in: true })).toEqual(['pickup', 'eat_in']);
    expect(offeredModes({ delivery: true, pickup: true, eat_in: false })).toEqual(['delivery', 'pickup']);
    expect(offeredModes(null)).toEqual([]);
  });
  it('defaults to the first offered mode, delivery when unknown', () => {
    expect(defaultMode({ delivery: false, pickup: false, eat_in: true })).toBe('eat_in');
    expect(defaultMode(undefined)).toBe('delivery');
  });
});

describe('dishPrice (buyer prices from the API only)', () => {
  it('uses client_price for delivery and client_pickup_price for pickup and eat in', () => {
    expect(dishPrice(dish(), 'delivery')).toEqual({ price: 3500, original: null });
    expect(dishPrice(dish(), 'pickup')).toEqual({ price: 3300, original: null });
    expect(dishPrice(dish(), 'eat_in')).toEqual({ price: 3300, original: null });
  });
  it('falls back to the delivery buyer price when there is no pickup price', () => {
    expect(dishPrice(dish({ client_pickup_price: null }), 'pickup')).toEqual({ price: 3500, original: null });
  });
  it('shows the deal price with the original struck through', () => {
    const d = dish({
      has_active_deal: true,
      client_discounted_price: 3000,
      client_original_price: 3500,
      client_pickup_discounted_price: 2800,
    });
    expect(dishPrice(d, 'delivery')).toEqual({ price: 3000, original: 3500 });
    expect(dishPrice(d, 'pickup')).toEqual({ price: 2800, original: 3300 });
  });
  it('ignores discounted prices when no deal is active', () => {
    expect(dishPrice(dish({ client_discounted_price: 1000 }), 'delivery').price).toBe(3500);
  });
  it('returns null when the API sent no price', () => {
    expect(dishPrice(dish({ client_price: null, client_pickup_price: null }), 'delivery').price).toBeNull();
  });
});

describe('restaurant display helpers', () => {
  it('initials skip small words', () => {
    expect(restaurantInitials('Chez Mama Afrika')).toBe('MA');
    expect(restaurantInitials('Le Braisé de Mvog-Ada')).toBe('BM');
    expect(restaurantInitials('')).toBe('R');
  });
  it('place parts: cuisine then city (state when no city)', () => {
    expect(restaurantPlaceParts({ cuisine_label: 'Grill', city: 'Bastos', state: 'Centre' })).toEqual(['Grill', 'Bastos']);
    expect(restaurantPlaceParts({ cuisine_label: null, city: null, state: 'Centre' })).toEqual(['Centre']);
  });
  it('name falls back to the business name', () => {
    expect(restaurantName({ name: ' ', business_name: 'Mama Afrika' })).toBe('Mama Afrika');
  });
  it('cover is the first preview dish with an image', () => {
    expect(
      restaurantCoverUri({ preview_dishes: [dish(), dish({ image_url: 'https://img/2.jpg' })] })
    ).toBe('https://img/2.jpg');
    expect(restaurantCoverUri({ preview_dishes: [] })).toBeNull();
  });
  it('typical prep time is the median rounded to 5 minutes', () => {
    expect(
      typicalPrepMinutes([dish({ preparation_minutes: 12 }), dish({ preparation_minutes: 22 }), dish({ preparation_minutes: 40 })])
    ).toBe(20);
    expect(typicalPrepMinutes([dish({ preparation_minutes: null })])).toBeNull();
  });
});

describe('cooked food and the restaurant prompt (ask once, never automatic)', () => {
  it('detects cooked food by flag or category', () => {
    expect(isCookedFoodListing({ isCookedFood: true })).toBe(true);
    expect(isCookedFoodListing({ categoryName: 'Restaurant & Cooked Food' })).toBe(true);
    expect(isCookedFoodListing({ categoryName: 'Groceries' })).toBe(false);
  });
  const base = { published: true, isCookedFood: true, locationIsRestaurant: false, alreadyAsked: false };
  it('offers the prompt for a cooked dish published to a non-restaurant location', () => {
    expect(shouldOfferRestaurantPrompt(base)).toBe(true);
  });
  it('does not offer it when already a restaurant, unknown, already asked, not cooked, or a draft', () => {
    expect(shouldOfferRestaurantPrompt({ ...base, locationIsRestaurant: true })).toBe(false);
    expect(shouldOfferRestaurantPrompt({ ...base, locationIsRestaurant: null })).toBe(false);
    expect(shouldOfferRestaurantPrompt({ ...base, alreadyAsked: true })).toBe(false);
    expect(shouldOfferRestaurantPrompt({ ...base, isCookedFood: false })).toBe(false);
    expect(shouldOfferRestaurantPrompt({ ...base, published: false })).toBe(false);
  });
});

describe('normalizeCuisineLabel', () => {
  it('trims, collapses spaces, caps at 60 and clears blanks', () => {
    expect(normalizeCuisineLabel('  Cameroonian   ·  Grill ')).toBe('Cameroonian · Grill');
    expect(normalizeCuisineLabel('   ')).toBeNull();
    expect(normalizeCuisineLabel('x'.repeat(80))).toHaveLength(60);
  });
});
