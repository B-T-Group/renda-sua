import { attachClientPrices } from '../inventory-items/client-price.interceptor';
import { buildFoodAvailabilityPayload } from '../food/food-item-availability.mapper';
import type { FoodAvailabilityPayload } from '../food/food-item-availability.mapper';
import type { StoreNextChange } from '../common/store-opening-status.util';
import type { StoreFulfillmentSummary } from '../orders/fulfillment-eligibility.util';
import { classifyDrink, DrinkKind } from '../food/drink-classification.util';
import {
  menuSectionByKey,
  menuSectionForSubcategory,
  RestaurantMenuSectionDef,
  RestaurantMenuSectionKey,
} from '../food/restaurant-menu-sections';

export const RESTAURANTS_DEFAULT_LIMIT = 20;
export const RESTAURANTS_MAX_LIMIT = 50;
export const RESTAURANTS_MAX_OFFSET = 1000;
/** Safety cap on restaurant locations read before ranking (market-scoped, partial index). */
export const RESTAURANT_DIRECTORY_SCAN_MAX = 500;
export const RESTAURANT_PREVIEW_DISHES = 4;
/** Safety cap on dishes in one menu response. */
export const RESTAURANT_MENU_MAX_DISHES = 300;
export const RESTAURANT_QUERY_MAX_LENGTH = 80;
/** Safety cap on shop drinks/alcohol pulled into one menu (Drinks & Juices and Alcohol sections). */
export const RESTAURANT_MENU_MAX_DRINKS = 100;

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
  /** Alcoholic drink (alcohol tax code or alcohol category); checkout asks for the legal-age confirmation. */
  is_alcohol: boolean;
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
  orders_paused: boolean;
  is_open_now: boolean | null;
  next_change: StoreNextChange | null;
  timezone: string | null;
  operating_hours: unknown;
  /** Business website (menu payload only; null when not set). */
  website_url?: string | null;
  order_modes: StoreFulfillmentSummary;
  dish_count: number;
  preview_dishes: RestaurantDish[];
}

export interface RestaurantMenuSection {
  /**
   * Dish subcategory id; "section:<key>" for a fixed section with no cooked subcategory row
   * (e.g. Alcohol); null for dishes without a subcategory.
   */
  id: string | null;
  /** Fixed section key (breakfast, starters, mains, …, alcohol, other); null for any other subcategory. */
  key: RestaurantMenuSectionKey | null;
  /** English label of a fixed section, or the stored subcategory name. */
  name: string | null;
  name_en: string | null;
  name_fr: string | null;
  /** Display order: fixed sections 10–100, other subcategories 500, "Other dishes" 999. */
  sort_order: number;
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
    stripe_tax_code_id?: string | null;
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
  now: Date = new Date(),
  location?: {
    is_restaurant?: boolean | null;
    commission_pricing_mode?: string | null;
    hours_confirmed?: boolean | null;
    operating_hours?: unknown;
  } | null
): RestaurantDish {
  const currency = row.item?.currency ?? null;
  const original = num(row.selling_price);
  const priced: Record<string, any> = {
    selling_price: row.selling_price,
    commission_bps: row.commission_bps,
    legacy_client_price: row.legacy_client_price,
    legacy_commission_bps: row.legacy_commission_bps,
    commission_pricing_mode: location?.commission_pricing_mode ?? null,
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
      business_location: {
        address: { country },
        is_restaurant: location?.is_restaurant,
        hours_confirmed: location?.hours_confirmed,
        operating_hours: location?.operating_hours,
      },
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
    is_alcohol: dishDrinkKind(row) === 'alcohol',
    food_availability: availability ?? null,
  };
}

const byText = (a: string | null | undefined, b: string | null | undefined): number =>
  (a ?? '').localeCompare(b ?? '', 'en', { sensitivity: 'base' });

/** Drink kind of an inventory row from its category, subcategory and tax code. */
export function dishDrinkKind(row: RawDishRow): DrinkKind | null {
  const sub = row.item?.item_sub_category;
  return classifyDrink({
    categoryName: sub?.item_category?.name ?? null,
    subCategoryName: sub?.name ?? null,
    stripeTaxCodeId: row.item?.stripe_tax_code_id ?? null,
  });
}

const UNKNOWN_SECTION_ORDER = 500;

function fixedSection(def: RestaurantMenuSectionDef, id: string | null): RestaurantMenuSection {
  return {
    id: id ?? `section:${def.key}`,
    key: def.key,
    name: def.en,
    name_en: def.en,
    name_fr: def.fr,
    sort_order: def.order,
    dishes: [],
  };
}

/**
 * Menu sections in the fixed order (Breakfast, Starters & Salads, Main Dishes, Grills & BBQ,
 * Fast Food, Sides, Snacks, Desserts & Pastries, Drinks & Juices, Alcohol), then any other
 * subcategory alphabetically, then "Other dishes" (Local Dishes), then dishes with no
 * subcategory. Cooked dishes group by subcategory. Shop drinks (rows that keep their shop
 * category) join Drinks & Juices or Alcohol by drink kind. Dishes sort by name, then
 * inventory id. Empty sections are not returned. Stable for the same data.
 */
export function groupMenuSections(
  dishes: RestaurantDish[],
  drinks: Array<{ dish: RestaurantDish; kind: DrinkKind }> = []
): RestaurantMenuSection[] {
  const sections = new Map<string, RestaurantMenuSection>();
  const byDef = (def: RestaurantMenuSectionDef, id: string | null): RestaurantMenuSection => {
    const mapKey = `k:${def.key}`;
    let section = sections.get(mapKey);
    if (!section) {
      section = fixedSection(def, id);
      sections.set(mapKey, section);
    } else if (id && section.id?.startsWith('section:')) {
      section.id = id;
    }
    return section;
  };
  for (const dish of dishes) {
    const sub = dish.subcategory;
    const def = sub ? menuSectionForSubcategory(sub.name) : null;
    if (def) {
      byDef(def, sub?.id != null ? String(sub.id) : null).dishes.push(dish);
      continue;
    }
    const mapKey = sub?.id != null ? `s:${sub.id}` : '';
    let section = sections.get(mapKey);
    if (!section) {
      section =
        sub?.id != null
          ? {
              id: String(sub.id),
              key: null,
              name: sub.name || null,
              name_en: sub.name || null,
              name_fr: sub.name || null,
              sort_order: UNKNOWN_SECTION_ORDER,
              dishes: [],
            }
          : {
              id: null,
              key: null,
              name: null,
              name_en: null,
              name_fr: null,
              sort_order: Number.MAX_SAFE_INTEGER,
              dishes: [],
            };
      sections.set(mapKey, section);
    }
    section.dishes.push(dish);
  }
  const seen = new Set(dishes.map((d) => d.inventory_item_id));
  for (const { dish, kind } of drinks) {
    if (seen.has(dish.inventory_item_id)) continue;
    seen.add(dish.inventory_item_id);
    const def = menuSectionByKey(kind === 'alcohol' ? 'alcohol' : 'drinks');
    if (def) byDef(def, null).dishes.push(dish);
  }
  const out = [...sections.values()].filter((section) => section.dishes.length > 0);
  for (const section of out) {
    section.dishes.sort(
      (a, b) =>
        byText(a.name, b.name) || a.inventory_item_id.localeCompare(b.inventory_item_id)
    );
  }
  return out.sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      byText(a.name, b.name) ||
      String(a.id ?? '').localeCompare(String(b.id ?? ''))
  );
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
