import type {
  RestaurantDish,
  RestaurantOrderMode,
  RestaurantRow,
} from '../types/restaurants';
import type { StoreFulfillmentSummary } from '../types/stores';
import { FOOD_CATEGORY_NAME } from './foodAvailability';

const MODE_ORDER: RestaurantOrderMode[] = ['delivery', 'pickup', 'eat_in'];

/** Order modes the restaurant offers, in a stable order (Delivery, Pickup, Eat in). */
export function offeredModes(modes: StoreFulfillmentSummary | null | undefined): RestaurantOrderMode[] {
  if (!modes) return [];
  return MODE_ORDER.filter((m) => modes[m] === true);
}

/** First offered mode; delivery when nothing is known. */
export function defaultMode(modes: StoreFulfillmentSummary | null | undefined): RestaurantOrderMode {
  return offeredModes(modes)[0] ?? 'delivery';
}

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export interface DishPrice {
  /** What the buyer pays (deal applied). */
  price: number | null;
  /** Price before the deal, shown struck through; null without a deal. */
  original: number | null;
}

/**
 * Buyer price of a dish for an order mode, straight from the API (never computed from a
 * business price). Pickup and eat-in use the pickup buyer price when the API sends one.
 */
export function dishPrice(dish: RestaurantDish, mode: RestaurantOrderMode): DishPrice {
  const deal = dish.has_active_deal === true;
  if (mode !== 'delivery') {
    const pickup = finite(dish.client_pickup_price);
    if (pickup !== null) {
      const discounted = deal ? finite(dish.client_pickup_discounted_price) : null;
      return discounted !== null && discounted < pickup
        ? { price: discounted, original: pickup }
        : { price: pickup, original: null };
    }
  }
  const base = finite(dish.client_price);
  const discounted = deal ? finite(dish.client_discounted_price) : null;
  if (discounted !== null && base !== null && discounted < base) {
    return { price: discounted, original: finite(dish.client_original_price) ?? base };
  }
  return { price: base, original: null };
}

/** Typical preparation time of a set of dishes (median, rounded to 5 min); null when unknown. */
export function typicalPrepMinutes(dishes: RestaurantDish[]): number | null {
  const mins = dishes
    .map((d) => finite(d.preparation_minutes))
    .filter((n): n is number => n !== null && n > 0)
    .sort((a, b) => a - b);
  if (mins.length === 0) return null;
  const mid = mins[Math.floor(mins.length / 2)];
  return Math.max(5, Math.round(mid / 5) * 5);
}

/** "MA" for "Chez Mama Afrika": first letters of the first two words that are not small words. */
export function restaurantInitials(name: string | null | undefined): string {
  const small = new Set(['chez', 'le', 'la', 'les', 'de', 'du', 'des', 'the', 'and', 'et', '&']);
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const main = words.filter((w) => !small.has(w.toLowerCase()));
  const pick = (main.length > 0 ? main : words).slice(0, 2);
  const letters = pick.map((w) => w[0]?.toUpperCase() ?? '').join('');
  return letters || 'R';
}

/** Short place line: cuisine, then the area (city, else state). */
export function restaurantPlaceParts(row: Pick<RestaurantRow, 'cuisine_label' | 'city' | 'state'>): string[] {
  const cuisine = row.cuisine_label?.trim() || null;
  const area = row.city?.trim() || row.state?.trim() || null;
  return [cuisine, area].filter((p): p is string => Boolean(p));
}

/** Restaurant display name: the location name, else the business name. */
export function restaurantName(row: Pick<RestaurantRow, 'name' | 'business_name'>): string {
  return row.name?.trim() || row.business_name?.trim() || '';
}

/** A dish image or the first preview dish image, used as the card cover. */
export function restaurantCoverUri(row: Pick<RestaurantRow, 'preview_dishes'>): string | null {
  return row.preview_dishes?.find((d) => Boolean(d.image_url))?.image_url ?? null;
}

/** Cooked food: the item flag or the "Restaurant & Cooked Food" category. */
export function isCookedFoodListing(input: {
  isCookedFood?: boolean | null;
  categoryName?: string | null;
}): boolean {
  return input.isCookedFood === true || (input.categoryName ?? '').trim() === FOOD_CATEGORY_NAME;
}

/**
 * Samuel 2026-12-16: when an owner adds a cooked-food item to a location that is not marked
 * as a restaurant, ask once whether to mark it. Nothing is marked automatically.
 */
export function shouldOfferRestaurantPrompt(input: {
  published: boolean;
  isCookedFood: boolean;
  /** null while unknown, or when the viewer cannot read it (not the owner). */
  locationIsRestaurant: boolean | null;
  alreadyAsked: boolean;
}): boolean {
  return (
    input.published &&
    input.isCookedFood &&
    input.locationIsRestaurant === false &&
    !input.alreadyAsked
  );
}

export const CUISINE_LABEL_MAX_LENGTH = 60;

/** Trimmed, single-spaced cuisine text capped at 60 characters; null when blank. */
export function normalizeCuisineLabel(value: string | null | undefined): string | null {
  const text = (value ?? '').replace(/\s+/g, ' ').trim().slice(0, CUISINE_LABEL_MAX_LENGTH).trim();
  return text || null;
}
