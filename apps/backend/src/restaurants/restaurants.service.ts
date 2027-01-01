import { Injectable, Logger, Optional } from '@nestjs/common';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { marketTimeZone } from '../common/market-timezones';
import { storeOpeningStatus } from '../common/store-opening-status.util';
import { restaurantHoursBlockOrders } from '../food/restaurant-hours.util';
import { isUuid } from '../common/uuid.util';
import { drinkCandidateWhere } from '../food/drink-classification.util';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { InventoryItemsService } from '../inventory-items/inventory-items.service';
import { storeFulfillmentSummary } from '../orders/fulfillment-eligibility.util';
import { pauseSwitchBlocks } from '../orders/location-pause.util';
import { DEFAULT_USER_TIMEZONE } from '../users/user-timezone.util';
import {
  buildRestaurantDirectoryWhere,
  clampRestaurantPage,
  compareRestaurants,
  dishDrinkKind,
  groupMenuSections,
  normalizeRestaurantQuery,
  RawDishRow,
  RESTAURANT_DIRECTORY_SCAN_MAX,
  RESTAURANT_MENU_MAX_DISHES,
  RESTAURANT_MENU_MAX_DRINKS,
  RESTAURANT_PREVIEW_DISHES,
  RestaurantMenuSection,
  RestaurantRow,
  toRestaurantDish,
} from './restaurants.util';

const RESTAURANTS_TTL_SECONDS = 60;
const DEMOTED_TIERS = new Set(['demote', 'restrict', 'suspend']);

const LOCATION_FIELDS = `
  id
  business_id
  name
  logo_url
  cuisine_label
  is_restaurant
  commission_pricing_mode
  hours_confirmed
  is_active
  operating_hours
  accepting_orders
  paused_until
  business {
    name
    is_verified
    can_accept_orders
    accepting_orders
    paused_until
    is_storefront_visible
    reliability_tier
  }
  address {
    city
    state
    country
    latitude
    longitude
  }
`;

const DISH_FIELDS = `
  id
  item_id
  selling_price
  commission_bps
  legacy_client_price
  legacy_commission_bps
  food_settings {
    marked_unavailable_at
    availability_slots(order_by: [{ day_of_week: asc }, { start_time: asc }]) {
      day_of_week
      start_time
      end_time
    }
  }
  item {
    id
    name
    description
    currency
    is_cooked_food
    stripe_tax_code_id
    pay_at_pickup_enabled
    preparation_minutes
    item_sub_category {
      id
      name
      item_category {
        name
      }
    }
    item_images(order_by: { display_order: asc }, limit: 1) {
      image_url
      display_url
      thumbnail
    }
  }
`;

/** Directory: restaurant locations (partial index on is_restaurant), capped. */
export const RESTAURANT_DIRECTORY_GQL = `
  query RestaurantDirectory($where: business_locations_bool_exp!, $limit: Int!) {
    business_locations(where: $where, limit: $limit, order_by: [{ name: asc }, { id: asc }]) {
      ${LOCATION_FIELDS}
    }
  }
`;

/**
 * One round trip for a page of restaurants: up to $n preview dishes per location (Hasura
 * compiles the nested limit to a LATERAL join on idx_business_inventory_location), a pickup
 * existence check and the dish count.
 */
export const RESTAURANT_PAGE_DETAILS_GQL = `
  query RestaurantPageDetails(
    $ids: [uuid!]!
    $w: business_inventory_bool_exp!
    $wPickup: business_inventory_bool_exp!
    $n: Int!
  ) {
    business_locations(where: { id: { _in: $ids } }) {
      id
      commission_pricing_mode
      dishes: business_inventory(
        where: $w
        limit: $n
        order_by: [{ created_at: desc }, { id: asc }]
      ) {
        ${DISH_FIELDS}
      }
      pickup_item: business_inventory(where: $wPickup, limit: 1) {
        id
      }
      dish_count: business_inventory_aggregate(where: $w) {
        aggregate {
          count
        }
      }
    }
  }
`;

/**
 * Menu: the location, its Food-lane dishes and (drinks) its Shop-lane drink/alcohol candidates.
 * Drinks keep their shop category; classifyDrink makes the final call. Both lists are bounded
 * by business_location_id (idx_business_inventory_location) and a limit.
 */
export const RESTAURANT_MENU_GQL = `
  query RestaurantMenu(
    $id: uuid!
    $w: business_inventory_bool_exp!
    $limit: Int!
    $wDrinks: business_inventory_bool_exp!
    $drinkLimit: Int!
  ) {
    business_locations_by_pk(id: $id) {
      ${LOCATION_FIELDS}
      business {
        website_url
      }
    }
    business_inventory(where: $w, limit: $limit, order_by: [{ created_at: asc }, { id: asc }]) {
      ${DISH_FIELDS}
    }
    drinks: business_inventory(
      where: $wDrinks
      limit: $drinkLimit
      order_by: [{ created_at: asc }, { id: asc }]
    ) {
      ${DISH_FIELDS}
    }
  }
`;

interface LocationRecord {
  id: string;
  business_id: string;
  name: string;
  logo_url?: string | null;
  cuisine_label?: string | null;
  is_restaurant?: boolean | null;
  hours_confirmed?: boolean | null;
  is_active?: boolean | null;
  operating_hours?: unknown;
  accepting_orders?: boolean | null;
  paused_until?: string | null;
  business?: {
    name?: string | null;
    is_verified?: boolean | null;
    can_accept_orders?: boolean | null;
    accepting_orders?: boolean | null;
    paused_until?: string | null;
    is_storefront_visible?: boolean | null;
    reliability_tier?: string | null;
    website_url?: string | null;
  } | null;
  address?: {
    city?: string | null;
    state?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
}

export interface RestaurantsQuery {
  q?: string;
  limit?: string | number;
  offset?: string | number;
  country_code?: string;
  state?: string;
  origin_lat?: number;
  origin_lng?: number;
}

export interface RestaurantsPage {
  restaurants: RestaurantRow[];
  total: number;
  limit: number;
  offset: number;
}

export interface RestaurantMenu {
  restaurant: RestaurantRow;
  sections: RestaurantMenuSection[];
}

const pickupWhere = { item: { pay_at_pickup_enabled: { _eq: true } } };

@Injectable()
export class RestaurantsService {
  private readonly logger = new Logger(RestaurantsService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly inventoryItemsService: InventoryItemsService,
    @Optional() private readonly catalogCacheService?: CatalogCacheService,
    @Optional() private readonly deliveryConfigService?: DeliveryConfigService
  ) {}

  /** GET /restaurants: restaurants in the client's market, paged, optional q. */
  async listRestaurants(query: RestaurantsQuery): Promise<RestaurantsPage> {
    const page = clampRestaurantPage(query.limit, query.offset);
    const q = normalizeRestaurantQuery(query.q);
    const country = query.country_code?.trim().toUpperCase() || undefined;
    const state = query.state?.trim() || undefined;
    const hasOrigin =
      Number.isFinite(query.origin_lat) && Number.isFinite(query.origin_lng);
    const compute = () =>
      this.computeRestaurants({ ...query, country_code: country, state }, page, q);
    // Cache only when the answer does not depend on the caller (explicit market, no device origin).
    if (!this.catalogCacheService || !country || hasOrigin) return compute();
    const generation = await this.catalogCacheService.getGeneration('global');
    const key = [
      'restaurants:v1',
      `g${generation}`,
      country,
      state ?? '',
      q?.toLowerCase() ?? '',
      page.limit,
      page.offset,
    ].join(':');
    return this.catalogCacheService.getOrCompute(key, compute, {
      ttlSeconds: RESTAURANTS_TTL_SECONDS,
    });
  }

  private async computeRestaurants(
    query: RestaurantsQuery,
    page: { limit: number; offset: number },
    q: string | undefined
  ): Promise<RestaurantsPage> {
    const empty: RestaurantsPage = { restaurants: [], total: 0, ...page };
    const scope = await this.inventoryItemsService.resolveFoodLaneScope({
      country_code: query.country_code,
      state: query.state,
      origin_lat: query.origin_lat,
      origin_lng: query.origin_lng,
    });
    if (!scope) return empty;
    const res = await this.hasuraSystemService.executeQuery(RESTAURANT_DIRECTORY_GQL, {
      where: buildRestaurantDirectoryWhere(scope.where, q),
      limit: RESTAURANT_DIRECTORY_SCAN_MAX,
    });
    const locations: LocationRecord[] = (res?.business_locations ?? []).filter(
      (loc: LocationRecord) => !DEMOTED_TIERS.has(loc.business?.reliability_tier || 'ok')
    );
    if ((res?.business_locations ?? []).length >= RESTAURANT_DIRECTORY_SCAN_MAX) {
      this.logger.warn(`restaurants_directory_scan_cap hit (${RESTAURANT_DIRECTORY_SCAN_MAX})`);
    }
    if (locations.length === 0) return empty;
    const zones = new Map<string, Promise<string>>();
    const now = new Date();
    const rows = await Promise.all(
      locations.map(async (loc) =>
        this.toRow(loc, {
          timezone: await this.timezoneFor(loc.address?.country, zones),
          distance: this.inventoryItemsService.distanceWithinShopperRegion(
            scope.origin,
            scope.region,
            loc.address ?? null
          ),
          now,
        })
      )
    );
    rows.sort(compareRestaurants);
    const pageRows = rows.slice(page.offset, page.offset + page.limit);
    if (pageRows.length > 0) await this.attachPageDetails(pageRows, scope.where, now);
    return { restaurants: pageRows, total: rows.length, ...page };
  }

  /** Preview dishes, order modes and dish counts for one page (single bounded query). */
  private async attachPageDetails(
    rows: RestaurantRow[],
    foodWhere: Record<string, unknown>,
    now: Date
  ): Promise<void> {
    const res = await this.hasuraSystemService.executeQuery(RESTAURANT_PAGE_DETAILS_GQL, {
      ids: rows.map((r) => r.business_location_id),
      w: foodWhere,
      wPickup: { _and: [foodWhere, pickupWhere] },
      n: RESTAURANT_PREVIEW_DISHES,
    });
    const byId = new Map<string, any>(
      (res?.business_locations ?? []).map((l: any) => [l.id, l])
    );
    const dishRows: RawDishRow[] = [];
    for (const loc of byId.values()) dishRows.push(...(loc.dishes ?? []));
    const deals = await this.inventoryItemsService.activeDealsForInventoryIds(
      dishRows.map((d) => d.id)
    );
    for (const row of rows) {
      const loc = byId.get(row.business_location_id);
      const dishes: RawDishRow[] = loc?.dishes ?? [];
      row.preview_dishes = dishes.map((d) =>
        toRestaurantDish(d, deals[d.id], row.country, now, loc)
      );
      row.dish_count = Number(loc?.dish_count?.aggregate?.count ?? dishes.length) || 0;
      row.order_modes = this.orderModes(dishes.length > 0, (loc?.pickup_item?.length ?? 0) > 0, row.is_restaurant === true);
    }
  }

  /** GET /restaurants/:locationId/menu. Null when the location has no public dishes. */
  async getMenu(
    locationId: string,
    query: Pick<RestaurantsQuery, 'origin_lat' | 'origin_lng'> = {}
  ): Promise<RestaurantMenu | null> {
    const id = locationId?.trim();
    if (!id || !isUuid(id)) return null;
    // Store-page rules: same visibility as GET /inventory-items?business_location_id=…&food_only=true.
    const scope = await this.inventoryItemsService.resolveFoodLaneScope({
      business_location_id: id,
      origin_lat: query.origin_lat,
      origin_lng: query.origin_lng,
    });
    if (!scope) return null;
    // Drinks and alcohol keep their shop category: same rules as the shop store page.
    const shopWhere = await this.inventoryItemsService.resolveLocationShopLaneWhere(id);
    const res = await this.hasuraSystemService.executeQuery(RESTAURANT_MENU_GQL, {
      id,
      w: scope.where,
      limit: RESTAURANT_MENU_MAX_DISHES,
      wDrinks: shopWhere ? { _and: [shopWhere, drinkCandidateWhere()] } : { id: { _is_null: true } },
      drinkLimit: shopWhere ? RESTAURANT_MENU_MAX_DRINKS : 0,
    });
    const loc: LocationRecord | null = res?.business_locations_by_pk ?? null;
    if (
      !loc ||
      loc.is_active !== true ||
      loc.business?.is_storefront_visible !== true ||
      DEMOTED_TIERS.has(loc.business?.reliability_tier || 'ok')
    ) {
      return null;
    }
    const dishRows: RawDishRow[] = res?.business_inventory ?? [];
    if (dishRows.length === 0) return null;
    if (dishRows.length >= RESTAURANT_MENU_MAX_DISHES) {
      this.logger.warn(`restaurant_menu_dish_cap hit for ${id} (${RESTAURANT_MENU_MAX_DISHES})`);
    }
    const now = new Date();
    const drinkRows: RawDishRow[] = res?.drinks ?? [];
    const deals = await this.inventoryItemsService.activeDealsForInventoryIds([
      ...dishRows.map((d) => d.id),
      ...drinkRows.map((d) => d.id),
    ]);
    const country = loc.address?.country?.trim().toUpperCase() || null;
    const dishes = dishRows.map((d) =>
      toRestaurantDish(d, deals[d.id], country, now, loc)
    );
    const drinks = drinkRows.flatMap((d) => {
      const kind = dishDrinkKind(d);
      return kind
        ? [{ dish: toRestaurantDish(d, deals[d.id], country, now, loc), kind }]
        : [];
    });
    if (drinkRows.length >= RESTAURANT_MENU_MAX_DRINKS) {
      this.logger.warn(`restaurant_menu_drink_cap hit for ${id} (${RESTAURANT_MENU_MAX_DRINKS})`);
    }
    this.logger.debug(
      `restaurant_menu ${id}: dishes=${dishes.length} drinks=${drinks.filter((d) => d.kind === 'drink').length} alcohol=${drinks.filter((d) => d.kind === 'alcohol').length}`
    );
    const restaurant = this.toRow(loc, {
      timezone: await this.timezoneFor(loc.address?.country, new Map()),
      distance: this.inventoryItemsService.distanceWithinShopperRegion(
        scope.origin,
        scope.region,
        loc.address ?? null
      ),
      now,
    });
    restaurant.dish_count = dishes.length;
    restaurant.order_modes = this.orderModes(
      true,
      dishRows.some((d) => d.item?.pay_at_pickup_enabled === true),
      loc.is_restaurant === true
    );
    return { restaurant, sections: groupMenuSections(dishes, drinks) };
  }

  /**
   * Same rule as the store page header (storeFulfillmentSummary): every dish is cooked food,
   * so delivery is offered; pickup needs a pay-at-pickup dish, and eat-in also needs a restaurant location.
   */
  private orderModes(hasDishes: boolean, anyPickupDish: boolean, isRestaurant: boolean) {
    return storeFulfillmentSummary({
      rail: 'mobile_money',
      momoPayNowDeliveryEnabled: false,
      locationPayAfter: false,
      hasItems: hasDishes,
      anyPayOnDeliveryItem: false,
      anyCookedFoodItem: hasDishes,
      anyPickupItem: anyPickupDish,
      anyCookedFoodPickupItem: anyPickupDish,
      locationIsRestaurant: isRestaurant,
    });
  }

  private toRow(
    loc: LocationRecord,
    ctx: { timezone: string; distance: number | null; now: Date }
  ): RestaurantRow {
    const opening = storeOpeningStatus(loc.operating_hours, ctx.timezone, ctx.now);
    const hoursBlocked = restaurantHoursBlockOrders(loc);
    return {
      business_location_id: loc.id,
      business_id: loc.business_id,
      name: loc.name,
      business_name: loc.business?.name?.trim() || null,
      logo_url: loc.logo_url ?? null,
      cuisine_label: loc.cuisine_label?.trim() || null,
      is_restaurant: loc.is_restaurant === true,
      city: loc.address?.city?.trim() || null,
      state: loc.address?.state?.trim() || null,
      country: loc.address?.country?.trim().toUpperCase() || null,
      distance_meters: ctx.distance,
      is_verified: loc.business?.is_verified === true,
      can_accept_orders: loc.business?.can_accept_orders === true,
      orders_paused:
        pauseSwitchBlocks(loc.business?.accepting_orders, loc.business?.paused_until) ||
        pauseSwitchBlocks(loc.accepting_orders, loc.paused_until),
      is_open_now: hoursBlocked ? false : opening.is_open_now,
      next_change: hoursBlocked ? null : opening.next_change,
      timezone: opening.timezone,
      operating_hours: loc.operating_hours ?? null,
      website_url: loc.business?.website_url?.trim() || null,
      order_modes: { delivery: false, pickup: false, eat_in: false },
      dish_count: 0,
      preview_dishes: [],
    };
  }

  private timezoneFor(
    country: string | null | undefined,
    cache: Map<string, Promise<string>>
  ): Promise<string> {
    const code = country?.trim().toUpperCase() || '';
    const fallback = marketTimeZone(code) ?? DEFAULT_USER_TIMEZONE;
    if (!code || !this.deliveryConfigService) return Promise.resolve(fallback);
    let zone = cache.get(code);
    if (!zone) {
      zone = this.deliveryConfigService.getTimezone(code).catch(() => fallback);
      cache.set(code, zone);
    }
    return zone;
  }
}
