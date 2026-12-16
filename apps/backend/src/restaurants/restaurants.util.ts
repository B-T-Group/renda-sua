import { attachClientPrices } from '../inventory-items/client-price.interceptor';
import { buildFoodAvailabilityPayload } from '../food/food-item-availability.mapper';
import type { FoodAvailabilityPayload } from '../food/food-item-availability.mapper';
import type { StoreNextChange } from '../common/store-opening-status.util';
import type { StoreFulfillmentSummary } from '../orders/fulfillment-eligibility.util';

export const RESTAURANTS_DEFAULT_LIMIT = 20;
export const RESTAURANTS_MAX_LIMIT = 50;
export const RESTAURANTS_MAX_OFFSET = 1000;
/** Safety cap on restaurant locations read before ranking (market-scoped, partial index). */
export const RESTAURANT_DIRECTORY_SCAN_MAX = 500;
export const RESTAURANT_PREVIEW_DISHES = 4;
/** Safety cap on dishes in one menu response. */
export const RESTAURANT_MENU_MAX_DISHES = 300;
export const RESTAURANT_QUERY_MAX_LENGTH = 80;

export interface RestaurantDish {
  inventory_item_id: string;
  item_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  currency: string | null;
  /** Buyer prices (business price + Rendasua commission). Business net prices are never returned. */
  client_price: number | null;
  client_pickup_price: number | null;
  client_original_price: number | null;
  client_discounted_price: number | null;
  client_pickup_discounted_price: number | null;
  has_active_deal: boolean;
  deal_end_at: string | null;
  preparation_minutes: number | null;
  pay_at_pickup_enabled: boolean;
  subcategory: { id: string; name: string } | null;
  food_availability: FoodAvailabilityPayload | null;
}

export interface RestaurantRow {
  business_location_id: string;
  business_id: string;
  name: string;
  business_name: string | null;
  logo_url: string | null;
  cuisine_label: string | null;
  is_restaurant: boolean;
  city: string | null;
  state: string | null;
  country: string | null;
  distance_meters: number | null;
  is_verified: boolean;
  can_accept_orders: boolean;
  is_open_now: boolean | null;
  next_change: StoreNextChange | null;
  timezone: string | null;
  operating_hours: unknown;
  order_modes: StoreFulfillmentSummary;
  dish_count: number;
  preview_dishes: RestaurantDish[];
}

export interface RestaurantMenuSection {
  /** Dish subcategory id; null for dishes without a subcategory ("Other"). */
  id: string | null;
  name: string | null;
  dishes: RestaurantDish[];
}

export interface RawDishRow {
  id: string;
  item_id: string;
  selling_price?: number | string | null;
  commission_bps?: number | string | null;
  legacy_client_price?: number | string | null;
  legacy_commission_bps?: number | string | null;
  food_settings?: unknown;
  item?: {
    id?: string;
    name?: string | null;
    description?: string | null;
    currency?: string | null;
    is_cooked_food?: boolean | null;
    pay_at_pickup_enabled?: boolean | null;
    preparation_minutes?: number | null;
    item_sub_category?: {
      id?: string | null;
      name?: string | null;
      item_category?: { name?: string | null } | null;
    } | null;
    item_images?: Array<{
      image_url?: string | null;
      display_url?: string | null;
      thumbnail?: string | null;
    }> | null;
  } | null;
}

export interface DealRow {
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  end_at: string;
}

export function clampRestaurantPage(
  limit?: string | number,
  offset?: string | number
): { limit: number; offset: number } {
  const l = Math.trunc(Number(limit));
  const o = Math.trunc(Number(offset));
  return {
    limit:
      Number.isFinite(l) && l >= 1 ? Math.min(l, RESTAURANTS_MAX_LIMIT) : RESTAURANTS_DEFAULT_LIMIT,
    offset: Number.isFinite(o) && o > 0 ? Math.min(o, RESTAURANTS_MAX_OFFSET) : 0,
  };
}

/** Trimmed, single-spaced, capped search text; undefined when shorter than 2 characters. */
export function normalizeRestaurantQuery(q?: string | null): string | undefined {
  const text = (q ?? '').replace(/\s+/g, ' ').trim().slice(0, RESTAURANT_QUERY_MAX_LENGTH);
  return text.length >= 2 ? text : undefined;
}

/** ILIKE pattern with %, _ and \\ escaped so user text matches literally. */
export function ilikeContains(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * business_locations filter for the directory: active restaurant locations of visible,
 * storefront-enabled businesses with at least one dish in the public Food lane (foodWhere is
 * the business_inventory filter the store directory uses). q matches the restaurant name,
 * business name, cuisine or a dish name in that lane.
 */
export function buildRestaurantDirectoryWhere(
  foodWhere: Record<string, unknown>,
  q?: string
): Record<string, unknown> {
  const and: Record<string, unknown>[] = [
    { is_restaurant: { _eq: true } },
    { is_active: { _eq: true } },
    { business: { is_storefront_visible: { _eq: true } } },
    { business_inventory: foodWhere },
  ];
  if (q) {
    const pattern = ilikeContains(q);
    and.push({
      _or: [
        { name: { _ilike: pattern } },
        { business: { name: { _ilike: pattern } } },
        { cuisine_label: { _ilike: pattern } },
        {
          business_inventory: {
            _and: [foodWhere, { item: { name: { _ilike: pattern } } }],
          },
        },
      ],
    });
  }
  return { _and: and };
}

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);

/**
 * Public dish: buyer prices only, computed by attachClientPrices (the helper behind every
 * inventory-items client_* price, deals applied exactly as at checkout). Merchant
 * selling_price / commission fields are dropped from the output.
 */
export function toRestaurantDish(
  row: RawDishRow,
  deal: DealRow | undefined,
  country: string | null,
  now: Date = new Date()
): RestaurantDish {
  const currency = row.item?.currency ?? null;
  const original = num(row.selling_price);
  const priced: Record<string, any> = {
    selling_price: row.selling_price,
    commission_bps: row.commission_bps,
    legacy_client_price: row.legacy_client_price,
    legacy_commission_bps: row.legacy_commission_bps,
    item: { currency },
  };
  if (original !== null) {
    priced.original_price = original;
    if (deal) {
      priced.discounted_price =
        deal.discount_type === 'percentage'
          ? Math.max(0, original * (1 - deal.discount_value / 100))
          : Math.max(0, original - deal.discount_value);
      priced.deal_discount_type = deal.discount_type;
      priced.deal_discount_value = deal.discount_value;
    } else {
      priced.discounted_price = original;
    }
  }
  attachClientPrices(priced);
  const image = row.item?.item_images?.[0];
  const sub = row.item?.item_sub_category;
  const availability = buildFoodAvailabilityPayload(
    {
      item: row.item ?? null,
      food_settings: (row.food_settings as any) ?? null,
      business_location: { address: { country } },
    },
    now
  );
  return {
    inventory_item_id: row.id,
    item_id: row.item_id,
    name: row.item?.name?.trim() ?? '',
    description: row.item?.description?.trim() || null,
    image_url: image?.display_url || image?.thumbnail || image?.image_url || null,
    currency,
    client_price: num(priced.client_price),
    client_pickup_price: num(priced.client_pickup_price),
    client_original_price: num(priced.client_original_price),
    client_discounted_price: deal ? num(priced.client_discounted_price) : null,
    client_pickup_discounted_price: deal ? num(priced.client_pickup_discounted_price) : null,
    has_active_deal: Boolean(deal),
    deal_end_at: deal?.end_at ?? null,
    preparation_minutes: num(row.item?.preparation_minutes),
    pay_at_pickup_enabled: row.item?.pay_at_pickup_enabled === true,
    subcategory: sub?.id ? { id: sub.id, name: sub.name?.trim() || '' } : null,
    food_availability: availability ?? null,
  };
}

const byText = (a: string | null | undefined, b: string | null | undefined): number =>
  (a ?? '').localeCompare(b ?? '', 'en', { sensitivity: 'base' });

/**
 * Menu sections by dish subcategory: sections by name (then id), "Other" (no subcategory)
 * last; dishes by name (then inventory id). Stable for the same data.
 */
export function groupMenuSections(dishes: RestaurantDish[]): RestaurantMenuSection[] {
  const sections = new Map<string, RestaurantMenuSection>();
  for (const dish of dishes) {
    const key = dish.subcategory?.id ?? '';
    let section = sections.get(key);
    if (!section) {
      section = {
        id: dish.subcategory?.id ?? null,
        name: dish.subcategory?.name ?? null,
        dishes: [],
      };
      sections.set(key, section);
    }
    section.dishes.push(dish);
  }
  const out = [...sections.values()];
  for (const section of out) {
    section.dishes.sort(
      (a, b) =>
        byText(a.name, b.name) || a.inventory_item_id.localeCompare(b.inventory_item_id)
    );
  }
  return out.sort((a, b) => {
    if (a.id === null) return b.id === null ? 0 : 1;
    if (b.id === null) return -1;
    return byText(a.name, b.name) || a.id.localeCompare(b.id);
  });
}

/** Open now first, then nearest (unknown distance last), then name, then id. */
export function compareRestaurants(
  a: Pick<RestaurantRow, 'is_open_now' | 'distance_meters' | 'name' | 'business_location_id'>,
  b: Pick<RestaurantRow, 'is_open_now' | 'distance_meters' | 'name' | 'business_location_id'>
): number {
  const openA = a.is_open_now === true ? 0 : 1;
  const openB = b.is_open_now === true ? 0 : 1;
  if (openA !== openB) return openA - openB;
  const da = a.distance_meters ?? Number.POSITIVE_INFINITY;
  const db = b.distance_meters ?? Number.POSITIVE_INFINITY;
  if (da !== db) return da - db;
  return byText(a.name, b.name) || a.business_location_id.localeCompare(b.business_location_id);
}
