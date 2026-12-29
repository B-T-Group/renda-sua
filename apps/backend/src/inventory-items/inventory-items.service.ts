import { CatalogIndexService, type CatalogPageArgs } from './catalog-index/catalog-index.service';
import { isClassicSort, isRelevanceSort, legacyModeOf, type CatalogIndexSort } from './catalog-index/catalog-index.rollout';
import { classicComparator, rerankClassic } from './catalog-index/catalog-classic-parity';
import { comparePage, compareWalk, type CompareTarget } from './catalog-index/catalog-compare';
import { photoReport } from './catalog-index/catalog-photo-report';
import { retuneReport } from './catalog-index/catalog-retune-report';
import { appliesStoreDiversity, diversifyByStore } from './discovery/store-diversity';
import type { DiscoveryNewSort } from './discovery/discovery-sort.util';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { listingBuyerPrice } from '../order-pricing/order-pricing.util';
import { attachClientPrices, buyerSortPrice } from './client-price.interceptor';
import { GoogleDistanceService } from '../google/google-distance.service';
import {
  ItemEmbeddingService,
  type ItemSimilarityMatch,
} from '../embeddings/item-embedding.service';
import { sameCatalogCity } from '../common/same-region.util';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import {
  sellableParentStockWhere,
  VariantInventoryService,
} from '../item-variants/variant-inventory.service';
import { RbacService } from '../rbac/rbac.service';
import {
  fetchStripeEnabledCountries,
  isPayAfterConfirmBadgeVisible,
  isLocationPurchaseEnabled,
} from './inventory-catalog-eligibility.util';
import {
  buildLexicalItemSearchOr,
  buildStoreNameSearchOr,
} from './inventory-lexical-search.util';
import {
  buildInventoryItemNotFoundShareHtml,
  buildInventoryItemShareHtml,
} from './inventory-item-share-page.util';
import {
  buildFoodAvailabilityPayload,
  type FoodAvailabilityPayload,
} from '../food/food-item-availability.mapper';
import { FOOD_CATEGORY_NAME } from '../food/food.constants';
import { restaurantHoursBlockOrders } from '../food/restaurant-hours.util';
import { PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY } from '../food/pay-after-confirm.util';
import { marketTimeZone } from '../common/market-timezones';
import {
  storeOpeningStatus,
  type StoreNextChange,
} from '../common/store-opening-status.util';
import { DEFAULT_USER_TIMEZONE } from '../users/user-timezone.util';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import {
  storeFulfillmentSummary,
  type StoreFulfillmentSummary,
} from '../orders/fulfillment-eligibility.util';
import { pauseSwitchBlocks } from '../orders/location-pause.util';

/** Market flag read by checkout preflight for MoMo pay-now on delivery. */
const MOMO_PAY_NOW_DELIVERY_FLAG_KEY = 'momo_pay_now_delivery_enabled';
import {
  firstListedByItem,
  marketMeanRating,
  preferInStockListings,
  sortControlState,
  sortDiscovery,
  stockFirstStable,
  trustSignals,
  type DiscoverySort,
  type SortControlState,
} from './discovery/discovery-sort.util';
import { DiscoverySignalsService } from './discovery/discovery-signals.service';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import {
  buildInventoryCatalogCandidatesCacheKey,
  inventoryItemsCacheTtlSeconds,
} from '../catalog-cache/catalog-cache-keys';
import {
  type ExportOriginSummary,
  normalizeExportOriginCountry,
  summarizeExportOrigins,
} from './export-origins.util';
import {
  aggregateExportStoreRows,
  compareExportStores,
  type ExportStoreRow,
  type ExportStoresPage,
} from './export-stores.util';
import { listingRankSignals } from '../catalog-experience/catalog-listing-rank';
import { scoreRecommended, type PhotoQualityMap } from '../catalog-experience/photo-quality';
import {
  isPromotionActiveAt,
  type InventoryListingPromotion,
} from './listing-promotion.util';

export type InventorySortMode =
  | 'relevance'
  | 'fastest'
  | 'cheapest'
  | 'top_rated'
  | 'deals';

export type { InventoryListingPromotion } from './listing-promotion.util';
export interface InventoryItem {
  id: string;
  business_location_id: string;
  item_id: string;
  computed_available_quantity: number;
  selling_price: number;
  /** Rendasua commission rate of the listing's business, basis points (Hasura computed field). */
  commission_bps?: number | null;
  /** Buyer price = selling_price (merchant price) + commission. Added by ClientPriceInterceptor. */
  client_price?: number;
  client_original_price?: number;
  client_discounted_price?: number;
  /** Same prices at the store pickup / eat-in commission (6 %). Added by ClientPriceInterceptor. */
  client_pickup_price?: number;
  client_pickup_original_price?: number;
  client_pickup_discounted_price?: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  promotion?: InventoryListingPromotion | null;
  /**
   * Item page only (GET /inventory-items/:id), additive: what the item's store offers
   * (same summary as the store header). Present only when the item offers pickup;
   * omitted for export items, owner preview, or when the lookup fails.
   */
  store_fulfillment?: StoreFulfillmentSummary | null;
  /** Per-location variant price overrides (shared stock model). */
  variant_price_overrides?: Array<{
    id?: string;
    item_variant_id: string;
    selling_price: number;
  }> | null;
  viewsCount?: number;
  likes_count?: number;
  liked?: boolean;
  hasActiveDeal?: boolean;
  original_price?: number;
  discounted_price?: number;
  deal_discount_type?: 'percentage' | 'fixed';
  deal_discount_value?: number;
  deal_end_at?: string;
  /** False when MoMo location phone is missing or unverified (Stripe-country locations exempt). */
  payments_enabled?: boolean;
  /**
   * True when the listing's location has `pay_at_confirm` on, the platform kill switch is
   * enabled and the location is on the mobile-money rail (suppressed for Stripe countries).
   * Drives the optional storefront "Pay after the store confirms" badge.
   */
  pay_after_confirm_badge?: boolean;
  distance_text?: string;
  duration_text?: string;
  distance_value?: number;
  avg_rating?: number | null;
  rating_count?: number | null;
  /** Present only for items in the cooked-food category. */
  food_availability?: FoodAvailabilityPayload | null;
    item: {
      id: string;
      name: string;
      description: string;
      price: number;
      currency: string;
      weight: number;
      weight_unit: string;
      dimensions?: string | null;
      item_sub_category_id: number;
    sku: string;
    brand: {
      id: string;
      name: string;
    };
    model: string;
    color: string;
    is_fragile: boolean;
    is_perishable: boolean;
    is_used: boolean;
    requires_special_handling: boolean;
    max_delivery_distance: number;
    estimated_delivery_time: number;
    preparation_minutes?: number | null;
    min_order_quantity: number;
    max_order_quantity: number;
    is_active: boolean;
    export_available?: boolean;
    export_markets?: Array<{ country_code: string }>;
    created_at: string;
    updated_at: string;
    item_sub_category: {
      id: number;
      name: string;
      google_product_category?: string | number | null;
      google_product_category_row?: {
        id: string | number;
        name_en?: string | null;
        name_fr?: string | null;
      } | null;
      fb_product_category?: number | null;
      fb_product_category_row?: {
        id: number;
        name_en?: string | null;
        name_fr?: string | null;
      } | null;
      item_category: {
        id: number;
        name: string;
      };
    };
    item_images: Array<{
      id: string;
      image_url: string;
      image_type: string;
      alt_text?: string;
      caption?: string;
      display_order: number;
      thumbnail?: string | null;
      thumbnail_status?: string | null;
      display_url?: string | null;
    }>;
    tags?: Array<{ id: string; name: string }>;
    collections?: Array<{ id: string; slug: string; name: string }>;
    item_variants?: Array<{
      id: string;
      name: string;
      sku?: string | null;
      price?: number | null;
      weight?: number | null;
      weight_unit?: string | null;
      dimensions?: string | null;
      color?: string | null;
      attributes?: Record<string, unknown> | null;
      is_default?: boolean;
      sort_order?: number;
      item_variant_images: Array<{
        id: string;
        image_url: string;
        alt_text?: string | null;
        caption?: string | null;
        display_order: number;
        is_primary: boolean;
      }>;
    }>;
  };
  business_location: {
    id: string;
    business_id: string;
    name: string;
    location_type: string;
    is_primary: boolean;
    is_active?: boolean;
    logo_url?: string | null;
    pay_at_confirm?: boolean | null;
    mobile_payment_phone?: {
      is_verified?: boolean;
    } | null;
    business: {
      id: string;
      name: string;
      is_verified: boolean;
      is_storefront_visible?: boolean;
      can_accept_orders?: boolean;
    };
    address: {
      id: string;
      address_line_1: string;
      address_line_2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
      /** Used for distance ranking; optional when not geocoded. */
      latitude?: number | null;
      longitude?: number | null;
    };
  };
}

export interface GetInventoryItemsQuery {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  /** Exact match on `item_sub_category.name` (optional, with category). */
  subcategory?: string;
  /** Exact match on `business_location.name` (trimmed). */
  location_name?: string;
  /** Exact match on `business_location.business.name` (trimmed). */
  business_name?: string;
  brand?: string;
  min_price?: number;
  max_price?: number;
  currency?: string;
  is_active?: boolean;
  country_code?: string;
  state?: string;
  sort?: InventorySortMode;
  include_unavailable?: boolean;
  /** When set, only inventory rows for this business location (UUID). */
  business_location_id?: string;
  /** When set, only inventory rows for this business (UUID). */
  business_id?: string;
  /**
   * Explicit owner preview: when true and the caller is the verified business
   * owner, bypass storefront visibility / geo and include unavailable stock.
   */
  owner_preview?: boolean;
  /** Anonymous client approximate location (browser) for distance enrichment. */
  origin_lat?: number;
  origin_lng?: number;
  /** Filter by platform collection slug. */
  collection?: string;
  /** Restrict the list to the cooked-food category (the Food tab). */
  food_only?: boolean;
  /**
   * When true, return only export_available items exported to the viewer market
   * (no home-location country filter).
   */
  export_only?: boolean;
  /**
   * With `export_only`: list export items whose home listing (business location address)
   * is in this ISO-2 country, whatever the viewer market ("From {country}" view and the
   * public /exports/{cc} page). Absent leaves the destination-market behaviour unchanged.
   */
  origin_country?: string;
  /**
   * #342: set by the controller only when `discovery_sort_v1` is on for the market. Absent means
   * the pre-existing code path runs untouched.
   */
  discovery?: { sort: DiscoverySort };
  /** Set by the controller only (never read from the HTTP query): lets classic sorts use the catalog index. */
  catalog_classic?: boolean;
  /** #342 recovery (internal, never read from the HTTP query): restrict to these catalog items. */
  similar_item_ids?: string[];
}

/** HTTP price bound. "0" is a real filter; blank and non-numeric are omitted. */
export function parseCatalogPriceBound(
  value: string | undefined
): number | undefined {
  if (value == null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export type InventorySearchSuggestion =
  | { kind: 'term'; value: string }
  | {
      kind: 'product';
      inventoryId: string;
      title: string;
      imageUrl?: string | null;
      price: number;
      currency: string | null;
      available?: boolean;
    }
  | { kind: 'category'; value: string }
  | {
      kind: 'seller';
      businessId: string;
      /** Location UUID for storefront navigation when known. */
      businessLocationId?: string;
      name: string;
      logoUrl?: string | null;
    };

export interface TopInventoryLocationRow {
  id: string;
  name: string;
  logo_url: string | null;
  item_count: number;
  /** Straight-line distance in meters when origin coordinates are available. */
  distance_meters?: number | null;
}

export interface TopInventoryStoreRow {
  business_location_id: string;
  business_id: string;
  name: string; // location name
  /** City from the location address, when available. */
  city: string | null;
  logo_url: string | null;
  item_count: number;
  is_verified: boolean;
  can_accept_orders: boolean;
  orders_paused?: boolean;
  is_storefront_visible: boolean;
  /** True when the business is an active Rendasua payment-program partner. */
  is_partner?: boolean;
  /** Straight-line distance in meters when origin coordinates are available. */
  distance_meters?: number | null;
  /** Store header details (GET /inventory-items/stores/:id only). */
  address?: StoreHeaderAddress | null;
  phone?: string | null;
  email?: string | null;
  /** Business website (store detail only; null when not set). */
  website_url?: string | null;
  operating_hours?: unknown;
  is_open_now?: boolean | null;
  next_change?: StoreNextChange | null;
  timezone?: string | null;
  fulfillment?: StoreFulfillmentSummary | null;
  /** True when the signed-in caller follows this business; false for guests. */
  following?: boolean;
}

export interface StoreHeaderAddress {
  line: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface PaginatedInventoryItems {
  items: InventoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Present only when `discovery_sort_v1` is on (#342). */
  discovery?: { sort: DiscoverySort; sort_control: SortControlState };
  /**
   * Stores whose location or business name matched `search` (max 8).
   * Only set when a free-text search is active.
   */
  matched_stores?: TopInventoryStoreRow[];
}

export type CatalogShopperRegion = {
  country: string;
  state: string;
  city: string;
};

export type CatalogPlace = {
  country?: string | null;
  state?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};
const INVENTORY_LIST_DEFAULT_LIMIT = 20;
const INVENTORY_LIST_MAX_LIMIT = 50;
/** Cap rows scanned to rank locations by item count (avoids unbounded reads). */
const TOP_LOCATIONS_INVENTORY_SCAN_LIMIT = 20000;
/** Max listing rows to load when de-duplicating by catalog `item_id` (safety cap). */
const INVENTORY_CATALOG_FETCH_MAX = 20000;
/**
 * Rows per Hasura page on a cold full-market fetch. A 4000-row page of this
 * selection was ~1.26MB on CM (~3218 listings) and tripped Sentry's 500KB
 * large-HTTP-payload detector. ~800 rows stays near 300KB at that density.
 */
const INVENTORY_CATALOG_FETCH_CHUNK = 800;
/** Max Hasura list pages in flight while filling a cold candidate snapshot. */
const INVENTORY_CATALOG_FETCH_PARALLEL = 6;
/** Browse cards show one image; keep a few extras without shipping every photo. */
const CATALOG_LIST_IMAGE_LIMIT = 5;
const CATALOG_LIST_VARIANT_IMAGE_LIMIT = 1;

const CATALOG_INVENTORY_ROW_FIELDS = `
      id
      business_location_id
      item_id
      computed_available_quantity
      selling_price
      commission_bps
      legacy_client_price
      legacy_commission_bps
      is_active
      created_at
      updated_at
      promotion
      variant_price_overrides {
        id
        item_variant_id
        selling_price
        legacy_client_price
        legacy_commission_bps
      }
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
        pay_on_delivery_enabled
        export_available
        export_markets {
          country_code
        }
        pay_at_pickup_enabled
        shipping_enabled
        shipping_price
        shipping_currency
        price
        currency
        weight
        weight_unit
        dimensions
        item_sub_category_id
        sku
        likes_count
        brand {
          id
          name
        }
        model
        color
        is_fragile
        is_perishable
        is_used
        requires_special_handling
        max_delivery_distance
        estimated_delivery_time
        preparation_minutes
        min_order_quantity
        max_order_quantity
        is_active
        created_at
        updated_at
        item_sub_category {
          id
          name
          google_product_category
          fb_product_category
          google_product_category_row {
            id
            name_en
            name_fr
          }
          fb_product_category_row {
            id
            name_en
            name_fr
          }
          item_category {
            id
            name
          }
        }
        item_images(order_by: { display_order: asc }, limit: ${CATALOG_LIST_IMAGE_LIMIT}) {
          id
          image_url
          image_type
          alt_text
          caption
          display_order
          thumbnail
          thumbnail_status
          display_url
        }
        item_tags {
          tag {
            id
            name
          }
        }
        item_collections {
          collection {
            id
            slug
            name_en
            name_fr
          }
        }
        item_variants(
          where: { is_active: { _eq: true } }
          order_by: { sort_order: asc }
        ) {
          id
          name
          sku
          price
          quantity
          weight
          weight_unit
          dimensions
          color
          attributes
          is_default
          sort_order
          item_variant_images(order_by: { display_order: asc }, limit: ${CATALOG_LIST_VARIANT_IMAGE_LIMIT}) {
            id
            display_url
            thumbnail
            thumbnail_status
            image_url
            alt_text
            caption
            display_order
            is_primary
          }
        }
      }
      business_location {
        id
        business_id
        name
        location_type
        is_primary
        is_restaurant
        hours_confirmed
        operating_hours
        logo_url
        pay_at_confirm
        commission_pricing_mode
        mobile_payment_phone {
          is_verified
        }
        business {
          id
          name
          is_verified
          can_accept_orders
          is_storefront_visible
          accepting_orders
          reliability_tier
        }
        address {
          id
          address_line_1
          address_line_2
          city
          state
          postal_code
          country
          latitude
          longitude
        }
      }
`;

const CATALOG_INVENTORY_LIST_GQL = `
  query CatalogInventoryList($where: business_inventory_bool_exp!, $limit: Int!, $offset: Int!) {
    business_inventory(where: $where, limit: $limit, offset: $offset, order_by: {created_at: desc}) {
      ${CATALOG_INVENTORY_ROW_FIELDS}
    }
  }
`;

/** One page of distinct export items — avoids fetch-all + in-memory slice. */
const EXPORT_ORIGIN_ROWS_MAX = 5000;

const EXPORT_ORIGIN_ROWS_GQL = `
  query ExportOriginRows($where: business_inventory_bool_exp!, $limit: Int!) {
    business_inventory(where: $where, limit: $limit) {
      item_id
      business_location {
        business_id
        address {
          country
        }
      }
      item {
        export_markets {
          country_code
        }
      }
    }
  }
`;

const EXPORT_STORE_ROWS_GQL = `
  query ExportStoreRows($where: business_inventory_bool_exp!, $lim: Int!, $off: Int!) {
    business_inventory(where: $where, limit: $lim, offset: $off, order_by: { id: asc }) {
      item_id
      business_location_id
      created_at
    }
  }
`;

const CATALOG_EXPORT_PAGE_GQL = `
  query CatalogExportPage($where: business_inventory_bool_exp!, $limit: Int!, $offset: Int!) {
    items(
      where: { business_inventories: $where }
      limit: $limit
      offset: $offset
      order_by: { created_at: desc }
    ) {
      business_inventories(
        where: $where
        limit: 1
        order_by: { created_at: desc }
      ) {
        ${CATALOG_INVENTORY_ROW_FIELDS}
      }
    }
  }
`;

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function parseOptionalLatLng(
  lat?: number,
  lng?: number
): { lat: number; lng: number } | null {
  if (
    lat === undefined ||
    lng === undefined ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

/**
 * Viewer-independent catalog candidates shared through the catalog cache.
 * Rows are enriched (payments, views, deals, ratings) but carry no distance, no
 * per-user like state and no ranking.
 */
export interface CatalogCandidateSnapshot {
  empty: boolean;
  rows: InventoryItem[];
  total: number;
  productItemIds: string[];
  /** Store-name matches were merged in (search), so product matches rank first. */
  storeMatches: boolean;
  /** Search responses include matched_stores when store-name matching applies. */
  includeStoreMatches?: boolean;
  semanticScores?: Array<[string, number]>;
}

/** Cached candidate snapshot with freshness bounds for stale-while-revalidate. */
interface CatalogCandidateEnvelope {
  envelope: 'candidates-v2';
  freshUntil: number;
  staleUntil: number;
  snapshot: CatalogCandidateSnapshot;
}

@Injectable()
export class InventoryItemsService implements OnModuleInit {
  private readonly logger = new Logger(InventoryItemsService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly googleDistanceService: GoogleDistanceService,
    private readonly configService: ConfigService,
    private readonly itemEmbeddingService: ItemEmbeddingService,
    private readonly rbacService: RbacService,
    @Optional()
    private readonly variantInventory?: VariantInventoryService,
    @Optional()
    private readonly discoverySignals?: DiscoverySignalsService,
    @Optional()
    private readonly paymentRoutingService?: PaymentRoutingService,
    @Optional()
    private readonly deliveryConfigService?: DeliveryConfigService,
    @Optional()
    private readonly catalogIndex?: CatalogIndexService,
    @Optional()
    private readonly catalogCacheService?: CatalogCacheService
  ) {}

  /** In-process copy of shared candidate sets, keyed like Redis, valid until the Redis TTL. */
  private readonly catalogCandidatesMemory = new Map<string, CatalogCandidateEnvelope>();

  /**
   * Warm the default CM and CA candidate snapshots shortly after startup so the first
   * shopper after a deploy does not wait for a full-market build. Background only.
   */
  onModuleInit(): void {
    if (!this.catalogCacheService) return;
    if (process.env.NODE_ENV === 'test') return;
    const timer = setTimeout(() => {
      void this.warmDefaultCatalogCandidateSnapshots();
    }, 8_000);
    timer.unref?.();
  }

  private async warmDefaultCatalogCandidateSnapshots(): Promise<void> {
    // Sequential: finish the shared `all` snapshots before the `accepting` ones
    // used by deals and top_rated, so startup does not run two full-market builds at once.
    for (const sort of ['relevance', 'deals'] as const) {
      for (const country_code of ['CM', 'CA']) {
        try {
          await this.getInventoryItemsSharedCatalog({
            country_code,
            page: 1,
            limit: 25,
            sort,
          });
        } catch (error: any) {
          this.logger.warn(
            `Catalog candidate warmup skipped for ${country_code} ${sort}: ${error?.message ?? error}`
          );
        }
      }
    }
  }

  private readonly catalogCandidateRefreshes = new Map<string, Promise<void>>();
  private readonly catalogCandidateBuilds = new Map<string, Promise<CatalogCandidateEnvelope>>();
  private static readonly CATALOG_CANDIDATES_MEMORY_MAX_ENTRIES = 12;
  /** How long past its fresh TTL a snapshot is still served while a background refresh rebuilds it. */
  private static readonly CATALOG_CANDIDATES_STALE_GRACE_SECONDS = 10 * 60;

  private async resolveInventoryListGeo(
    query: GetInventoryItemsQuery
  ): Promise<{
    country_code?: string;
    state?: string;
    clientId: string | null;
  }> {
    let country_code = query.country_code;
    let state = query.state;
    let clientId: string | null = null;
    try {
      const user = await this.hasuraUserService.getUser();
      clientId = user?.client?.id ?? null;
      const addresses = user.addresses;
      if (addresses?.length) {
        const primary =
          addresses.find((a) => a.is_primary === true) ?? addresses[0];
        // Only fall back to the account address when the caller did not
        // explicitly pass a country_code (e.g. market selection takes priority).
        if (!country_code && primary?.country) {
          country_code = primary.country;
          state = primary.state ?? state;
        }
      }
    } catch {
      // Anonymous or invalid token
    }
    return { country_code, state, clientId };
  }

  private async resolveSemanticSearch(
    search: string
  ): Promise<
    | { empty: true }
    | { fallback: true }
    | { itemIds: string[]; scores: Map<string, number> }
  > {
    const q = this.itemEmbeddingService.normalizeSearchQuery(search);
    if (q.length < 2) {
      return { empty: true };
    }
    if (!this.itemEmbeddingService.isEmbeddingsSearchEnabled()) {
      return { fallback: true };
    }
    try {
      return await this.runSemanticSearch(q);
    } catch (error: any) {
      this.logger.error(
        `Semantic search failed: ${error?.message ?? error}`,
        error?.stack
      );
      return { fallback: true };
    }
  }

  private async runSemanticSearch(
    q: string
  ): Promise<
    | { empty: true }
    | { fallback: true }
    | { itemIds: string[]; scores: Map<string, number> }
  > {
    const hasEmbeddings =
      await this.itemEmbeddingService.hasAnyItemEmbeddings();
    if (!hasEmbeddings) {
      return { fallback: true };
    }
    const queryVector = await this.itemEmbeddingService.embedSearchQuery(q);
    const matches = await this.itemEmbeddingService.findSimilarItemIds(
      queryVector,
      this.itemEmbeddingService.getMinSimilarity(),
      this.itemEmbeddingService.getMatchLimit()
    );
    return this.assembleSemanticMatches(q, matches);
  }

  private async assembleSemanticMatches(
    q: string,
    matches: ItemSimilarityMatch[]
  ): Promise<
    | { empty: true }
    | { fallback: true }
    | { itemIds: string[]; scores: Map<string, number> }
  > {
    const scores = new Map<string, number>();
    for (const m of matches) {
      scores.set(m.item_id, m.similarity);
    }
    let itemIds = matches.map((m: ItemSimilarityMatch) => m.item_id);
    if (this.itemEmbeddingService.isSkuLikeQuery(q)) {
      itemIds = await this.mergeExactSkuMatches(q, itemIds, scores);
    }
    // No vector hits (e.g. embeddings cleared for Titan backfill) → lexical search.
    if (itemIds.length === 0) {
      return { fallback: true };
    }
    return { itemIds, scores };
  }

  private async mergeExactSkuMatches(
    q: string,
    itemIds: string[],
    scores: Map<string, number>
  ): Promise<string[]> {
    const skuIds = await this.itemEmbeddingService.findItemIdsByExactSku(q);
    for (const id of skuIds) {
      if (!scores.has(id)) {
        scores.set(id, 1);
        itemIds.push(id);
      }
    }
    return [...new Set(itemIds)];
  }

  private catalogSearchFromSemantic(
    q: string,
    semantic:
      | { fallback: true }
      | { itemIds: string[]; scores: Map<string, number> }
  ): {
    searchItemIds?: string[];
    searchSkuQuery?: string;
    searchTextQuery?: string;
  } {
    if ('fallback' in semantic) {
      return { searchTextQuery: q };
    }
    return {
      searchItemIds: semantic.itemIds,
      searchSkuQuery: this.itemEmbeddingService.isSkuLikeQuery(q)
        ? q
        : undefined,
    };
  }

  /** Kill switch (global row, default false). Fails closed: errors hide the badge. */
  private async isPayAfterLocationFlagEnabled(): Promise<boolean> {
    try {
      const res = await this.hasuraSystemService.executeQuery(
        `query PayAfterLocationFlag($key: String!) {
          application_configurations(
            where: { config_key: { _eq: $key }, country_code: { _is_null: true } }
            limit: 1
          ) { boolean_value }
        }`,
        { key: PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY }
      );
      return res?.application_configurations?.[0]?.boolean_value === true;
    } catch {
      return false;
    }
  }

  private async getStripeEnabledCountries(): Promise<string[]> {
    return fetchStripeEnabledCountries(this.hasuraSystemService);
  }

  private attachPaymentsEnabledToItems(
    items: InventoryItem[],
    stripeCountries: string[],
    payAfterFlagEnabled = false
  ): InventoryItem[] {
    return items.map((item) => {
      const storefrontVisible =
        item.business_location?.business?.is_storefront_visible === true;
      return {
        ...item,
        payments_enabled: isLocationPurchaseEnabled(
          item.business_location,
          stripeCountries
        ),
        pay_after_confirm_badge: isPayAfterConfirmBadgeVisible(
          item.business_location,
          stripeCountries,
          payAfterFlagEnabled
        ),
        business_location: item.business_location
          ? {
              ...item.business_location,
              business: {
                ...item.business_location.business,
                is_storefront_visible: storefrontVisible,
              },
            }
          : item.business_location,
      };
    });
  }

  private async attachPaymentsEnabledToItemsAsync(
    items: InventoryItem[]
  ): Promise<InventoryItem[]> {
    const [stripeCountries, payAfterFlagEnabled] = await Promise.all([
      this.getStripeEnabledCountries(),
      this.isPayAfterLocationFlagEnabled(),
    ]);
    const withPayments = this.attachPaymentsEnabledToItems(
      items,
      stripeCountries,
      payAfterFlagEnabled
    );
    if (!this.variantInventory) return withPayments;
    return this.variantInventory.attachAvailableQuantities(withPayments);
  }

  private async buildInventoryCatalogWhere(params: {
    is_active: boolean;
    include_unavailable: boolean;
    searchItemIds?: string[];
    searchSkuQuery?: string;
    searchTextQuery?: string;
    /** Match listings at stores whose location or business name contains this. */
    storeNameQuery?: string;
    category?: string;
    subcategory?: string;
    location_name?: string;
    business_name?: string;
    brand?: string;
    min_price?: number;
    max_price?: number;
    currency?: string;
    business_location_id?: string;
    business_id?: string;
    country_code?: string;
    state?: string;
    collection?: string;
    food_only?: boolean;
    requireCanAcceptOrders?: boolean;
    /** Owner preview: skip storefront visibility + geo scope. */
    ownerPreview?: boolean;
    /** Only export items for the viewer market (no location-country filter). */
    export_only?: boolean;
    /** With export_only: export items whose home location is in this country (ISO-2). */
    origin_country?: string;
    /** With export_only: every live export item with at least one destination (origin picker). */
    exportAnyOrigin?: boolean;
    /**
     * Include export_available listings without the default exclude filter
     * (store pages, wishlist).
     */
    includeExportListings?: boolean;
    /** Search mode: local non-export OR export markets matching viewer country. */
    includeExportInSearch?: boolean;
  }): Promise<{ unsupported: true } | { where: Record<string, unknown> }> {
    const {
      is_active,
      include_unavailable,
      searchItemIds,
      searchSkuQuery,
      searchTextQuery,
      storeNameQuery,
      category,
      subcategory,
      location_name,
      business_name,
      brand,
      min_price,
      max_price,
      currency,
      business_location_id,
      business_id,
      country_code,
      state,
      collection,
      food_only,
      ownerPreview,
      export_only = false,
      origin_country,
      exportAnyOrigin = false,
      includeExportListings = false,
      includeExportInSearch = false,
    } = params;

    const whereConditions: any[] = [];
    whereConditions.push({ is_active: { _eq: is_active } });
    if (!ownerPreview) {
      whereConditions.push({ item_variant_id: { _is_null: true } });
    }
    whereConditions.push({
      item: { moderation_status: { _eq: 'approved' } },
    });
    const businessFilter: Record<string, unknown> = {};
    if (!ownerPreview) {
      businessFilter.is_storefront_visible = { _eq: true };
    }
    if (params.requireCanAcceptOrders) {
      businessFilter.can_accept_orders = { _eq: true };
    }
    if (business_id?.trim()) {
      businessFilter.id = { _eq: business_id.trim() };
    }
    const locationFilter: Record<string, unknown> = {};
    if (!ownerPreview) {
      locationFilter.is_active = { _eq: true };
    }
    if (Object.keys(businessFilter).length > 0) {
      locationFilter.business = businessFilter;
    }
    if (Object.keys(locationFilter).length > 0) {
      whereConditions.push({ business_location: locationFilter });
    }
    if (!include_unavailable) {
      whereConditions.push(sellableParentStockWhere);
    }
    if (business_location_id?.trim()) {
      whereConditions.push({
        business_location_id: { _eq: business_location_id.trim() },
      });
    }
    if (searchTextQuery?.trim()) {
      whereConditions.push(buildLexicalItemSearchOr(searchTextQuery.trim()));
    } else if (searchItemIds !== undefined) {
      const orClause: Record<string, unknown>[] = [
        { item: { id: { _in: searchItemIds } } },
      ];
      if (searchSkuQuery?.trim()) {
        orClause.push({
          item: { sku: { _ilike: searchSkuQuery.trim() } },
        });
      }
      whereConditions.push(
        searchItemIds.length === 0 && orClause.length === 1
          ? { item: { id: { _in: [] as string[] } } }
          : { _or: orClause }
      );
    }
    if (storeNameQuery?.trim()) {
      whereConditions.push(buildStoreNameSearchOr(storeNameQuery.trim()));
    }
    if (category) {
      whereConditions.push({
        item: {
          item_sub_category: {
            item_category: { name: { _ilike: `%${category}%` } },
          },
        },
      });
    }
    if (subcategory?.trim()) {
      whereConditions.push({
        item: {
          item_sub_category: { name: { _eq: subcategory.trim() } },
        },
      });
    }
    if (food_only) {
      whereConditions.push({
        item: {
          item_sub_category: {
            item_category: { name: { _eq: FOOD_CATEGORY_NAME } },
          },
        },
      });
    }
    if (location_name?.trim()) {
      whereConditions.push({
        business_location: { name: { _eq: location_name.trim() } },
      });
    }
    if (business_name?.trim()) {
      whereConditions.push({
        business_location: {
          business: { name: { _eq: business_name.trim() } },
        },
      });
    }
    if (brand) {
      whereConditions.push({
        item: { brand: { name: { _ilike: `%${brand}%` } } },
      });
    }
    // Price bounds are what a client sees (merchant price + commission), so they filter the stored
    // buyer_price column (indexed, kept in sync by triggers), never the merchant selling_price.
    if (min_price !== undefined) {
      whereConditions.push({ buyer_price: { _gte: min_price } });
    }
    if (max_price !== undefined) {
      whereConditions.push({ buyer_price: { _lte: max_price } });
    }
    if (currency) {
      whereConditions.push({ item: { currency: { _eq: currency } } });
    }
    if (collection?.trim()) {
      whereConditions.push({
        item: {
          item_collections: {
            collection: { slug: { _eq: collection.trim() } },
          },
        },
      });
    }

    // When the caller scopes to an explicit store location, geo is implied by that
    // location. Applying the viewer's market/address country here would return zero
    // rows for a Cameroonian store viewed by a Canadian shopper (and false empties
    // on store detail pages). Same skip as ownerPreview / getInventoryStoreById.
    const skipCallerGeo =
      ownerPreview || Boolean(business_location_id?.trim());

    if (!skipCallerGeo && !export_only && (country_code || state)) {
      const ok = await this.validateLocationSupport(country_code, state);
      if (!ok) {
        const exportSearch = await this.exportSearchWhenLocalUnsupported(
          includeExportInSearch,
          country_code
        );
        if (!exportSearch) return { unsupported: true };
        whereConditions.push(exportSearch);
        return { where: { _and: whereConditions } };
      }
    }

    if (export_only && (exportAnyOrigin || origin_country?.trim())) {
      const origin = normalizeExportOriginCountry(origin_country);
      if (!exportAnyOrigin && !origin) {
        return { unsupported: true };
      }
      whereConditions.push(this.exportOriginItemFilter(exportAnyOrigin ? undefined : origin));
    } else if (export_only) {
      const code = country_code?.trim().toUpperCase();
      if (!code || !(await this.validateExportMarket(code))) {
        return { unsupported: true };
      }
      whereConditions.push(this.exportMarketItemFilter(code));
    } else if (includeExportInSearch && country_code?.trim()) {
      const code = country_code.trim().toUpperCase();
      const localAnd: Record<string, unknown>[] = [
        { item: { export_available: { _eq: false } } },
        {
          business_location: {
            address: { country: { _eq: code } },
          },
        },
      ];
      if (state) {
        localAnd.push({
          business_location: {
            address: { state: { _eq: state } },
          },
        });
      }
      whereConditions.push({
        _or: [
          { _and: localAnd },
          this.exportMarketItemFilter(code),
        ],
      });
    } else if (skipCallerGeo || includeExportListings) {
      if (!skipCallerGeo) {
        const geo = await this.buildSupportedLocationFilter(
          country_code,
          state
        );
        if (Object.keys(geo).length > 0) {
          whereConditions.push(geo);
        }
      }
      this.pushPublicStoreLane(whereConditions, {
        foodOnly: Boolean(food_only),
        skipCallerGeo,
        ownerPreview: Boolean(ownerPreview),
        includeExportListings,
      });
    } else {
      whereConditions.push(this.localCatalogScope(Boolean(food_only)));
      const geo = await this.buildSupportedLocationFilter(country_code, state);
      if (Object.keys(geo).length > 0) {
        whereConditions.push(geo);
      }
    }

    const where = whereConditions.length > 0 ? { _and: whereConditions } : {};
    return { where };
  }

  /** Shop and food menus stay local. Exports stay on the export menu. */
  private localCatalogScope(foodOnly: boolean): Record<string, unknown> {
    const local = { item: { export_available: { _eq: false } } };
    if (foodOnly) return local;
    return { _and: [local, this.excludeCookedFood()] };
  }

  /** Public store pages follow the same lane split as the shop menu. */
  private pushPublicStoreLane(
    whereConditions: Record<string, unknown>[],
    scope: {
      foodOnly: boolean;
      skipCallerGeo: boolean;
      ownerPreview: boolean;
      includeExportListings: boolean;
    }
  ): void {
    const publicStore =
      scope.skipCallerGeo && !scope.ownerPreview && !scope.includeExportListings;
    if (!publicStore) return;
    whereConditions.push(this.localCatalogScope(scope.foodOnly));
  }

  private excludeCookedFood(): Record<string, unknown> {
    return {
      _not: {
        _or: [
          { item: { is_cooked_food: { _eq: true } } },
          {
            item: {
              item_sub_category: {
                item_category: { name: { _eq: FOOD_CATEGORY_NAME } },
              },
            },
          },
        ],
      },
    };
  }

  private async buildSupportedLocationFilter(
    country_code?: string,
    state?: string
  ): Promise<Record<string, unknown>> {
    if (country_code || state) {
      const locationConditions: any[] = [];
      if (country_code) {
        locationConditions.push({
          business_location: {
            address: { country: { _eq: country_code } },
          },
        });
      }
      if (state) {
        locationConditions.push({
          business_location: {
            address: { state: { _eq: state } },
          },
        });
      }
      return { _and: locationConditions };
    }
    return {
      business_location: {
        address: {
          country: {
            _in: await this.getSupportedCountryCodes(),
          },
        },
      },
    };
  }

  /** Catalog distance uses the device coordinates sent with the request. */
  private async resolveTopLocationsOrigin(query: {
    origin_lat?: number;
    origin_lng?: number;
  }): Promise<{ lat: number; lng: number } | null> {
    return parseOptionalLatLng(query.origin_lat, query.origin_lng);
  }

  private async resolveShopperRegion(query: {
    origin_lat?: number;
    origin_lng?: number;
  }): Promise<CatalogShopperRegion | null> {
    const explicit = parseOptionalLatLng(query.origin_lat, query.origin_lng);
    if (!explicit) return null;
    return this.regionFromLatLng(explicit.lat, explicit.lng);
  }

  private async regionFromLatLng(
    lat: number,
    lng: number
  ): Promise<CatalogShopperRegion | null> {
    try {
      const geo = await this.googleDistanceService.reverseGeocode(lat, lng);
      const country = geo.country_code?.trim();
      const state = geo.state?.trim();
      const city = geo.city?.trim();
      if (!country || !state || !city) return null;
      return { country, state, city };
    } catch (error: any) {
      this.logger.debug(`Shopper region geocode skipped: ${error?.message ?? error}`);
      return null;
    }
  }

  private metersWithinRegion(
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null,
    place?: CatalogPlace | null
  ): number | null {
    if (!origin || !region || !sameCatalogCity(region, origin, place ?? {})) {
      return null;
    }
    const lat = place?.latitude;
    const lng = place?.longitude;
    if (lat == null || lng == null) return null;
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
    return haversineMeters(origin.lat, origin.lng, Number(lat), Number(lng));
  }

  private async countInventoryRowsByLocation(
    where: Record<string, unknown>
  ): Promise<Map<string, number>> {
    const scanQuery = `
      query ScanLocIds($where: business_inventory_bool_exp!, $lim: Int!) {
        business_inventory(where: $where, limit: $lim) {
          business_location_id
        }
      }
    `;
    const scanResult = await this.hasuraSystemService.executeQuery(scanQuery, {
      where,
      lim: TOP_LOCATIONS_INVENTORY_SCAN_LIMIT,
    });
    const rows: { business_location_id: string }[] =
      scanResult.business_inventory ?? [];
    const counts = new Map<string, number>();
    for (const r of rows) {
      const id = r.business_location_id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }

  private async fetchTopStripLocationsByIds(ids: string[]): Promise<
    Map<
      string,
      {
        id: string;
        name: string;
        logo_url: string | null;
        address?: CatalogPlace | null;
      }
    >
  > {
    const locQuery = `
      query TopLocDetails($ids: [uuid!]!) {
        business_locations(
          where: {
            id: { _in: $ids }
            address: { status: { _eq: active } }
          }
        ) {
          id
          name
          logo_url
          address {
            country
            state
            city
            latitude
            longitude
          }
        }
      }
    `;
    const locRes = await this.hasuraSystemService.executeQuery(locQuery, {
      ids,
    });
    const locRows: Array<{
      id: string;
      name: string;
      logo_url?: string | null;
      address?: CatalogPlace | null;
    }> = locRes.business_locations ?? [];
    return new Map(locRows.map((l) => [l.id, { ...l, logo_url: l.logo_url ?? null }]));
  }

  private scoreTopLocationsByDistance(
    counts: Map<string, number>,
    byId: Map<
      string,
      {
        address?: CatalogPlace | null;
      }
    >,
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null
  ): Array<{
    id: string;
    item_count: number;
    distance_meters: number | null;
  }> {
    return [...counts.keys()].map((id) => ({
      id,
      item_count: counts.get(id) ?? 0,
      distance_meters: this.metersWithinRegion(
        origin,
        region,
        byId.get(id)?.address
      ),
    }));
  }

  private rankTopLocationsByOrigin(
    counts: Map<string, number>,
    byId: Map<
      string,
      {
        name: string;
        logo_url: string | null;
        address?: CatalogPlace | null;
      }
    >,
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null,
    take: number
  ): TopInventoryLocationRow[] {
    const scored = this.scoreTopLocationsByDistance(counts, byId, origin, region);
    if (origin) {
      scored.sort((a, b) => {
        const da = a.distance_meters ?? Infinity;
        const db = b.distance_meters ?? Infinity;
        if (da !== db) return da - db;
        return b.item_count - a.item_count;
      });
    } else {
      scored.sort((a, b) => b.item_count - a.item_count);
    }
    return scored.slice(0, take).map(({ id, item_count, distance_meters }) => {
      const loc = byId.get(id);
      return {
        id,
        name: loc?.name ?? '',
        logo_url: loc?.logo_url ?? null,
        item_count,
        distance_meters:
          origin && distance_meters != null ? distance_meters : null,
      };
    });
  }

  /**
   * Nearest catalog locations when origin is known; otherwise top by item count.
   */
  async getTopInventoryLocations(
    limit = 5,
    query: Pick<
      GetInventoryItemsQuery,
      | 'country_code'
      | 'state'
      | 'is_active'
      | 'include_unavailable'
      | 'origin_lat'
      | 'origin_lng'
    > = {}
  ): Promise<TopInventoryLocationRow[]> {
    const take = Math.min(Math.max(limit, 1), 20);
    const { country_code, state } = await this.resolveInventoryListGeo(query);
    const built = await this.buildInventoryCatalogWhere({
      is_active: query.is_active !== undefined ? query.is_active : true,
      include_unavailable: query.include_unavailable ?? false,
      country_code,
      state,
    });
    if ('unsupported' in built) return [];
    const counts = await this.countInventoryRowsByLocation(built.where);
    if (counts.size === 0) return [];
    const origin = await this.resolveTopLocationsOrigin(query);
    const shopperRegion = origin
      ? await this.resolveShopperRegion(query)
      : null;
    const byId = await this.fetchTopStripLocationsByIds([...counts.keys()]);
    return this.rankTopLocationsByOrigin(
      counts,
      byId,
      origin,
      shopperRegion,
      take
    );
  }

  /**
   * Owner preview when: the caller is the verified business owner, OR a superuser.
   * Only active when explicitly requested and a valid Bearer token is present.
   */
  private async resolveOwnerPreview(
    businessId: string | undefined,
    ownerPreviewRequested: boolean
  ): Promise<boolean> {
    if (!ownerPreviewRequested || !businessId?.trim()) return false;
    try {
      const user = await this.hasuraUserService.getUser();
      if (user?.business?.id === businessId.trim()) return true;
      const access = await this.rbacService.getEffectiveAccess(user.id);
      return access.isSuperuser;
    } catch {
      return false;
    }
  }

  /**
   * Distinct catalog `item_id` counts per business location (matches store product grid).
   * Pages through matching inventory rows so counts are not truncated by a single scan limit.
   */
  private async countDistinctCatalogItemsByLocation(
    where: Record<string, unknown>
  ): Promise<Map<string, number>> {
    const itemIdsByLoc = new Map<string, Set<string>>();
    const chunk = 1000;
    let offset = 0;
    for (;;) {
      const scanQuery = `
        query ScanLocItemIds(
          $where: business_inventory_bool_exp!
          $lim: Int!
          $off: Int!
        ) {
          business_inventory(where: $where, limit: $lim, offset: $off) {
            item_id
            business_location_id
          }
        }
      `;
      const scanResult = await this.hasuraSystemService.executeQuery(
        scanQuery,
        { where, lim: chunk, off: offset }
      );
      const rows: {
        item_id?: string;
        business_location_id?: string;
      }[] = scanResult.business_inventory ?? [];
      for (const r of rows) {
        const locId = r.business_location_id;
        const itemId = r.item_id;
        if (!locId || !itemId) continue;
        let set = itemIdsByLoc.get(locId);
        if (!set) {
          set = new Set();
          itemIdsByLoc.set(locId, set);
        }
        set.add(itemId);
      }
      if (rows.length < chunk) break;
      offset += chunk;
      if (offset >= INVENTORY_CATALOG_FETCH_MAX) {
        this.logger.warn(
          `Store directory: distinct item count scan hit fetch cap (${INVENTORY_CATALOG_FETCH_MAX})`
        );
        break;
      }
    }
    const counts = new Map<string, number>();
    for (const [id, set] of itemIdsByLoc) {
      counts.set(id, set.size);
    }
    return counts;
  }

  private async fetchStoreLocationDetailsByIds(ids: string[]): Promise<
    Map<
      string,
      {
        id: string;
        business_id: string;
        name: string;
        business_name: string | null;
        city: string | null;
        is_verified: boolean;
        can_accept_orders: boolean;
        orders_paused: boolean;
        is_active: boolean;
        is_storefront_visible: boolean;
        logo_url: string | null;
        reliability_tier?: string;
        latitude?: number | null;
        longitude?: number | null;
        country?: string | null;
        state?: string | null;
      }
    >
  > {
    const validIds = ids.filter((id) => isUuid(id));
    if (validIds.length === 0) return new Map();
    const query = `
      query StoreLocationDetails($ids: [uuid!]!) {
        business_locations(where: { id: { _in: $ids } }) {
          id
          business_id
          name
          is_active
          logo_url
          accepting_orders
          paused_until
          business {
            name
            is_verified
            can_accept_orders
            is_storefront_visible
            accepting_orders
            paused_until
            reliability_tier
          }
          address {
            city
            country
            state
            latitude
            longitude
          }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(query, {
      ids: validIds,
    });
    const rows: Array<{
      id: string;
      business_id: string;
      name: string;
      is_active?: boolean;
      logo_url?: string | null;
      accepting_orders?: boolean | null;
      paused_until?: string | null;
      business?: {
        name?: string | null;
        is_verified?: boolean;
        can_accept_orders?: boolean;
        is_storefront_visible?: boolean;
        accepting_orders?: boolean;
        paused_until?: string | null;
        reliability_tier?: string;
      } | null;
      address?: {
        city?: string | null;
        country?: string | null;
        state?: string | null;
        latitude?: number | null;
        longitude?: number | null;
      } | null;
    }> = res.business_locations ?? [];
    return new Map(
      rows.map((loc) => [
        loc.id,
        {
          id: loc.id,
          business_id: loc.business_id,
          name: loc.name,
          business_name: loc.business?.name?.trim() || null,
          city: loc.address?.city?.trim() || null,
          is_active: loc.is_active === true,
          is_verified: loc.business?.is_verified === true,
          can_accept_orders: loc.business?.can_accept_orders === true,
          orders_paused:
            pauseSwitchBlocks(loc.business?.accepting_orders, loc.business?.paused_until) ||
            pauseSwitchBlocks(loc.accepting_orders, loc.paused_until),
          is_storefront_visible: loc.business?.is_storefront_visible === true,
          reliability_tier: loc.business?.reliability_tier || 'ok',
          logo_url: loc.logo_url ?? null,
          latitude: loc.address?.latitude ?? null,
          longitude: loc.address?.longitude ?? null,
          country: loc.address?.country ?? null,
          state: loc.address?.state ?? null,
        },
      ])
    );
  }

  /** Primary (or first active) location for a business — owner preview / legacy URLs. */
  private async resolvePrimaryLocationIdForBusiness(
    businessId: string,
    ownerPreview = false
  ): Promise<string | null> {
    if (!isUuid(businessId)) return null;
    const where = ownerPreview
      ? `{ business_id: { _eq: $businessId } }`
      : `{ business_id: { _eq: $businessId }, is_active: { _eq: true } }`;
    const query = `
      query PrimaryStoreLocation($businessId: uuid!) {
        business_locations(
          where: ${where}
          order_by: [{ is_primary: desc }, { created_at: asc }]
          limit: 1
        ) {
          id
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    const rows: Array<{ id: string }> = res.business_locations ?? [];
    return rows[0]?.id ?? null;
  }

  private rankTopStoresByOrigin(
    counts: Map<string, number>,
    byId: Map<
      string,
      {
        business_id: string;
        name: string;
        city: string | null;
        logo_url: string | null;
        is_verified: boolean;
        can_accept_orders: boolean;
        is_storefront_visible: boolean;
        reliability_tier?: string;
        latitude?: number | null;
        longitude?: number | null;
        country?: string | null;
        state?: string | null;
      }
    >,
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null,
    take: number
  ): TopInventoryStoreRow[] {
    const demoted = new Set(['demote', 'restrict', 'suspend']);
    const scored = [...counts.keys()]
      .filter((id) => !demoted.has(byId.get(id)?.reliability_tier || 'ok'))
      .map((id) => {
      const loc = byId.get(id);
      return {
        id,
        item_count: counts.get(id) ?? 0,
        distance_meters: this.metersWithinRegion(origin, region, loc),
      };
    });
    if (origin) {
      scored.sort((a, b) => {
        const da = a.distance_meters ?? Infinity;
        const db = b.distance_meters ?? Infinity;
        if (da !== db) return da - db;
        return b.item_count - a.item_count;
      });
    } else {
      scored.sort((a, b) => b.item_count - a.item_count);
    }
    return scored.slice(0, take).map(({ id, item_count, distance_meters }) => {
      const loc = byId.get(id);
      return {
        business_location_id: id,
        business_id: loc?.business_id ?? '',
        name: loc?.name ?? '',
        city: loc?.city ?? null,
        logo_url: loc?.logo_url ?? null,
        item_count,
        is_verified: loc?.is_verified === true,
        can_accept_orders: loc?.can_accept_orders === true,
        is_storefront_visible: loc?.is_storefront_visible === true,
        distance_meters:
          origin && distance_meters != null ? distance_meters : null,
      };
    });
  }

  /**
   * Restaurants (GET /restaurants and /restaurants/:locationId/menu). Additive: no existing
   * endpoint calls this. Returns the public Food-lane inventory filter, built by the same
   * buildInventoryCatalogWhere as GET /inventory-items/stores?food_only=true (directory: caller
   * market/address geo) or, with business_location_id, as the food store page (no caller geo),
   * plus the viewer's distance context. Null when the market is unsupported.
   */
  async resolveFoodLaneScope(query: {
    country_code?: string;
    state?: string;
    origin_lat?: number;
    origin_lng?: number;
    business_location_id?: string;
  }): Promise<{
    where: Record<string, unknown>;
    origin: { lat: number; lng: number } | null;
    region: CatalogShopperRegion | null;
  } | null> {
    const locationId = query.business_location_id?.trim() || undefined;
    const geo = locationId
      ? null
      : await this.resolveInventoryListGeo({
          country_code: query.country_code,
          state: query.state,
        });
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      food_only: true,
      ...(locationId
        ? { business_location_id: locationId }
        : { country_code: geo?.country_code, state: geo?.state }),
    });
    if ('unsupported' in built) return null;
    const origin = await this.resolveTopLocationsOrigin(query);
    const region = origin ? await this.resolveShopperRegion(query) : null;
    return { where: built.where, origin, region };
  }

  /**
   * Restaurant menus (GET /restaurants/:locationId/menu): the public Shop-lane filter of one
   * location's store page (no caller geo), used to pull its drinks and alcohol, which keep their
   * shop category. Additive: built by the same buildInventoryCatalogWhere as the store page.
   * Null when the market is unsupported.
   */
  async resolveLocationShopLaneWhere(
    businessLocationId: string
  ): Promise<Record<string, unknown> | null> {
    const locationId = businessLocationId?.trim();
    if (!locationId) return null;
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      food_only: false,
      business_location_id: locationId,
    });
    if ('unsupported' in built) return null;
    return built.where;
  }

  /** Same distance rule as the store directory (only within the shopper's city). */
  distanceWithinShopperRegion(
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null,
    place?: CatalogPlace | null
  ): number | null {
    return this.metersWithinRegion(origin, region, place);
  }

  /** Active deals keyed by business_inventory id (same query the catalog uses). */
  async activeDealsForInventoryIds(inventoryItemIds: string[]): Promise<
    Record<
      string,
      { discount_type: 'percentage' | 'fixed'; discount_value: number; end_at: string }
    >
  > {
    return this.getActiveDealsByInventoryIds(inventoryItemIds);
  }

  /**
   * Public store directory: business locations with visible storefronts and listable inventory.
   */
  async getTopInventoryStores(
    limit = 20,
    query: Pick<
      GetInventoryItemsQuery,
      | 'country_code'
      | 'state'
      | 'is_active'
      | 'include_unavailable'
      | 'origin_lat'
      | 'origin_lng'
      | 'business_id'
    > & { search?: string; partners_only?: boolean; food_only?: boolean } = {}
  ): Promise<TopInventoryStoreRow[]> {
    const take = Math.min(Math.max(limit, 1), 50);
    const { country_code, state } = await this.resolveInventoryListGeo(query);
    const built = await this.buildInventoryCatalogWhere({
      is_active: query.is_active !== undefined ? query.is_active : true,
      include_unavailable: query.include_unavailable ?? false,
      country_code,
      state,
      business_id: query.business_id,
      food_only: query.food_only,
    });
    if ('unsupported' in built) return [];
    const counts = await this.countDistinctCatalogItemsByLocation(built.where);
    if (counts.size === 0) return [];
    const origin = await this.resolveTopLocationsOrigin(query);
    const shopperRegion = origin
      ? await this.resolveShopperRegion(query)
      : null;
    const byId = await this.fetchStoreLocationDetailsByIds([...counts.keys()]);
    for (const id of [...counts.keys()]) {
      if (!byId.has(id)) counts.delete(id);
    }
    if (counts.size === 0) return [];
    await this.applyStoreDirectoryFilters(counts, byId, query);
    if (counts.size === 0) return [];
    const ranked = this.rankTopStoresByOrigin(
      counts,
      byId,
      origin,
      shopperRegion,
      take
    );
    const partnerIds = await this.activePartnerBusinessIds();
    return ranked.map((row) => ({
      ...row,
      is_partner: partnerIds.has(row.business_id),
    }));
  }

  /**
   * Exports seller directory (GET /inventory-items/stores?export_only=true).
   * Business locations with at least one live export item in the Into / From context,
   * counting export items only. Separate from the generic directory so that path is unchanged.
   */
  async getExportStores(query: {
    limit: number;
    offset?: number;
    search?: string;
    /** Into: viewer market (required when origin_country is absent). */
    country_code?: string;
    /** From: home-location country of the seller (ISO-2). */
    origin_country?: string;
    /** Restrict to one location (seller page header). */
    business_location_id?: string;
  }): Promise<ExportStoresPage> {
    const origin = normalizeExportOriginCountry(query.origin_country);
    const market = normalizeExportOriginCountry(query.country_code);
    const country = origin ?? market ?? null;
    const empty: ExportStoresPage = { stores: [], total: 0, country };
    const locationId = query.business_location_id?.trim();
    if (locationId && !isUuid(locationId)) return empty;
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      export_only: true,
      ...(origin ? { origin_country: origin } : { country_code: market }),
      ...(locationId && { business_location_id: locationId }),
    });
    if ('unsupported' in built) return empty;
    const aggregates = aggregateExportStoreRows(
      await this.scanExportStoreRows(built.where)
    );
    if (aggregates.size === 0) return empty;
    const byId = await this.fetchStoreLocationDetailsByIds([...aggregates.keys()]);
    const counts = new Map<string, number>();
    const demoted = new Set(['demote', 'restrict', 'suspend']);
    for (const [id, agg] of aggregates) {
      const loc = byId.get(id);
      if (!loc || demoted.has(loc.reliability_tier || 'ok')) {
        byId.delete(id);
        continue;
      }
      counts.set(id, agg.item_count);
    }
    await this.applyStoreDirectoryFilters(counts, byId, { search: query.search });
    const ranked: ExportStoreRow[] = [...counts.keys()]
      .map((id) => {
        const loc = byId.get(id);
        const agg = aggregates.get(id);
        return {
          business_location_id: id,
          business_id: loc?.business_id ?? '',
          name: loc?.name ?? '',
          city: loc?.city ?? null,
          country: normalizeExportOriginCountry(loc?.country) ?? null,
          logo_url: loc?.logo_url ?? null,
          item_count: agg?.item_count ?? 0,
          latest_export_at: agg?.latest_export_at ?? null,
          is_verified: loc?.is_verified === true,
          can_accept_orders: loc?.can_accept_orders === true,
          is_storefront_visible: loc?.is_storefront_visible === true,
          distance_meters: null,
        };
      })
      .sort(compareExportStores);
    const offset = Math.max(query.offset ?? 0, 0);
    const page = ranked.slice(offset, offset + query.limit);
    if (page.length === 0) return { stores: [], total: ranked.length, country };
    const partnerIds = await this.activePartnerBusinessIds();
    return {
      stores: page.map((row) => ({
        ...row,
        is_partner: partnerIds.has(row.business_id),
      })),
      total: ranked.length,
      country,
    };
  }

  /** Pages export inventory rows (item, location, listing date) for the seller directory. */
  private async scanExportStoreRows(where: Record<string, unknown>): Promise<
    Array<{ item_id?: string; business_location_id?: string; created_at?: string }>
  > {
    const out: Array<{
      item_id?: string;
      business_location_id?: string;
      created_at?: string;
    }> = [];
    const chunk = 1000;
    for (let offset = 0; offset < INVENTORY_CATALOG_FETCH_MAX; offset += chunk) {
      const res = await this.hasuraSystemService.executeQuery(
        EXPORT_STORE_ROWS_GQL,
        { where, lim: chunk, off: offset }
      );
      const rows = res?.business_inventory ?? [];
      out.push(...rows);
      if (rows.length < chunk) break;
    }
    return out;
  }

  private async applyStoreDirectoryFilters(
    counts: Map<string, number>,
    byId: Map<
      string,
      { business_id: string; name: string; business_name?: string | null }
    >,
    query: { search?: string; partners_only?: boolean }
  ): Promise<void> {
    const q = query.search?.trim().toLowerCase();
    if (q) {
      for (const [id, loc] of byId) {
        if (!this.storeDirectoryNameMatches(loc, q)) {
          counts.delete(id);
          byId.delete(id);
        }
      }
    }
    if (!query.partners_only || counts.size === 0) return;
    const partnerIds = await this.activePartnerBusinessIds();
    for (const [id, loc] of byId) {
      if (!partnerIds.has(loc.business_id)) {
        counts.delete(id);
        byId.delete(id);
      }
    }
  }

  private storeDirectoryNameMatches(
    loc: { name: string; business_name?: string | null },
    q: string
  ): boolean {
    if (loc.name.toLowerCase().includes(q)) return true;
    return (loc.business_name ?? '').toLowerCase().includes(q);
  }

  private async activePartnerBusinessIds(): Promise<Set<string>> {
    const result = await this.hasuraSystemService.executeQuery(
      `
      query ActivePartnerBusinessIds {
        partner_businesses(where: { is_active: { _eq: true } }) {
          business_id
        }
      }
    `
    );
    const rows: Array<{ business_id: string }> =
      result.partner_businesses ?? [];
    return new Set(rows.map((row) => row.business_id));
  }

  /**
   * Store header for public browse or explicit owner preview.
   * Resolves `id` as a business_location_id first; falls back to primary location for a business id.
   */
  async getInventoryStoreById(
    idParam: string,
    query: Pick<
      GetInventoryItemsQuery,
      | 'country_code'
      | 'state'
      | 'is_active'
      | 'include_unavailable'
      | 'origin_lat'
      | 'origin_lng'
      | 'owner_preview'
      | 'food_only'
    > = {}
  ): Promise<TopInventoryStoreRow | null> {
    const id = idParam.trim();
    if (!isUuid(id)) return null;

    const ownerPreviewRequested = query.owner_preview === true;

    // Resolve id as a location id first; fall back to primary location for a business id.
    // When owner_preview is requested, bypass the is_active filter so owners can view
    // their store even when the location or storefront is not yet active/visible.
    let locationId = id;
    let byId = await this.fetchStoreLocationDetailsByIds([locationId]);
    let loc = byId.get(locationId);
    if (!loc) {
      // id was not a location id — try treating it as a business id.
      // Always bypass is_active here when owner_preview is requested; ownership
      // is validated below via resolveOwnerPreview(loc.business_id).
      const primaryId = await this.resolvePrimaryLocationIdForBusiness(
        id,
        ownerPreviewRequested
      );
      if (!primaryId) return null;
      locationId = primaryId;
      byId = await this.fetchStoreLocationDetailsByIds([locationId]);
      loc = byId.get(locationId);
    }
    if (!loc) return null;

    // Confirm ownership using the definitively resolved business_id.
    const ownerPreview = await this.resolveOwnerPreview(
      loc.business_id,
      ownerPreviewRequested
    );
    if (!ownerPreview && (!loc.is_active || !loc.is_storefront_visible)) {
      return null;
    }

    // Do NOT apply the caller's geo (country_code/state) when counting items for a
    // specific store — this endpoint resolves a store by ID, so inventory counts must
    // not be filtered by the requesting user's country (a Canadian user would otherwise
    // see zero items for a Cameroonian store, causing a false 404).
    // Only owners get unavailable stock; public viewers see available stock only.
    const includeUnavailable = ownerPreview;
    const built = await this.buildInventoryCatalogWhere({
      is_active: query.is_active !== undefined ? query.is_active : true,
      include_unavailable: includeUnavailable,
      business_location_id: locationId,
      ownerPreview,
      // Food menu store pages must count cooked-food inventory, not the shop lane.
      food_only: query.food_only === true,
    });
    let item_count = 0;
    if (!('unsupported' in built)) {
      item_count = await this.countDistinctCatalogItemIds(built.where);
    }
    if (!ownerPreview && item_count === 0) return null;

    const origin = await this.resolveTopLocationsOrigin(query);
    const shopperRegion = origin
      ? await this.resolveShopperRegion(query)
      : null;
    const distance_meters = this.metersWithinRegion(origin, shopperRegion, loc);
    return {
      business_location_id: locationId,
      business_id: loc.business_id,
      name: loc.name,
      city: loc.city,
      logo_url: loc.logo_url,
      item_count,
      is_verified: loc.is_verified,
      can_accept_orders: loc.can_accept_orders,
      orders_paused: loc.orders_paused === true,
      is_storefront_visible: loc.is_storefront_visible,
      is_partner: (await this.activePartnerBusinessIds()).has(loc.business_id),
      distance_meters: origin ? distance_meters : null,
      ...(await this.storeHeaderDetails({
        locationId,
        businessId: loc.business_id,
        country: loc.country ?? null,
        where: 'unsupported' in built ? null : built.where,
      })),
    };
  }

  /**
   * Additive store-page header details: contact, address, hours, open-now (store
   * time zone), fulfilment summary (checkout rules) and the caller's follow state.
   * One Hasura round trip for location + item existence checks + follow + flags;
   * best-effort: a failure returns no details, never a 404.
   */
  private async storeHeaderDetails(params: {
    locationId: string;
    businessId: string;
    country: string | null;
    where: Record<string, unknown> | null;
  }): Promise<Partial<TopInventoryStoreRow>> {
    let userId: string | null = null;
    try {
      const id = this.hasuraUserService?.getUserId?.();
      userId = id && id !== 'anonymous' ? id : null;
    } catch {
      userId = null;
    }
    const country = params.country?.trim().toUpperCase() || null;
    const visible = params.where ?? { id: { _is_null: true } };
    const cooked = {
      _or: [
        { item: { is_cooked_food: { _eq: true } } },
        {
          item: {
            item_sub_category: {
              item_category: { name: { _eq: FOOD_CATEGORY_NAME } },
            },
          },
        },
      ],
    };
    const pickup = { item: { pay_at_pickup_enabled: { _eq: true } } };
    const query = `
      query StoreHeaderDetails(
        $locationId: uuid!
        $businessId: uuid!
        $userId: uuid!
        $withUser: Boolean!
        $flagKeys: [String!]!
        $country: String!
        $wAny: business_inventory_bool_exp!
        $wPod: business_inventory_bool_exp!
        $wCooked: business_inventory_bool_exp!
        $wPickup: business_inventory_bool_exp!
        $wCookedPickup: business_inventory_bool_exp!
      ) {
        business_locations_by_pk(id: $locationId) {
          phone
          email
          operating_hours
          hours_confirmed
          pay_at_confirm
          is_restaurant
          accepting_orders
          paused_until
          business { accepting_orders paused_until website_url }
          address {
            address_line_1
            city
            state
            country
            latitude
            longitude
          }
        }
        any_item: business_inventory(where: $wAny, limit: 1) { id }
        pod_item: business_inventory(where: $wPod, limit: 1) { id }
        cooked_item: business_inventory(where: $wCooked, limit: 1) { id }
        pickup_item: business_inventory(where: $wPickup, limit: 1) { id }
        cooked_pickup_item: business_inventory(where: $wCookedPickup, limit: 1) { id }
        business_follows(
          where: { user_id: { _eq: $userId }, business_id: { _eq: $businessId } }
          limit: 1
        ) @include(if: $withUser) {
          id
        }
        application_configurations(
          where: {
            config_key: { _in: $flagKeys }
            _or: [{ country_code: { _eq: $country } }, { country_code: { _is_null: true } }]
          }
        ) {
          config_key
          country_code
          boolean_value
        }
      }
    `;
    try {
      const res = await this.hasuraSystemService.executeQuery(query, {
        locationId: params.locationId,
        businessId: params.businessId,
        userId: userId ?? '00000000-0000-0000-0000-000000000000',
        withUser: Boolean(userId),
        flagKeys: [MOMO_PAY_NOW_DELIVERY_FLAG_KEY, PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY],
        country: country ?? '',
        wAny: visible,
        wPod: { _and: [visible, { item: { pay_on_delivery_enabled: { _eq: true } } }] },
        wCooked: { _and: [visible, cooked] },
        wPickup: { _and: [visible, pickup] },
        wCookedPickup: { _and: [visible, pickup, cooked] },
      });
      const loc = res?.business_locations_by_pk;
      if (!loc) return { following: false };
      const flags = (res.application_configurations ?? []) as Array<{
        config_key: string;
        country_code: string | null;
        boolean_value: boolean | null;
      }>;
      const flag = (key: string): boolean => {
        const rows = flags.filter((f) => f.config_key === key);
        const scoped = rows.find((f) => !!f.country_code && f.country_code === country);
        const global = rows.find((f) => !f.country_code);
        return (scoped ?? global)?.boolean_value === true;
      };
      const fallbackZone = marketTimeZone(country) ?? DEFAULT_USER_TIMEZONE;
      const [rail, timezone] = await Promise.all([
        this.paymentRoutingService
          ? this.paymentRoutingService
              .resolveOrderRail({ sellerCountry: country, payerCountry: null })
              .then((r) => r.rail)
              .catch(() => 'mobile_money' as const)
          : Promise.resolve('mobile_money' as const),
        this.deliveryConfigService && country
          ? this.deliveryConfigService.getTimezone(country).catch(() => fallbackZone)
          : Promise.resolve(fallbackZone),
      ]);
      const has = (key: string) => (res?.[key]?.length ?? 0) > 0;
      const fulfillment = storeFulfillmentSummary({
        rail,
        momoPayNowDeliveryEnabled: flag(MOMO_PAY_NOW_DELIVERY_FLAG_KEY),
        locationPayAfter:
          rail === 'mobile_money' &&
          loc.pay_at_confirm === true &&
          flag(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY),
        hasItems: has('any_item'),
        anyPayOnDeliveryItem: has('pod_item'),
        anyCookedFoodItem: has('cooked_item'),
        anyPickupItem: has('pickup_item'),
        anyCookedFoodPickupItem: has('cooked_pickup_item'),
        locationIsRestaurant: loc.is_restaurant === true,
      });
      const opening = storeOpeningStatus(loc.operating_hours, timezone);
      const hoursBlocked = restaurantHoursBlockOrders(loc);
      const num = (v: unknown): number | null =>
        v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
          ? null
          : Number(v);
      const addr = loc.address;
      return {
        address: addr
          ? {
              line: addr.address_line_1?.trim() || null,
              city: addr.city?.trim() || null,
              state: addr.state?.trim() || null,
              country: addr.country?.trim() || null,
              latitude: num(addr.latitude),
              longitude: num(addr.longitude),
            }
          : null,
        phone: loc.phone?.trim() || null,
        email: loc.email?.trim() || null,
        website_url: loc.business?.website_url?.trim() || null,
        operating_hours: loc.operating_hours ?? null,
        orders_paused:
          pauseSwitchBlocks(loc.business?.accepting_orders, loc.business?.paused_until) ||
          pauseSwitchBlocks(loc.accepting_orders, loc.paused_until),
        is_open_now: hoursBlocked ? false : opening.is_open_now,
        next_change: hoursBlocked ? null : opening.next_change,
        timezone: opening.timezone,
        fulfillment,
        following: userId ? has('business_follows') : false,
      };
    } catch (error) {
      this.logger.warn(
        `Store header details failed for ${params.locationId}: ${(error as Error)?.message}`
      );
      return { following: false };
    }
  }

  /**
   * Get paginated inventory items with optional filters.
   * When a valid JWT is present, uses the logged-in user's primary address for country_code/state.
   * Otherwise uses query params (e.g. from anonymous users).
   */
  async getInventoryItems(
    query: GetInventoryItemsQuery = {}
  ): Promise<PaginatedInventoryItems> {
    const {
      page = 1,
      search,
      category,
      subcategory,
      location_name,
      business_name,
      brand,
      min_price,
      max_price,
      currency,
      is_active = true,
      sort = 'relevance',
      include_unavailable = false,
      business_location_id,
      business_id,
      collection,
      food_only = false,
      owner_preview: ownerPreviewRequested = false,
      export_only = false,
      origin_country,
    } = query;
    const limit = this.clampInventoryListLimit(query.limit);
    const prepared = await this.prepareInventoryListQuery(query, {
      search,
      category,
      subcategory,
      location_name,
      business_name,
      brand,
      min_price,
      max_price,
      currency,
      is_active,
      sort,
      include_unavailable,
      business_location_id,
      business_id,
      collection,
      food_only,
      ownerPreviewRequested,
      export_only,
      origin_country,
    });
    if ('empty' in prepared) {
      return { items: [], total: 0, page, limit, totalPages: 0 };
    }
    const {
      where,
      storeWhere,
      includeStoreMatches,
      clientId,
      country_code,
      state: resolvedState,
      semanticScores,
    } = prepared;
    try {
      return await this.assembleInventoryListPage({
        where,
        storeWhere,
        includeStoreMatches,
        search: search?.trim(),
        page,
        limit,
        sort,
        food_only,
        clientId,
        country_code,
        state: resolvedState,
        query,
        semanticScores,
        discovery: query.discovery,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      this.logger.error('Failed to fetch inventory items:', error);
      throw new HttpException(
        'Failed to fetch inventory items',
        HttpStatus.INTERNAL_SERVER_ERROR,
        { cause: error instanceof Error ? error : undefined }
      );
    }
  }

  /**
   * GET /inventory-items for the public catalog (controller only). Same result as
   * getInventoryItems, but the expensive part (fetching every matching listing in the
   * market, payments/views/deals/ratings enrichment) is cached once per market + filters
   * and shared by anonymous and signed-in viewers, with or without origin_lat/lng, and by
   * every page. Each request then applies its own bits on the cached candidates: distance
   * from the origin, the signed-in client's past-order boosts, ranking, the page slice,
   * liked state and search matched stores.
   *
   * Not shared (falls back to getInventoryItems): owner preview, business_id scope, exports.
   */
  async getInventoryItemsSharedCatalog(
    query: GetInventoryItemsQuery = {}
  ): Promise<PaginatedInventoryItems> {
    const cache = this.catalogCacheService;
    if (
      !cache ||
      query.export_only === true ||
      query.business_id?.trim() ||
      query.owner_preview === true
    ) {
      return this.getInventoryItems(query);
    }
    const {
      page = 1,
      search,
      category,
      subcategory,
      location_name,
      business_name,
      brand,
      min_price,
      max_price,
      currency,
      is_active = true,
      sort = 'relevance',
      include_unavailable = false,
      business_location_id,
      business_id,
      collection,
      food_only = false,
      owner_preview: ownerPreviewRequested = false,
      export_only = false,
      origin_country,
    } = query;
    const limit = this.clampInventoryListLimit(query.limit);
    // Resolve the viewer first: a signed-in viewer without country_code browses the
    // country of their primary address, so the key must use the resolved market.
    const geo = await this.resolveInventoryListGeo(query);
    // Markets served from the catalog_listings index (#1527) keep the original entry point,
    // which picks the indexed page or falls back to the legacy path itself.
    if (
      this.catalogIndex?.sortFor({
        query,
        country: geo.country_code,
        state: geo.state,
        page,
        limit,
        discovery: query.discovery,
      })
    ) {
      return this.getInventoryItems(query);
    }
    const generation = await cache.getGeneration('global');
    const key = buildInventoryCatalogCandidatesCacheKey({
      generation,
      sort,
      search: search?.trim() || undefined,
      category,
      subcategory,
      locationName: location_name,
      businessName: business_name,
      brand,
      minPrice: min_price,
      maxPrice: max_price,
      currency,
      isActive: is_active,
      countryCode: geo.country_code,
      state: geo.state,
      includeUnavailable: include_unavailable,
      businessLocationId: business_location_id,
      collection,
      foodOnly: food_only,
      exportOnly: false,
      originCountry: origin_country,
      similarItemIds: query.similar_item_ids,
    });
    const ttlSeconds = inventoryItemsCacheTtlSeconds(search, sort);
    try {
      const snapshot = await this.loadCatalogCandidateSnapshot(
        key,
        ttlSeconds,
        async () => {
          const prepared = await this.prepareInventoryListQuery(
            query,
            {
              search,
              category,
              subcategory,
              location_name,
              business_name,
              brand,
              min_price,
              max_price,
              currency,
              is_active,
              sort,
              include_unavailable,
              business_location_id,
              business_id,
              collection,
              food_only,
              ownerPreviewRequested,
              export_only,
              origin_country,
            },
            geo
          );
          if ('empty' in prepared) {
            return {
              empty: true,
              rows: [],
              total: 0,
              productItemIds: [],
              storeMatches: false,
            };
          }
          return this.buildCatalogCandidateSnapshot(prepared);
        }
      );
      if (snapshot.empty) {
        return { items: [], total: 0, page, limit, totalPages: 0 };
      }
      return await this.assembleInventoryListPageFromCandidates({
        snapshot,
        search: search?.trim(),
        page,
        limit,
        sort,
        food_only,
        clientId: geo.clientId,
        country_code: geo.country_code,
        state: geo.state,
        query,
        discovery: query.discovery,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      this.logger.error('Failed to fetch inventory items:', error);
      throw new HttpException(
        'Failed to fetch inventory items',
        HttpStatus.INTERNAL_SERVER_ERROR,
        { cause: error instanceof Error ? error : undefined }
      );
    }
  }

  private async loadCatalogCandidateSnapshot(
    key: string,
    ttlSeconds: number,
    compute: () => Promise<CatalogCandidateSnapshot>
  ): Promise<CatalogCandidateSnapshot> {
    const now = Date.now();
    const local = this.catalogCandidatesMemory.get(key);
    if (local && local.staleUntil > now) {
      if (this.catalogCandidateNeedsRefresh(local, ttlSeconds, now)) this.refreshCatalogCandidateSnapshot(key, ttlSeconds, compute);
      return local.snapshot;
    }
    const cache = this.catalogCacheService!;
    const raw = await cache.get(key);
    const stored = raw ? this.parseCatalogCandidateEnvelope(raw) : null;
    if (stored && stored.staleUntil > now) {
      this.rememberCatalogCandidateSnapshot(key, stored);
      // Stale-while-revalidate: hand back the stale snapshot and rebuild once in the background.
      if (this.catalogCandidateNeedsRefresh(stored, ttlSeconds, now)) this.refreshCatalogCandidateSnapshot(key, ttlSeconds, compute);
      return stored.snapshot;
    }
    // Truly empty (or past the stale window): this request waits for the build. Concurrent
    // misses share one build through the existing getOrCompute pending map.
    // getOrCompute returns any stored value, including one past staleUntil, so drop it first.
    if (stored) await cache.del(key);
    const envelope = await this.buildCatalogCandidateEnvelopeOnce(key, ttlSeconds, compute);
    this.rememberCatalogCandidateSnapshot(key, envelope);
    return envelope.snapshot;
  }

  /**
   * Cold build, single-flight per key in this process. The snapshot is returned as soon as it
   * is built; the large Redis write continues in the background so the shopper does not wait
   * for it. Other processes may rebuild until that write lands.
   */
  private buildCatalogCandidateEnvelopeOnce(
    key: string,
    ttlSeconds: number,
    compute: () => Promise<CatalogCandidateSnapshot>
  ): Promise<CatalogCandidateEnvelope> {
    const pending = this.catalogCandidateBuilds.get(key);
    if (pending) return pending;
    const build = (async () => {
      const envelope = this.wrapCatalogCandidateSnapshot(await compute(), ttlSeconds);
      void this.catalogCacheService!
        .set(key, JSON.stringify(envelope), {
          ttlSeconds: this.catalogCandidateRedisTtlSeconds(ttlSeconds),
        })
        .catch((error: any) => {
          this.logger.warn(
            `Catalog candidate cache write failed for ${key}: ${error?.message ?? error}`
          );
        });
      return envelope;
    })().finally(() => {
      this.catalogCandidateBuilds.delete(key);
    });
    this.catalogCandidateBuilds.set(key, build);
    return build;
  }

  private wrapCatalogCandidateSnapshot(
    snapshot: CatalogCandidateSnapshot,
    ttlSeconds: number
  ): CatalogCandidateEnvelope {
    const now = Date.now();
    return {
      envelope: 'candidates-v2',
      freshUntil: now + ttlSeconds * 1000,
      staleUntil:
        now + (ttlSeconds + InventoryItemsService.CATALOG_CANDIDATES_STALE_GRACE_SECONDS) * 1000,
      snapshot,
    };
  }

  private catalogCandidateRedisTtlSeconds(ttlSeconds: number): number {
    return ttlSeconds + InventoryItemsService.CATALOG_CANDIDATES_STALE_GRACE_SECONDS;
  }

  private isCatalogCandidateEnvelope(value: unknown): value is CatalogCandidateEnvelope {
    return (
      !!value &&
      typeof value === 'object' &&
      (value as CatalogCandidateEnvelope).envelope === 'candidates-v2' &&
      !!(value as CatalogCandidateEnvelope).snapshot
    );
  }

  private parseCatalogCandidateEnvelope(raw: string): CatalogCandidateEnvelope | null {
    try {
      const parsed = JSON.parse(raw);
      return this.isCatalogCandidateEnvelope(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private rememberCatalogCandidateSnapshot(key: string, envelope: CatalogCandidateEnvelope): void {
    const now = Date.now();
    for (const [cachedKey, cached] of this.catalogCandidatesMemory) {
      if (cached.staleUntil <= now) this.catalogCandidatesMemory.delete(cachedKey);
    }
    this.catalogCandidatesMemory.delete(key);
    if (
      this.catalogCandidatesMemory.size >=
      InventoryItemsService.CATALOG_CANDIDATES_MEMORY_MAX_ENTRIES
    ) {
      const oldest = this.catalogCandidatesMemory.keys().next().value;
      if (oldest !== undefined) this.catalogCandidatesMemory.delete(oldest);
    }
    this.catalogCandidatesMemory.set(key, envelope);
  }

  /** Refresh in the background shortly before freshness ends, and whenever the snapshot is stale. */
  private catalogCandidateNeedsRefresh(
    envelope: CatalogCandidateEnvelope,
    ttlSeconds: number,
    now: number
  ): boolean {
    const leadMs = Math.min(15_000, Math.max(5_000, ttlSeconds * 250));
    return envelope.freshUntil - now <= leadMs;
  }

  /** One background rebuild per key per process; other instances coalesce through getOrCompute only on a miss. */
  private refreshCatalogCandidateSnapshot(
    key: string,
    ttlSeconds: number,
    compute: () => Promise<CatalogCandidateSnapshot>
  ): void {
    if (this.catalogCandidateRefreshes.has(key)) return;
    const refresh = (async () => {
      try {
        const envelope = this.wrapCatalogCandidateSnapshot(await compute(), ttlSeconds);
        await this.catalogCacheService!.set(key, JSON.stringify(envelope), {
          ttlSeconds: this.catalogCandidateRedisTtlSeconds(ttlSeconds),
        });
        this.rememberCatalogCandidateSnapshot(key, envelope);
      } catch (error: any) {
        this.logger.warn(
          `Catalog candidate refresh failed for ${key}: ${error?.message ?? error}`
        );
      } finally {
        this.catalogCandidateRefreshes.delete(key);
      }
    })();
    this.catalogCandidateRefreshes.set(key, refresh);
  }

  private async prepareInventoryListQuery(
    query: GetInventoryItemsQuery,
    p: {
      search?: string;
      category?: string;
      subcategory?: string;
      location_name?: string;
      business_name?: string;
      brand?: string;
      min_price?: number;
      max_price?: number;
      currency?: string;
      is_active: boolean;
      sort: InventorySortMode;
      include_unavailable: boolean;
      business_location_id?: string;
      business_id?: string;
      collection?: string;
      food_only: boolean;
      ownerPreviewRequested: boolean;
      export_only: boolean;
      origin_country?: string;
    },
    resolvedGeo?: {
      country_code?: string;
      state?: string;
      clientId: string | null;
    }
  ): Promise<
    | { empty: true }
    | {
        where: Record<string, unknown>;
        storeWhere: Record<string, unknown> | null;
        includeStoreMatches: boolean;
        clientId: string | null;
        country_code?: string;
        state?: string;
        semanticScores?: Map<string, number>;
      }
  > {
    const {
      search,
      category,
      subcategory,
      location_name,
      business_name,
      brand,
      min_price,
      max_price,
      currency,
      is_active,
      sort,
      include_unavailable,
      business_location_id,
      business_id,
      collection,
      food_only,
      ownerPreviewRequested,
      export_only,
      origin_country,
    } = p;
    const { country_code, state, clientId } =
      resolvedGeo ?? (await this.resolveInventoryListGeo(query));

    const ownerPreview = await this.resolveOwnerPreview(
      business_id,
      ownerPreviewRequested === true
    );
    const effectiveIncludeUnavailable = ownerPreview
      ? true
      : include_unavailable;

    let semanticScores: Map<string, number> | undefined;
    let catalogSearch: {
      searchItemIds?: string[];
      searchSkuQuery?: string;
      searchTextQuery?: string;
    } = {};
    if (query.similar_item_ids) {
      catalogSearch = { searchItemIds: query.similar_item_ids };
    } else if (search?.trim()) {
      const semantic = await this.resolveSemanticSearch(search);
      if ('empty' in semantic) {
        return { empty: true };
      }
      const q = this.itemEmbeddingService.normalizeSearchQuery(search);
      catalogSearch = this.catalogSearchFromSemantic(q, semantic);
      if ('scores' in semantic) {
        semanticScores = semantic.scores;
      }
    }

    const hasSearch = Boolean(search?.trim());
    const whereBase = {
      is_active,
      include_unavailable: effectiveIncludeUnavailable,
      category,
      subcategory,
      location_name,
      business_name,
      brand,
      min_price,
      max_price,
      currency,
      business_location_id,
      business_id,
      country_code,
      state,
      collection,
      food_only,
      requireCanAcceptOrders: sort === 'deals' || sort === 'top_rated',
      ownerPreview,
      export_only: export_only === true,
      origin_country,
      includeExportListings: false,
      includeExportInSearch: false,
    };
    const built = await this.buildInventoryCatalogWhere({
      ...whereBase,
      ...catalogSearch,
    });
    if ('unsupported' in built) {
      return { empty: true };
    }
    const { where } = built;
    const includeStoreMatches = this.shouldIncludeStoreNameMatches({
      hasSearch,
      business_location_id,
      business_id,
      similarItemIds: query.similar_item_ids,
    });
    const storeWhere = includeStoreMatches
      ? await this.buildStoreNameCatalogWhere(whereBase, search!.trim())
      : null;

    return {
      where,
      storeWhere,
      includeStoreMatches,
      clientId,
      country_code,
      state,
      semanticScores,
    };
  }

  private shouldIncludeStoreNameMatches(params: {
    hasSearch: boolean;
    business_location_id?: string;
    business_id?: string;
    similarItemIds?: string[];
  }): boolean {
    if (!params.hasSearch || params.similarItemIds) return false;
    if (params.business_location_id?.trim()) return false;
    if (params.business_id?.trim()) return false;
    return true;
  }

  private async buildStoreNameCatalogWhere(
    whereBase: Record<string, unknown>,
    storeNameQuery: string
  ): Promise<Record<string, unknown> | null> {
    const built = await this.buildInventoryCatalogWhere({
      ...(whereBase as any),
      storeNameQuery,
    });
    if ('unsupported' in built) return null;
    return built.where;
  }

  private mergeCatalogRowsProductFirst(
    productRows: any[],
    storeRows: any[]
  ): { rows: any[]; productItemIds: Set<string> } {
    const productItemIds = new Set<string>(
      productRows.map((row) => String(row.item_id)).filter(Boolean)
    );
    const seenInventory = new Set(productRows.map((row) => String(row.id)));
    const storeOnly = storeRows.filter((row) => {
      const itemId = String(row.item_id ?? '');
      const invId = String(row.id ?? '');
      if (productItemIds.has(itemId)) return false;
      if (seenInventory.has(invId)) return false;
      seenInventory.add(invId);
      return true;
    });
    return { rows: [...productRows, ...storeOnly], productItemIds };
  }

  private preferProductMatchesFirst(
    sorted: InventoryItem[],
    productItemIds: Set<string>
  ): InventoryItem[] {
    if (productItemIds.size === 0) return sorted;
    const productFirst = sorted.filter((item) =>
      productItemIds.has(item.item_id)
    );
    const storeOnly = sorted.filter(
      (item) => !productItemIds.has(item.item_id)
    );
    return [...productFirst, ...storeOnly];
  }

  private async assembleInventoryListPage(params: {
    where: Record<string, unknown>;
    storeWhere: Record<string, unknown> | null;
    includeStoreMatches: boolean;
    search?: string;
    page: number;
    limit: number;
    sort: InventorySortMode;
    food_only: boolean;
    clientId: string | null;
    country_code?: string;
    state?: string;
    query: GetInventoryItemsQuery;
    semanticScores?: Map<string, number>;
    discovery?: { sort: DiscoverySort };
    legacyOnly?: boolean;
  }): Promise<PaginatedInventoryItems> {
    const indexSort = params.legacyOnly
      ? null
      : this.catalogIndex?.sortFor({ ...params, country: params.country_code });
    if (indexSort && this.catalogIndex) {
      const ctx = { country: params.country_code as string, sort: indexSort };
      const served = await this.catalogIndex.attempt(ctx, () =>
        this.assembleIndexedListPage(params, indexSort)
      );
      if (served) return served;
      const started = Date.now();
      const legacy = await this.assembleInventoryListPage({ ...params, legacyOnly: true });
      this.catalogIndex.recordLegacy(ctx, Date.now() - started);
      return legacy;
    }
    if (params.query.export_only === true) {
      return this.assembleExportListPage(params);
    }
    const {
      where,
      storeWhere,
      includeStoreMatches,
      search,
      page,
      limit,
      sort,
      food_only,
      clientId,
      country_code,
      query,
      semanticScores,
    } = params;
    const snapshot = await this.buildCatalogCandidateSnapshot({
      where,
      storeWhere,
      includeStoreMatches,
      semanticScores,
    });
    if (snapshot.empty) {
      return { items: [], total: 0, page, limit, totalPages: 0 };
    }
    return this.assembleInventoryListPageFromCandidates({
      snapshot,
      search,
      page,
      limit,
      sort,
      food_only,
      clientId,
      country_code,
      state: params.state,
      query,
      discovery: params.discovery,
    });
  }

  /**
   * The expensive, viewer-independent part of a catalog list: count, fetch every matching
   * listing (500-row batches), merge store-name matches and enrich. Cached and shared.
   */
  private async buildCatalogCandidateSnapshot(params: {
    where: Record<string, unknown>;
    storeWhere: Record<string, unknown> | null;
    includeStoreMatches: boolean;
    semanticScores?: Map<string, number>;
  }): Promise<CatalogCandidateSnapshot> {
    const { where, storeWhere, includeStoreMatches, semanticScores } = params;
    const countWhere = storeWhere ? { _or: [where, storeWhere] } : where;
    const total = await this.countDistinctCatalogItemIds(countWhere);
    const scores = semanticScores?.size
      ? Array.from(semanticScores.entries())
      : undefined;
    if (total === 0) {
      return {
        empty: true,
        rows: [],
        total: 0,
        productItemIds: [],
        storeMatches: false,
        semanticScores: scores,
      };
    }
    const productRaw = await this.fetchAllCatalogInventoryRows(where);
    const storeRaw = storeWhere
      ? await this.fetchAllCatalogInventoryRows(storeWhere)
      : [];
    const { rows: rawItems, productItemIds } = this.mergeCatalogRowsProductFirst(
      productRaw,
      storeRaw
    );
    if (rawItems.length >= INVENTORY_CATALOG_FETCH_MAX) {
      this.logger.warn(
        `Inventory catalog: reached fetch cap (${INVENTORY_CATALOG_FETCH_MAX}); de-dupe may be incomplete.`
      );
    }
    const rows = await this.enrichCatalogCandidateRows(rawItems);
    return {
      empty: false,
      rows,
      total,
      productItemIds: Array.from(productItemIds),
      storeMatches: includeStoreMatches && storeRaw.length > 0,
      includeStoreMatches,
      semanticScores: scores,
    };
  }

  /** Per-request tail: distance, personal signals, ranking, page slice, likes, matched stores. */
  private async assembleInventoryListPageFromCandidates(params: {
    snapshot: CatalogCandidateSnapshot;
    search?: string;
    page: number;
    limit: number;
    sort: InventorySortMode;
    food_only: boolean;
    clientId: string | null;
    country_code?: string;
    state?: string;
    query: GetInventoryItemsQuery;
    discovery?: { sort: DiscoverySort };
  }): Promise<PaginatedInventoryItems> {
    const {
      snapshot,
      search,
      page,
      limit,
      sort,
      food_only,
      clientId,
      country_code,
      query,
    } = params;
    let { total } = snapshot;
    const includeStoreMatches = snapshot.includeStoreMatches === true;
    const semanticScores = snapshot.semanticScores?.length
      ? new Map(snapshot.semanticScores)
      : undefined;
    let sorted = await this.rankEnrichedCatalogRows({
      withRatings: snapshot.rows,
      sort,
      food_only,
      clientId,
      country_code,
      query,
      semanticScores,
      discovery: params.discovery,
    });
    if (snapshot.storeMatches) {
      sorted = this.preferProductMatchesFirst(
        sorted,
        new Set(snapshot.productItemIds)
      );
    }
    // `deals` lists only items with an active deal, so count those, not the whole catalog.
    if (sort === 'deals') {
      total = new Set(sorted.map((item) => item.item_id)).size;
    }
    const totalPages = Math.ceil(total / limit);
    const listOffset = (page - 1) * limit;
    const pageItems = sorted.slice(listOffset, listOffset + limit);
    const withLikes = await this.attachLikeState(pageItems);
    const matched_stores = includeStoreMatches
      ? await this.getTopInventoryStores(8, {
          search,
          country_code,
          state: params.state,
          origin_lat: query.origin_lat,
          origin_lng: query.origin_lng,
          food_only: food_only || undefined,
        })
      : undefined;
    if (params.discovery) {
      const nowMs = Date.now();
      return {
        items: withLikes.map((item) => ({
          ...item,
          ...trustSignals(item, nowMs),
        })),
        total,
        page,
        limit,
        totalPages,
        discovery: {
          sort: params.discovery.sort,
          sort_control: sortControlState(total),
        },
        matched_stores,
      };
    }
    return {
      items: withLikes,
      total,
      page,
      limit,
      totalPages,
      matched_stores,
    };
  }

  /**
   * Database-ranked page: catalog_page picks the ids, then only those rows are loaded through the
   * same filter and enrichment helpers as the original path, so each item looks identical.
   */
  private async assembleIndexedListPage(
    params: {
      where: Record<string, unknown>;
      page: number;
      limit: number;
      clientId: string | null;
      country_code?: string;
      state?: string;
      query: GetInventoryItemsQuery;
    },
    sort: CatalogIndexSort,
    /** Parity comparisons only: picks with another index order and reports the arguments. */
    compare?: { sort: string; args?: CatalogPageArgs }
  ): Promise<PaginatedInventoryItems> {
    const { where, page, limit, clientId, query: q, state } = params;
    const index = this.catalogIndex as CatalogIndexService;
    const overFetch = 3;
    const origin = await this.resolveTopLocationsOrigin(q);
    const locationId = q.business_location_id?.trim() || undefined;
    const [region, history] = await Promise.all([
      origin ? this.resolveShopperRegion(q) : null,
      // History only decides which store represents a multi-store item, except on relevance.
      // The other classic sorts ignore it.
      !clientId || (isClassicSort(sort) ? !isRelevanceSort(sort) : locationId)
        ? null
        : this.getRelevanceSignalsFromPastOrders(clientId),
    ]);
    const args: CatalogPageArgs = {
      country: params.country_code as string,
      lane: 'shop',
      sort,
      limit: limit + overFetch,
      offset: (page - 1) * limit,
      include_unavailable: Boolean(q.include_unavailable),
      state: locationId ? undefined : state || undefined,
      category: q.category || undefined,
      subcategory: q.subcategory?.trim() || undefined,
      location_name: q.location_name?.trim() || undefined,
      business_name: q.business_name?.trim() || undefined,
      brand: q.brand || undefined,
      min_price: q.min_price,
      max_price: q.max_price,
      currency: q.currency || undefined,
      location_id: locationId,
      business_id: q.business_id?.trim() || undefined,
      collection: q.collection?.trim() || undefined,
      ...(origin && region && { origin: { ...origin, ...region } }),
      ...(history?.orderedInventoryIds.size && {
        history: {
          inv: [...history.orderedInventoryIds],
          item: [...history.orderedItemIds],
          brand: [...history.orderedBrandIds],
          cat: [...history.orderedCategoryIds],
        },
      }),
    };
    if (compare) compare.args = args;
    const picked = compare ? await index.comparePage({ ...args, sort: compare.sort }) : await index.page(args);
    const { total } = picked;
    if (total === 0) return { items: [], total: 0, page, limit, totalPages: 0 };

    const ids = picked.rows.map(([id]) => id);
    const live = ids.length
      ? await this.fetchCatalogInventoryPage({ _and: [where, { id: { _in: ids } }] }, ids.length, 0)
      : [];
    const byId = new Map<string, any>(live.map((row) => [row.id, row]));
    const raws = ids.filter((id) => byId.has(id)).slice(0, limit).map((id) => byId.get(id));
    if (raws.length < Math.min(limit, ids.length)) throw new Error('hydration_gap');

    const items = raws.map((inv) => this.mapItemTagsToTags(inv)) as InventoryItem[];
    let withLikes: InventoryItem[] = [];
    if (items.length) {
      const rawIds = items.map((i) => i.id);
      const [withPayments, viewsMap, dealsMap, rated] = await Promise.all([
        this.attachPaymentsEnabledToItemsAsync(items),
        this.getViewCountsByInventoryIds(rawIds),
        this.getActiveDealsByInventoryIds(rawIds),
        this.attachRatingAggregates(items),
      ]);
      const enriched = this.applyHaversineDistanceForRanking(
        withPayments.map((item) => this.attachDealAndViews(item, viewsMap, dealsMap)),
        origin,
        region
      ).map((item, i) =>
        'avg_rating' in rated[i]
          ? { ...item, avg_rating: rated[i].avg_rating, rating_count: rated[i].rating_count }
          : item
      );
      // A deal that ended since the last sync: let the original path answer.
      if (sort === 'deals' && enriched.some((item) => item.hasActiveDeal !== true)) throw new Error('pending');
      // The original cheapest sort attaches buyer prices as a side effect.
      if (sort === 'cheapest') enriched.forEach((item) => attachClientPrices(item));
      withLikes = await this.attachLikeState(this.attachFoodAvailability(enriched));
    }
    if (isClassicSort(sort) && sort !== 'relevance_stock') {
      return { items: withLikes, total, page, limit, totalPages: Math.ceil(total / limit), matched_stores: undefined };
    }
    const nowMs = Date.now();
    return {
      items: withLikes.map((item) => ({ ...item, ...trustSignals(item, nowMs) })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      discovery: { sort: sort === 'relevance_stock' ? 'relevance' : sort, sort_control: sortControlState(total) },
      matched_stores: undefined,
    };
  }

  private async assembleExportListPage(params: {
    where: Record<string, unknown>;
    page: number;
    limit: number;
    discovery?: { sort: DiscoverySort };
  }): Promise<PaginatedInventoryItems> {
    const { where, page, limit } = params;
    const total = await this.countDistinctCatalogItemIds(where);
    if (total === 0) {
      return { items: [], total: 0, page, limit, totalPages: 0 };
    }
    const offset = (page - 1) * limit;
    const rawItems = await this.fetchExportCatalogPage(where, limit, offset);
    const hydrated = await this.hydrateExportCatalogRows(rawItems);
    const withLikes = await this.attachLikeState(hydrated);
    return this.exportListPageResult(withLikes, total, page, limit, params.discovery);
  }

  private exportListPageResult(
    items: InventoryItem[],
    total: number,
    page: number,
    limit: number,
    discovery?: { sort: DiscoverySort }
  ): PaginatedInventoryItems {
    const totalPages = Math.ceil(total / limit);
    if (!discovery) {
      return { items, total, page, limit, totalPages };
    }
    const nowMs = Date.now();
    return {
      items: items.map((item) => ({ ...item, ...trustSignals(item, nowMs) })),
      total,
      page,
      limit,
      totalPages,
      discovery: { sort: discovery.sort, sort_control: sortControlState(total) },
    };
  }

  private async fetchExportCatalogPage(
    where: Record<string, unknown>,
    limit: number,
    offset: number
  ): Promise<any[]> {
    const res = await this.hasuraSystemService.executeQuery(
      CATALOG_EXPORT_PAGE_GQL,
      { where, limit, offset }
    );
    return this.flattenExportPageRows(res.items ?? []);
  }

  private flattenExportPageRows(items: any[]): any[] {
    return items
      .map((row) => row?.business_inventories?.[0])
      .filter(Boolean);
  }

  private async hydrateExportCatalogRows(
    rawItems: any[]
  ): Promise<InventoryItem[]> {
    const items = rawItems.map((inv) => this.mapItemTagsToTags(inv));
    const withPayments = await this.attachPaymentsEnabledToItemsAsync(items);
    return this.attachExportPageEnrichments(withPayments);
  }

  private async attachExportPageEnrichments(
    items: InventoryItem[]
  ): Promise<InventoryItem[]> {
    const ids = items.map((i) => i.id);
    const viewsMap = await this.getViewCountsByInventoryIds(ids);
    const dealsMap = await this.getActiveDealsByInventoryIds(ids);
    const withDeals = items.map((item) =>
      this.attachDealAndViews(item, viewsMap, dealsMap)
    );
    return this.attachRatingAggregates(withDeals);
  }

  /**
   * Viewer-independent enrichment of fetched listing rows: tag mapping, payments flags,
   * views, active deals and rating aggregates. Safe to cache and share across viewers.
   */
  private async enrichCatalogCandidateRows(
    rawItems: any[]
  ): Promise<InventoryItem[]> {
    const items: InventoryItem[] = rawItems.map((inv: any) =>
      this.mapItemTagsToTags(inv)
    );
    const inventoryIds = items.map((i) => i.id);
    // Independent lookups: run them together instead of back to back.
    const [itemsWithPayments, viewsMap, dealsMap, rated] = await Promise.all([
      this.attachPaymentsEnabledToItemsAsync(items),
      this.getViewCountsByInventoryIds(inventoryIds),
      this.getActiveDealsByInventoryIds(inventoryIds),
      this.attachRatingAggregates(items),
    ]);
    const ratedById = new Map(rated.map((item) => [item.id, item]));
    return itemsWithPayments.map((item) => {
      const withDeal = this.attachDealAndViews(item, viewsMap, dealsMap);
      const r = ratedById.get(item.id);
      return r && 'avg_rating' in r
        ? { ...withDeal, avg_rating: r.avg_rating, rating_count: r.rating_count }
        : withDeal;
    });
  }

  /**
   * Per-request ranking of enriched candidates: distance from this request's origin,
   * the signed-in client's past-order signals, listing de-dupe, sort mode, semantic
   * order and food availability.
   */
  private async rankEnrichedCatalogRows(params: {
    withRatings: InventoryItem[];
    sort: InventorySortMode;
    food_only: boolean;
    clientId: string | null;
    country_code?: string;
    query: GetInventoryItemsQuery;
    semanticScores?: Map<string, number>;
    discovery?: { sort: DiscoverySort };
  }): Promise<InventoryItem[]> {
    const { withRatings, sort, food_only, clientId, country_code, query, semanticScores } =
      params;
    const relevanceSignals =
      await this.getRelevanceSignalsFromPastOrders(clientId);
    const listOrigin = await this.resolveTopLocationsOrigin(query);
    const shopperRegion = listOrigin
      ? await this.resolveShopperRegion(query)
      : null;
    const ranked = this.applyHaversineDistanceForRanking(
      withRatings,
      listOrigin,
      shopperRegion
    );
    let sorted: InventoryItem[];
    if (params.discovery) {
      sorted = await this.rankForDiscovery({
        items: ranked,
        mode: params.discovery.sort,
        clientId,
        relevanceSignals,
        semanticScores,
        country: country_code,
        diversify: !food_only && appliesStoreDiversity(query),
      });
    } else {
      const winners = await this.pickBestListingPerItem(
        ranked,
        sort,
        clientId,
        relevanceSignals
      );
      sorted = await this.applySortByMode(
        winners,
        sort,
        clientId,
        relevanceSignals
      );
      if (semanticScores?.size) {
        sorted = this.applySemanticPrimarySort(sorted, semanticScores);
      }
    }
    sorted = this.attachFoodAvailability(sorted);
    return food_only ? this.sortOpenFoodFirst(sorted) : sorted;
  }

  private attachDealAndViews(
    item: InventoryItem,
    viewsMap: Record<string, number>,
    dealsMap: Record<
      string,
      {
        discount_type: 'percentage' | 'fixed';
        discount_value: number;
        end_at: string;
      }
    >
  ): InventoryItem {
    const viewsCount = viewsMap[item.id] ?? 0;
    const deal = dealsMap[item.id];
    const originalPrice = item.selling_price;
    if (!deal) {
      return {
        ...item,
        viewsCount,
        hasActiveDeal: false,
        original_price: originalPrice,
        discounted_price: originalPrice,
        deal_end_at: undefined,
      };
    }
    const discounted = this.applyDealPrice(
      originalPrice,
      deal.discount_type,
      deal.discount_value
    );
    return {
      ...item,
      viewsCount,
      hasActiveDeal: true,
      original_price: originalPrice,
      discounted_price: discounted,
      deal_discount_type: deal.discount_type,
      deal_discount_value: deal.discount_value,
      deal_end_at: deal.end_at,
    };
  }

  /**
   * #342 ranking (flag on only). One listing per catalog item (in-stock listings preferred), then the
   * selected mode, always with in-stock items before sold-out ones (AC-1.2) and a total order so
   * pagination never reshuffles (AC-1.5).
   */
  private async rankForDiscovery(input: {
    items: InventoryItem[];
    mode: DiscoverySort;
    clientId: string | null;
    relevanceSignals: Awaited<
      ReturnType<InventoryItemsService['getRelevanceSignalsFromPastOrders']>
    >;
    semanticScores?: Map<string, number>;
    country?: string;
    /** Recommended only: spread items of one business across the list. */
    diversify?: boolean;
    photos?: PhotoQualityMap;
  }): Promise<InventoryItem[]> {
    const { items, mode, clientId, relevanceSignals, semanticScores, country } =
      input;
    const firstListed = firstListedByItem(items);
    const winners = await this.pickBestListingPerItem(
      preferInStockListings(items),
      'relevance',
      clientId,
      relevanceSignals
    );
    if (mode === 'relevance') {
      let ranked = await this.applySortByMode(
        winners,
        'relevance',
        clientId,
        relevanceSignals
      );
      if (semanticScores?.size) {
        ranked = this.applySemanticPrimarySort(ranked, semanticScores);
      }
      return stockFirstStable(ranked);
    }
    const ratingMean = marketMeanRating(winners);
    const popularity =
      mode === 'popular'
        ? await this.discoverySignals?.getPopularity(country)
        : undefined;
    const photos = mode === 'recommended' ? input.photos ?? (await this.discoverySignals?.getPhotoQuality()) : undefined;
    const blendScore =
      mode === 'recommended'
        ? new Map(
            winners.map((w) => [
              w.item_id,
              scoreRecommended(listingRankSignals(w, 0, { ratingMean }), photos?.get(w.item_id)),
            ])
          )
        : undefined;
    const sorted = sortDiscovery(winners, mode, {
      popularity,
      firstListed,
      ratingMean,
      blendScore,
    });
    return mode === 'recommended' && input.diversify ? diversifyByStore(sorted) : sorted;
  }

  // ------------------------------------------------------------ #342 recovery helpers

  /**
   * Resolves the catalog search scope for a query once (embedding call included) so the recovery
   * ladder can count many filter variants without re-embedding. null = the query is too short.
   */
  async resolveSearchScope(search?: string): Promise<{
    searchItemIds?: string[];
    searchSkuQuery?: string;
    searchTextQuery?: string;
  } | null> {
    if (!search?.trim()) return {};
    const semantic = await this.resolveSemanticSearch(search);
    if ('empty' in semantic) return null;
    const q = this.itemEmbeddingService.normalizeSearchQuery(search);
    return this.catalogSearchFromSemantic(q, semantic);
  }

  /** Distinct in-market catalog items matching the query (sold-out included). Count only. */
  async countCatalogMatches(
    query: GetInventoryItemsQuery,
    scope: {
      searchItemIds?: string[];
      searchSkuQuery?: string;
      searchTextQuery?: string;
    }
  ): Promise<number> {
    const { country_code, state } = await this.resolveInventoryListGeo(query);
    const built = await this.buildInventoryCatalogWhere({
      is_active: query.is_active ?? true,
      include_unavailable: true,
      ...scope,
      category: query.category,
      subcategory: query.subcategory,
      location_name: query.location_name,
      business_name: query.business_name,
      brand: query.brand,
      min_price: query.min_price,
      max_price: query.max_price,
      currency: query.currency,
      business_location_id: query.business_location_id,
      business_id: query.business_id,
      country_code,
      state,
      collection: query.collection,
      food_only: query.food_only ?? false,
      export_only: query.export_only === true,
      origin_country: query.origin_country,
      includeExportInSearch: false,
    });
    if ('unsupported' in built) return 0;
    return this.countDistinctCatalogItemIds(built.where);
  }

  /**
   * R3: embedding neighbours with a looser similarity floor than search uses, so "similar to"
   * can answer queries the strict search missed. Empty when embeddings are not available.
   */
  async similarItemIdsForQuery(search: string, limit = 60): Promise<string[]> {
    const q = this.itemEmbeddingService.normalizeSearchQuery(search);
    if (q.length < 2 || !this.itemEmbeddingService.isEmbeddingsSearchEnabled()) {
      return [];
    }
    try {
      if (!(await this.itemEmbeddingService.hasAnyItemEmbeddings())) return [];
      const vector = await this.itemEmbeddingService.embedSearchQuery(q);
      const floor = Math.max(
        0.2,
        Math.round(this.itemEmbeddingService.getMinSimilarity() * 0.8 * 100) / 100
      );
      const matches = await this.itemEmbeddingService.findSimilarItemIds(
        vector,
        floor,
        limit
      );
      return matches.map((m) => m.item_id);
    } catch (e: any) {
      this.logger.warn(`Similar-items lookup skipped: ${e?.message ?? e}`);
      return [];
    }
  }

  /** Adds the food availability block to any row in the cooked-food category. */
  private attachFoodAvailability(items: InventoryItem[]): InventoryItem[] {
    const now = new Date();
    return items.map((item) => {
      const food_availability = buildFoodAvailabilityPayload(item as any, now);
      return food_availability ? { ...item, food_availability } : item;
    });
  }

  /** Dishes being served right now rank above ones that are closed or sold out. */
  private sortOpenFoodFirst(items: InventoryItem[]): InventoryItem[] {
    return [...items].sort((a, b) => {
      const aOpen = a.food_availability?.is_available_now === false ? 1 : 0;
      const bOpen = b.food_availability?.is_available_now === false ? 1 : 0;
      return aOpen - bOpen;
    });
  }

  private async countDistinctCatalogItemIds(
    where: Record<string, unknown>
  ): Promise<number> {
    const q = `
      query DistinctCatalogItemCount($where: business_inventory_bool_exp!) {
        business_inventory_aggregate(where: $where) {
          aggregate {
            count(columns: [item_id], distinct: true)
          }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(q, { where });
    return res.business_inventory_aggregate?.aggregate?.count ?? 0;
  }

  private async fetchAllCatalogInventoryRows(
    where: Record<string, unknown>
  ): Promise<any[]> {
    const chunk = INVENTORY_CATALOG_FETCH_CHUNK;
    const rowCount = Math.min(
      await this.countCatalogInventoryRows(where),
      INVENTORY_CATALOG_FETCH_MAX
    );
    if (rowCount === 0) return [];
    const offsets = this.catalogFetchOffsets(rowCount, chunk);
    return this.fetchCatalogInventoryPages(where, offsets, chunk);
  }

  private catalogFetchOffsets(rowCount: number, chunk: number): number[] {
    const offsets: number[] = [];
    for (let offset = 0; offset < rowCount; offset += chunk) {
      offsets.push(offset);
    }
    return offsets;
  }

  private async fetchCatalogInventoryPages(
    where: Record<string, unknown>,
    offsets: number[],
    chunk: number
  ): Promise<any[]> {
    const rows: any[] = [];
    const parallel = INVENTORY_CATALOG_FETCH_PARALLEL;
    for (let i = 0; i < offsets.length; i += parallel) {
      const wave = await Promise.all(
        offsets
          .slice(i, i + parallel)
          .map((offset) => this.fetchCatalogInventoryPage(where, chunk, offset))
      );
      for (const page of wave) rows.push(...page);
    }
    return rows;
  }

  private async countCatalogInventoryRows(
    where: Record<string, unknown>
  ): Promise<number> {
    const q = `
      query CatalogInventoryRowCount($where: business_inventory_bool_exp!) {
        business_inventory_aggregate(where: $where) {
          aggregate { count }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(q, { where });
    return res.business_inventory_aggregate?.aggregate?.count ?? 0;
  }

  private async fetchCatalogInventoryPage(
    where: Record<string, unknown>,
    limit: number,
    offset: number
  ): Promise<any[]> {
    const res = await this.hasuraSystemService.executeQuery(
      CATALOG_INVENTORY_LIST_GQL,
      { where, limit, offset }
    );
    return res.business_inventory ?? [];
  }

  private applyHaversineDistanceForRanking(
    items: InventoryItem[],
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null
  ): InventoryItem[] {
    return items.map((item) => this.withHaversineDistance(item, origin, region));
  }

  private withHaversineDistance(
    item: InventoryItem,
    origin: { lat: number; lng: number } | null,
    region: CatalogShopperRegion | null
  ): InventoryItem {
    const meters = this.metersWithinRegion(
      origin,
      region,
      item.business_location?.address
    );
    if (meters == null) return this.withoutDistance(item);
    return { ...item, distance_value: meters };
  }

  private withoutDistance(item: InventoryItem): InventoryItem {
    return {
      ...item,
      distance_text: undefined,
      duration_text: undefined,
      distance_value: undefined,
    };
  }

  private async pickBestListingPerItem(
    items: InventoryItem[],
    sort: InventorySortMode,
    clientId: string | null,
    preloaded: Awaited<
      ReturnType<InventoryItemsService['getRelevanceSignalsFromPastOrders']>
    >
  ): Promise<InventoryItem[]> {
    const byItem = new Map<string, InventoryItem[]>();
    for (const it of items) {
      if (!it.item_id) {
        continue;
      }
      const g = byItem.get(it.item_id) ?? [];
      g.push(it);
      byItem.set(it.item_id, g);
    }
    const out: InventoryItem[] = [];
    for (const [, group] of byItem) {
      if (group.length === 1) {
        out.push(group[0]);
        continue;
      }
      if (sort === 'deals') {
        const withDeals = group.filter((g) => g.hasActiveDeal);
        if (withDeals.length === 0) {
          continue;
        }
        const sorted = await this.applySortByMode(
          withDeals,
          'deals',
          clientId,
          preloaded
        );
        out.push(sorted[0]);
        continue;
      }
      const sorted = await this.applySortByMode(
        [...group],
        sort,
        clientId,
        preloaded
      );
      out.push(sorted[0]);
    }
    return out;
  }

  private normalizeSuggestionQuery(q: string): string {
    return this.itemEmbeddingService.normalizeSearchQuery(q);
  }

  private applySemanticPrimarySort(
    items: InventoryItem[],
    scores: Map<string, number>
  ): InventoryItem[] {
    const indexed = items.map((item, order) => ({ item, order }));
    indexed.sort((a, b) => {
      const sa = scores.get(a.item.item_id) ?? 0;
      const sb = scores.get(b.item.item_id) ?? 0;
      if (sb !== sa) return sb - sa;
      return a.order - b.order;
    });
    return indexed.map((x) => x.item);
  }

  private tryAddProductSuggestion(params: {
    row: any;
    suggestions: InventorySearchSuggestion[];
    seenProducts: Set<string>;
  }) {
    const { row, suggestions, seenProducts } = params;
    if (!row?.id || seenProducts.has(row.id) || seenProducts.size >= 8) return;
    const title = row?.item?.name;
    if (!title) return;
    seenProducts.add(row.id);
    const currency = row.item?.currency || null;
    const available = Number(row.computed_available_quantity ?? 0) > 0;
    suggestions.push({
      kind: 'product',
      inventoryId: row.id,
      title,
      imageUrl:
        row.item?.item_images?.[0]?.display_url ??
        row.item?.item_images?.[0]?.image_url ??
        null,
      price: Number(listingBuyerPrice(row) ?? 0),
      currency,
      available,
    });
  }

  private tryAddCategorySuggestion(params: {
    row: any;
    suggestions: InventorySearchSuggestion[];
    seenCategories: Set<string>;
  }) {
    const { row, suggestions, seenCategories } = params;
    if (seenCategories.size >= 5) return;
    const category = row?.item?.item_sub_category?.item_category?.name;
    if (!category || seenCategories.has(category)) return;
    seenCategories.add(category);
    suggestions.push({ kind: 'category', value: category });
  }

  private tryAddSellerSuggestion(params: {
    row: any;
    suggestions: InventorySearchSuggestion[];
    seenSellers: Set<string>;
  }) {
    const { row, suggestions, seenSellers } = params;
    if (seenSellers.size >= 5) return;
    const business = row?.business_location?.business;
    const businessId = business?.id;
    if (!businessId || seenSellers.has(businessId)) return;
    seenSellers.add(businessId);
    const locationName = row?.business_location?.name?.trim();
    suggestions.push({
      kind: 'seller',
      businessId,
      businessLocationId: row?.business_location?.id || undefined,
      name: locationName || business?.name || '',
      logoUrl: row?.business_location?.logo_url ?? null,
    });
  }

  private appendStoreNameSellerSuggestions(params: {
    stores: TopInventoryStoreRow[];
    suggestions: InventorySearchSuggestion[];
    seenSellers: Set<string>;
  }) {
    const { stores, suggestions, seenSellers } = params;
    for (const store of stores) {
      if (seenSellers.size >= 5) break;
      if (!store.business_id || seenSellers.has(store.business_id)) continue;
      seenSellers.add(store.business_id);
      suggestions.push({
        kind: 'seller',
        businessId: store.business_id,
        businessLocationId: store.business_location_id,
        name: store.name,
        logoUrl: store.logo_url,
      });
    }
  }

  private tryAddTermSuggestions(params: {
    row: any;
    suggestions: InventorySearchSuggestion[];
    seenTerms: Set<string>;
  }) {
    const { row, suggestions, seenTerms } = params;
    if (seenTerms.size >= 10) return;
    const tags: string[] =
      row?.item?.item_tags?.map((it: any) => it?.tag?.name).filter(Boolean) ??
      [];
    for (const tag of tags) {
      if (seenTerms.size >= 10) break;
      const value = String(tag).trim();
      const key = value.toLowerCase();
      if (!key || seenTerms.has(key)) continue;
      seenTerms.add(key);
      suggestions.push({ kind: 'term', value });
    }
  }

  private buildSuggestionsFromRows(
    rows: any[],
    q: string
  ): {
    suggestions: InventorySearchSuggestion[];
    seenSellers: Set<string>;
  } {
    const suggestions: InventorySearchSuggestion[] = [{ kind: 'term', value: q }];
    const seenProducts = new Set<string>();
    const seenCategories = new Set<string>();
    const seenSellers = new Set<string>();
    const seenTerms = new Set<string>([q.toLowerCase()]);

    for (const row of rows) {
      if (suggestions.length > 30) break;
      this.tryAddProductSuggestion({ row, suggestions, seenProducts });
      this.tryAddCategorySuggestion({ row, suggestions, seenCategories });
      this.tryAddSellerSuggestion({ row, suggestions, seenSellers });
      this.tryAddTermSuggestions({ row, suggestions, seenTerms });
    }
    return { suggestions, seenSellers };
  }

  async getInventorySearchSuggestions(
    query: Omit<GetInventoryItemsQuery, 'search' | 'page' | 'limit' | 'sort'> & {
      q: string;
    }
  ): Promise<InventorySearchSuggestion[]> {
    const q = this.normalizeSuggestionQuery(query.q);
    if (q.length < 2) return [];

    const semantic = await this.resolveSemanticSearch(q);
    if ('empty' in semantic) {
      return [{ kind: 'term', value: q }];
    }

    const { country_code, state } = await this.resolveInventoryListGeo({
      country_code: query.country_code,
      state: query.state,
    });

    const built = await this.buildInventoryCatalogWhere({
      is_active: query.is_active !== undefined ? query.is_active : true,
      include_unavailable: query.include_unavailable ?? false,
      ...this.catalogSearchFromSemantic(q, semantic),
      business_location_id: query.business_location_id,
      country_code,
      state,
      food_only: query.food_only,
      includeExportInSearch: false,
    });
    if ('unsupported' in built) return [];

    const queryString = `
      query InventorySearchSuggestions($where: business_inventory_bool_exp!, $limit: Int!) {
        business_inventory(where: $where, limit: $limit, order_by: { created_at: desc }) {
          id
          selling_price
          commission_bps
          legacy_client_price
          legacy_commission_bps
          computed_available_quantity
          item {
            name
            currency
            item_images(limit: 1, order_by: { display_order: asc }) {
              image_url
              display_url
            }
            item_sub_category {
              item_category {
                name
              }
            }
            item_tags {
              tag {
                name
              }
            }
          }
          business_location {
            id
            name
            logo_url
            commission_pricing_mode
            business {
              id
              name
            }
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(queryString, {
      where: built.where,
      limit: 20,
    });
    const rows = result?.business_inventory ?? [];
    const sortedRows =
      'scores' in semantic
        ? [...rows].sort((a: { item_id: string }, b: { item_id: string }) => {
            const sa = semantic.scores.get(a.item_id) ?? 0;
            const sb = semantic.scores.get(b.item_id) ?? 0;
            return sb - sa;
          })
        : rows;
    const { suggestions, seenSellers } = this.buildSuggestionsFromRows(
      sortedRows,
      q
    );
    const matchedStores = await this.getTopInventoryStores(5, {
      search: q,
      country_code,
      state,
      food_only: query.food_only,
    });
    this.appendStoreNameSellerSuggestions({
      stores: matchedStores,
      suggestions,
      seenSellers,
    });
    return suggestions;
  }

  /**
   * Maps item_tags and item_collections for API response.
   */
  private mapItemTagsToTags(inv: any): InventoryItem {
    if (!inv?.item) return inv;
    const itemTags = inv.item.item_tags ?? [];
    const tags = itemTags.map((it: any) => it.tag);
    const itemCollections = inv.item.item_collections ?? [];
    const collections = itemCollections.map((ic: any) => ({
      id: ic.collection.id,
      slug: ic.collection.slug,
      name: ic.collection.name_en,
    }));
    const { item_tags: _omitTags, item_collections: _omitCols, ...restItem } =
      inv.item;
    const likes_count = Number(inv.item.likes_count ?? 0) || 0;
    return {
      ...inv,
      likes_count,
      liked: false,
      item: { ...restItem, tags, collections },
    };
  }

  /**
   * Best sellable listing per catalog item id (for wishlist / likes list).
   * Includes unavailable listings so liked OOS products still appear.
   */
  async getBestListingsForCatalogItemIds(
    itemIds: string[]
  ): Promise<InventoryItem[]> {
    const uniqueIds = [...new Set(itemIds.filter(Boolean))];
    if (uniqueIds.length === 0) return [];

    // Wishlist must resolve liked products across markets (no country/state filter).
    const { clientId } = await this.resolveInventoryListGeo({});
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: true,
      searchItemIds: uniqueIds,
      includeExportListings: true,
    });
    if ('unsupported' in built) return [];

    const rawItems = await this.fetchAllCatalogInventoryRows(built.where);
    const items: InventoryItem[] = rawItems.map((inv: any) =>
      this.mapItemTagsToTags(inv)
    );
    const itemsWithPayments = await this.attachPaymentsEnabledToItemsAsync(
      items
    );
    return this.enrichWishlistListings(itemsWithPayments, clientId);
  }

  private async enrichWishlistListings(
    items: InventoryItem[],
    clientId: string | null
  ): Promise<InventoryItem[]> {
    const inventoryIds = items.map((i) => i.id);
    const viewsMap = await this.getViewCountsByInventoryIds(inventoryIds);
    const dealsMap = await this.getActiveDealsByInventoryIds(inventoryIds);
    const withViewsAndDeals = items.map((item) => {
      const viewsCount = viewsMap[item.id] ?? 0;
      const deal = dealsMap[item.id];
      const originalPrice = item.selling_price;
      if (!deal) {
        return {
          ...item,
          viewsCount,
          hasActiveDeal: false,
          original_price: originalPrice,
          discounted_price: originalPrice,
        };
      }
      return {
        ...item,
        viewsCount,
        hasActiveDeal: true,
        original_price: originalPrice,
        discounted_price: this.applyDealPrice(
          originalPrice,
          deal.discount_type,
          deal.discount_value
        ),
        deal_discount_type: deal.discount_type,
        deal_discount_value: deal.discount_value,
        deal_end_at: deal.end_at,
      };
    });
    const withRatings = await this.attachRatingAggregates(withViewsAndDeals);
    const winners = await this.pickBestListingPerItem(
      withRatings,
      'relevance',
      clientId,
      await this.getRelevanceSignalsFromPastOrders(clientId)
    );
    return this.attachLikeState(winners);
  }

  private async attachLikeState(
    items: InventoryItem[]
  ): Promise<InventoryItem[]> {
    if (items.length === 0) return items;
    let userId: string | null = null;
    try {
      userId = this.hasuraUserService.getUserId();
      if (!userId || userId === 'anonymous') userId = null;
    } catch {
      userId = null;
    }
    if (!userId) {
      return items.map((item) => ({
        ...item,
        likes_count: item.likes_count ?? 0,
        liked: false,
      }));
    }
    const catalogIds = [
      ...new Set(items.map((item) => item.item_id).filter(Boolean)),
    ];
    const likedIds = await this.getLikedItemIdsForUser(userId, catalogIds);
    return items.map((item) => ({
      ...item,
      likes_count: item.likes_count ?? 0,
      liked: likedIds.has(item.item_id),
    }));
  }

  private async getLikedItemIdsForUser(
    userId: string,
    itemIds: string[]
  ): Promise<Set<string>> {
    if (itemIds.length === 0) return new Set();
    try {
      const result = await this.hasuraSystemService.executeQuery<{
        user_item_likes: Array<{ item_id: string }>;
      }>(
        `
        query LikedItemIds($userId: uuid!, $itemIds: [uuid!]!) {
          user_item_likes(
            where: {
              user_id: { _eq: $userId }
              item_id: { _in: $itemIds }
            }
          ) {
            item_id
          }
        }
      `,
        { userId, itemIds }
      );
      return new Set((result.user_item_likes ?? []).map((r) => r.item_id));
    } catch (error: any) {
      this.logger.warn(
        `Failed to load liked flags for user ${userId}: ${error?.message}`
      );
      return new Set();
    }
  }

  /** Count sellable listings per collection slug for the given catalog where. */
  async countListingCountsByCollectionSlug(
    query: Pick<
      GetInventoryItemsQuery,
      'country_code' | 'state' | 'origin_lat' | 'origin_lng'
    >
  ): Promise<Map<string, number>> {
    const { country_code, state } = await this.resolveInventoryListGeo(query);
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      country_code,
      state,
    });
    const counts = new Map<string, number>();
    if ('unsupported' in built) return counts;
    const gql = `
      query CollectionListingCounts($where: business_inventory_bool_exp!) {
        business_inventory(where: $where, limit: ${INVENTORY_CATALOG_FETCH_MAX}) {
          item {
            item_collections {
              collection { slug }
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(gql, {
      where: built.where,
    });
    for (const row of result?.business_inventory ?? []) {
      const slugs = new Set<string>();
      for (const ic of row?.item?.item_collections ?? []) {
        const slug = ic?.collection?.slug;
        if (slug) slugs.add(slug);
      }
      for (const slug of slugs) {
        counts.set(slug, (counts.get(slug) ?? 0) + 1);
      }
    }
    return counts;
  }

  /** Up to four distinct listing image URLs per collection slug for browse previews. */
  async previewListingImagesByCollectionSlug(
    query: Pick<
      GetInventoryItemsQuery,
      'country_code' | 'state' | 'origin_lat' | 'origin_lng'
    >,
    maxPerCollection = 4
  ): Promise<Map<string, string[]>> {
    const { country_code, state } = await this.resolveInventoryListGeo(query);
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      country_code,
      state,
    });
    const previews = new Map<string, string[]>();
    if ('unsupported' in built) return previews;
    const gql = `
      query CollectionPreviewImages($where: business_inventory_bool_exp!) {
        business_inventory(where: $where, limit: ${INVENTORY_CATALOG_FETCH_MAX}) {
          item_id
          item {
            item_images(
              where: { is_active: { _eq: true }, image_url: { _is_null: false } }
              order_by: { display_order: asc }
              limit: 1
            ) {
              image_url
              display_url
            }
            item_collections {
              collection { slug }
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(gql, {
      where: built.where,
    });
    const seenItemsBySlug = new Map<string, Set<string>>();
    for (const row of result?.business_inventory ?? []) {
      const imageUrl = (
        row?.item?.item_images?.[0]?.display_url ??
        row?.item?.item_images?.[0]?.image_url
      )?.trim();
      const itemId = row?.item_id as string | undefined;
      if (!imageUrl || !itemId) continue;
      for (const ic of row?.item?.item_collections ?? []) {
        const slug = ic?.collection?.slug;
        if (!slug) continue;
        const urls = previews.get(slug) ?? [];
        if (urls.length >= maxPerCollection) continue;
        let seenItems = seenItemsBySlug.get(slug);
        if (!seenItems) {
          seenItems = new Set<string>();
          seenItemsBySlug.set(slug, seenItems);
        }
        if (seenItems.has(itemId) || urls.includes(imageUrl)) continue;
        seenItems.add(itemId);
        urls.push(imageUrl);
        previews.set(slug, urls);
      }
    }
    return previews;
  }

  /**
   * Get a specific inventory item by ID
   */
  async getInventoryItemById(
    id: string,
    options: { owner_preview?: boolean } = {}
  ): Promise<InventoryItem> {
    const queryString = `
      query GetInventoryItem($id: uuid!) {
        business_inventory_by_pk(id: $id) {
          id
          business_location_id
          item_id
          computed_available_quantity
          selling_price
          commission_bps
          legacy_client_price
          legacy_commission_bps
          is_active
          created_at
          updated_at
          promotion
          variant_price_overrides {
            id
            item_variant_id
            selling_price
            legacy_client_price
            legacy_commission_bps
          }
          food_settings {
            marked_unavailable_at
            availability_slots(
              order_by: [{ day_of_week: asc }, { start_time: asc }]
            ) {
              day_of_week
              start_time
              end_time
            }
          }
          item {
            id
            name
            description
            pay_on_delivery_enabled
            export_available
            export_markets {
              country_code
            }
            pay_at_pickup_enabled
            is_cooked_food
            shipping_enabled
            shipping_price
            shipping_currency
            price
            currency
            weight
            weight_unit
            dimensions
            item_sub_category_id
            sku
            likes_count
            brand {
              id
              name
            }
            model
            color
            is_fragile
            is_perishable
            is_used
            requires_special_handling
            max_delivery_distance
            estimated_delivery_time
            preparation_minutes
            min_order_quantity
            max_order_quantity
            is_active
            created_at
            updated_at
            moderation_status
            item_sub_category {
              id
              name
              google_product_category
              fb_product_category
              google_product_category_row {
                id
                name_en
                name_fr
              }
              fb_product_category_row {
                id
                name_en
                name_fr
              }
              item_category {
                id
                name
              }
            }
            item_images(order_by: { display_order: asc }) {
              id
              image_url
              image_type
              alt_text
              caption
              display_order
              thumbnail
              thumbnail_status
              display_url
            }
            item_tags {
              tag {
                id
                name
              }
            }
            item_collections {
              collection {
                id
                slug
                name_en
                name_fr
              }
            }
            item_variants(
              where: { is_active: { _eq: true } }
              order_by: { sort_order: asc }
            ) {
              id
              name
              sku
              price
              quantity
              weight
              weight_unit
              dimensions
              color
              attributes
              is_default
              sort_order
              item_variant_images(order_by: { display_order: asc }) {
                id
                display_url
                thumbnail
                thumbnail_status
                image_url
                alt_text
                caption
                display_order
                is_primary
              }
            }
          }
          business_location {
            id
            business_id
            name
            location_type
            is_primary
            is_active
            logo_url
            mobile_payment_phone_id
            pay_at_confirm
            commission_pricing_mode
            is_restaurant
            hours_confirmed
            operating_hours
            mobile_payment_phone {
              is_verified
            }
            business {
              id
              name
              is_verified
              can_accept_orders
              is_storefront_visible
            }
            address {
              id
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
            }
          }
        }
      }
    `;

    try {
      const result = await this.hasuraSystemService.executeQuery(queryString, {
        id,
      });

      let item: InventoryItem | null = result.business_inventory_by_pk;

      if (!item) {
        throw new HttpException(
          'Inventory item not found',
          HttpStatus.NOT_FOUND
        );
      }

      const ownerPreview = await this.resolveOwnerPreview(
        item.business_location?.business_id,
        options.owner_preview === true
      );

      if (!ownerPreview) {
        if (item.is_active !== true) {
          throw new HttpException(
            'Inventory item not found',
            HttpStatus.NOT_FOUND
          );
        }

        if (item.business_location?.is_active !== true) {
          throw new HttpException(
            'Inventory item not found',
            HttpStatus.NOT_FOUND
          );
        }

        if (item.business_location?.business?.is_storefront_visible !== true) {
          throw new HttpException(
            'Inventory item not found',
            HttpStatus.NOT_FOUND
          );
        }
      }

      if ((item as any).item?.moderation_status !== 'approved') {
        throw new HttpException(
          'Inventory item not found',
          HttpStatus.NOT_FOUND
        );
      }

      item = this.mapItemTagsToTags(item);
      const [itemWithPayments] = await this.attachPaymentsEnabledToItemsAsync([
        item,
      ]);
      item = itemWithPayments;

      const viewsMap = await this.getViewCountsByInventoryIds([item.id]);
      const dealsMap = await this.getActiveDealsByInventoryIds([item.id]);
      const deal = dealsMap[item.id];
      const originalPrice = item.selling_price;
      let enriched: InventoryItem;
      if (!deal) {
        enriched = {
          ...item,
          viewsCount: viewsMap[item.id] ?? 0,
          hasActiveDeal: false,
          original_price: originalPrice,
          discounted_price: originalPrice,
          deal_end_at: undefined,
        };
      } else {
        const discounted = this.applyDealPrice(
          originalPrice,
          deal.discount_type,
          deal.discount_value
        );
        enriched = {
          ...item,
          viewsCount: viewsMap[item.id] ?? 0,
          hasActiveDeal: true,
          original_price: originalPrice,
          discounted_price: discounted,
          deal_discount_type: deal.discount_type,
          deal_discount_value: deal.discount_value,
          deal_end_at: deal.end_at,
        };
      }
      const [withLike] = await this.attachLikeState([enriched]);
      const [withFood] = this.attachFoodAvailability([withLike]);
      return await this.attachStoreFulfillment(withFood, ownerPreview);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(`Failed to fetch inventory item ${id}:`, error);
      throw new HttpException(
        'Failed to fetch inventory item',
        HttpStatus.INTERNAL_SERVER_ERROR,
        { cause: error instanceof Error ? error : undefined }
      );
    }
  }

  /**
   * Item page: tell the app whether the item's store delivers, so a pickup-only store
   * shows the pickup buyer price as the main price (same summary as the store header).
   * Only looked up when the item offers pickup (nothing to decide otherwise). One Hasura
   * round trip (five `limit: 1` existence checks on `idx_business_inventory_location`
   * plus the two delivery flags) and the cached rail lookup. Best-effort: any failure
   * leaves the field out and never fails the item request.
   */
  private async attachStoreFulfillment(
    item: InventoryItem,
    ownerPreview: boolean
  ): Promise<InventoryItem> {
    const raw = item as any;
    const location = raw.business_location;
    if (
      ownerPreview ||
      raw.item?.pay_at_pickup_enabled !== true ||
      raw.item?.export_available === true ||
      !item.business_location_id ||
      !location
    ) {
      return item;
    }
    try {
      const country: string | null =
        location.address?.country?.trim().toUpperCase() || null;
      const foodLane =
        raw.item?.is_cooked_food === true ||
        raw.item?.item_sub_category?.item_category?.name === FOOD_CATEGORY_NAME;
      const built = await this.buildInventoryCatalogWhere({
        is_active: true,
        include_unavailable: false,
        business_location_id: item.business_location_id,
        food_only: foodLane,
      });
      if ('unsupported' in built) return item;
      const visible = built.where;
      const cooked = {
        _or: [
          { item: { is_cooked_food: { _eq: true } } },
          {
            item: {
              item_sub_category: {
                item_category: { name: { _eq: FOOD_CATEGORY_NAME } },
              },
            },
          },
        ],
      };
      const pickup = { item: { pay_at_pickup_enabled: { _eq: true } } };
      const res = await this.hasuraSystemService.executeQuery(
        `
        query ItemStoreFulfillment(
          $flagKeys: [String!]!
          $country: String!
          $wAny: business_inventory_bool_exp!
          $wPod: business_inventory_bool_exp!
          $wCooked: business_inventory_bool_exp!
          $wPickup: business_inventory_bool_exp!
          $wCookedPickup: business_inventory_bool_exp!
        ) {
          any_item: business_inventory(where: $wAny, limit: 1) { id }
          pod_item: business_inventory(where: $wPod, limit: 1) { id }
          cooked_item: business_inventory(where: $wCooked, limit: 1) { id }
          pickup_item: business_inventory(where: $wPickup, limit: 1) { id }
          cooked_pickup_item: business_inventory(where: $wCookedPickup, limit: 1) { id }
          application_configurations(
            where: {
              config_key: { _in: $flagKeys }
              _or: [{ country_code: { _eq: $country } }, { country_code: { _is_null: true } }]
            }
          ) {
            config_key
            country_code
            boolean_value
          }
        }
      `,
        {
          flagKeys: [MOMO_PAY_NOW_DELIVERY_FLAG_KEY, PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY],
          country: country ?? '',
          wAny: visible,
          wPod: { _and: [visible, { item: { pay_on_delivery_enabled: { _eq: true } } }] },
          wCooked: { _and: [visible, cooked] },
          wPickup: { _and: [visible, pickup] },
          wCookedPickup: { _and: [visible, pickup, cooked] },
        }
      );
      const flags = (res?.application_configurations ?? []) as Array<{
        config_key: string;
        country_code: string | null;
        boolean_value: boolean | null;
      }>;
      const flag = (key: string): boolean => {
        const rows = flags.filter((f) => f.config_key === key);
        const scoped = rows.find((f) => !!f.country_code && f.country_code === country);
        const global = rows.find((f) => !f.country_code);
        return (scoped ?? global)?.boolean_value === true;
      };
      const rail = this.paymentRoutingService
        ? await this.paymentRoutingService
            .resolveOrderRail({ sellerCountry: country, payerCountry: null })
            .then((r) => r.rail)
            .catch(() => 'mobile_money' as const)
        : ('mobile_money' as const);
      const has = (key: string) => (res?.[key]?.length ?? 0) > 0;
      const store_fulfillment = storeFulfillmentSummary({
        rail,
        momoPayNowDeliveryEnabled: flag(MOMO_PAY_NOW_DELIVERY_FLAG_KEY),
        locationPayAfter:
          rail === 'mobile_money' &&
          location.pay_at_confirm === true &&
          flag(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY),
        hasItems: has('any_item'),
        anyPayOnDeliveryItem: has('pod_item'),
        anyCookedFoodItem: has('cooked_item'),
        anyPickupItem: has('pickup_item'),
        anyCookedFoodPickupItem: has('cooked_pickup_item'),
        locationIsRestaurant: location?.is_restaurant === true,
      });
      return { ...item, store_fulfillment };
    } catch (error) {
      this.logger.warn(
        `Item store fulfillment failed for ${item.id}: ${(error as Error)?.message}`
      );
      return item;
    }
  }

  async getInventoryItemOrderStats(inventoryId: string): Promise<{
    recentOrders30d: number;
    last7dViews: number;
  }> {
    const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const queryString = `
      query InventoryItemOrderStats($inventoryId: uuid!, $since30: timestamptz!, $since7: timestamptz!) {
        order_items_aggregate(
          where: {
            business_inventory_id: { _eq: $inventoryId }
            order: { created_at: { _gte: $since30 } }
          }
        ) {
          aggregate {
            count
          }
        }
        item_view_events_aggregate(
          where: {
            inventory_item_id: { _eq: $inventoryId }
            last_viewed_at: { _gte: $since7 }
          }
        ) {
          aggregate {
            count
          }
        }
      }
    `;
    try {
      const result = await this.hasuraSystemService.executeQuery(queryString, {
        inventoryId,
        since30,
        since7,
      });
      const recentOrders30d = Number(
        result?.order_items_aggregate?.aggregate?.count ?? 0
      );
      const last7dViews = Number(
        result?.item_view_events_aggregate?.aggregate?.count ?? 0
      );
      return { recentOrders30d, last7dViews };
    } catch (error: any) {
      this.logger.error(`Failed order stats for inventory ${inventoryId}`, error);
      throw new HttpException(
        'Failed to load order stats',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  async renderInventoryItemSharePage(
    id: string
  ): Promise<{ statusCode: number; html: string }> {
    const web =
      this.configService.get<string>('publicWebAppUrl')?.replace(/\/$/, '') ||
      'https://rendasua.com';
    try {
      const inv = await this.getInventoryItemById(id);
      return {
        statusCode: HttpStatus.OK,
        html: buildInventoryItemShareHtml(web, inv),
      };
    } catch (error: any) {
      if (error instanceof HttpException && error.getStatus() === HttpStatus.NOT_FOUND) {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          html: buildInventoryItemNotFoundShareHtml(web, id),
        };
      }
      throw error;
    }
  }

  /**
   * Get similar inventory items (same tags) for a given inventory item ID.
   * Returns up to limit items (default 12) that share at least one tag.
   */
  async getSimilarInventoryItems(
    inventoryItemId: string,
    limit = 12
  ): Promise<InventoryItem[]> {
    const tagQuery = `
      query GetItemTags($id: uuid!) {
        business_inventory_by_pk(id: $id) {
          item_id
          item {
            export_available
            is_cooked_food
            item_sub_category {
              item_category {
                name
              }
            }
            item_tags {
              tag_id
            }
          }
        }
      }
    `;
    try {
      const tagResult = await this.hasuraSystemService.executeQuery(tagQuery, {
        id: inventoryItemId,
      });
      const row = tagResult.business_inventory_by_pk;
      if (!row?.item?.item_tags?.length) {
        return [];
      }
      const tagIds = row.item.item_tags.map((it: any) => it.tag_id);
      const seedExport = row.item.export_available === true;
      // Cooked food lives only in the Food section: a Shop item's similar items never
      // include cooked dishes (2026-12-16). Food seeds keep the previous behaviour.
      const seedFood =
        row.item.is_cooked_food === true ||
        row.item.item_sub_category?.item_category?.name === FOOD_CATEGORY_NAME;
      const itemId = row.item_id;

      const similarQuery = `
        query GetSimilarInventoryItems($where: business_inventory_bool_exp!, $limit: Int!) {
          business_inventory(where: $where, limit: $limit, order_by: { created_at: desc }) {
            id
            business_location_id
            item_id
            computed_available_quantity
            selling_price
            commission_bps
            legacy_client_price
            legacy_commission_bps
            is_active
            created_at
            updated_at
            item {
              id
              name
              description
              price
              currency
              weight
              weight_unit
              dimensions
              item_sub_category_id
              sku
              likes_count
              brand { id name }
              model
              color
              is_fragile
              is_perishable
              is_used
              requires_special_handling
              max_delivery_distance
              estimated_delivery_time
              preparation_minutes
              min_order_quantity
              max_order_quantity
              is_active
              created_at
              updated_at
              item_sub_category {
                id
                name
                google_product_category
                fb_product_category
                google_product_category_row {
                  id
                  name_en
                  name_fr
                }
                fb_product_category_row {
                  id
                  name_en
                  name_fr
                }
                item_category { id name }
              }
              item_images(order_by: { display_order: asc }) {
                id
                image_url
                image_type
                alt_text
                caption
                display_order
                thumbnail
                thumbnail_status
                display_url
              }
              item_tags {
                tag { id name }
              }
            }
            business_location {
              id
              business_id
              name
              location_type
              is_primary
              logo_url
              pay_at_confirm
              commission_pricing_mode
              mobile_payment_phone { is_verified }
              business { id name is_verified can_accept_orders is_storefront_visible }
              address {
                id
                address_line_1
                address_line_2
                city
                state
                postal_code
                country
              }
            }
          }
        }
      `;
      const where = {
        _and: [
          { id: { _neq: inventoryItemId } },
          { item_id: { _neq: itemId } },
          { is_active: { _eq: true } },
          { item_variant_id: { _is_null: true } },
          sellableParentStockWhere,
          {
            business_location: {
              is_active: { _eq: true },
              business: { is_storefront_visible: { _eq: true } },
            },
          },
          {
            item: {
              export_available: { _eq: seedExport },
              item_tags: {
                tag_id: { _in: tagIds },
              },
            },
          },
          ...(seedFood ? [] : [this.excludeCookedFood()]),
        ],
      };
      const similarResult = await this.hasuraSystemService.executeQuery(
        similarQuery,
        { where, limit }
      );
      const rawItems = similarResult.business_inventory || [];
      const items: InventoryItem[] = rawItems.map((inv: any) =>
        this.mapItemTagsToTags(inv)
      );
      const itemsWithPayments = await this.attachPaymentsEnabledToItemsAsync(
        items
      );
      const ids = itemsWithPayments.map((i) => i.id);
      const viewsMap = await this.getViewCountsByInventoryIds(ids);
      const dealsMap = await this.getActiveDealsByInventoryIds(ids);

      const mapped = itemsWithPayments.map((item) => {
        const viewsCount = viewsMap[item.id] ?? 0;
        const deal = dealsMap[item.id];
        const originalPrice = item.selling_price;
        if (!deal) {
          return {
            ...item,
            viewsCount,
            hasActiveDeal: false,
            original_price: originalPrice,
            discounted_price: originalPrice,
            deal_end_at: undefined,
          };
        }
        const discounted = this.applyDealPrice(
          originalPrice,
          deal.discount_type,
          deal.discount_value
        );
        return {
          ...item,
          viewsCount,
          hasActiveDeal: true,
          original_price: originalPrice,
          discounted_price: discounted,
          deal_discount_type: deal.discount_type,
          deal_discount_value: deal.discount_value,
          deal_end_at: deal.end_at,
        };
      });
      return this.attachLikeState(mapped);
    } catch (error: any) {
      this.logger.error(
        `Failed to fetch similar items for ${inventoryItemId}:`,
        error
      );
      return [];
    }
  }

  /**
   * "From {country}": export items with at least one destination whose home listing is in
   * `origin` (omit for every origin). Viewer market is deliberately not applied.
   */
  private exportOriginItemFilter(origin?: string): Record<string, unknown> {
    const itemFilter = {
      item: {
        export_available: { _eq: true },
        export_markets: { country_code: { _is_null: false } },
      },
    };
    if (!origin) return itemFilter;
    return {
      _and: [
        itemFilter,
        { business_location: { address: { country: { _eq: origin } } } },
      ],
    };
  }

  /**
   * Origin picker: countries with at least one live export item, with item, business and
   * destination counts. Same visibility rules as the export list (approved, active, visible
   * storefront, sellable stock).
   */
  async getExportOrigins(): Promise<ExportOriginSummary[]> {
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: false,
      export_only: true,
      exportAnyOrigin: true,
    });
    if ('unsupported' in built) return [];
    const res = await this.hasuraSystemService.executeQuery(
      EXPORT_ORIGIN_ROWS_GQL,
      { where: built.where, limit: EXPORT_ORIGIN_ROWS_MAX }
    );
    return summarizeExportOrigins(res?.business_inventory ?? []);
  }

  /** Export destinations are active countries even when local delivery is off.
   * Seller location must be outside the destination country (exports INTO a
   * market never include local sellers). */
  private exportMarketItemFilter(code: string): Record<string, unknown> {
    return {
      item: {
        export_available: { _eq: true },
        export_markets: { country_code: { _eq: code } },
      },
      business_location: {
        address: { country: { _neq: code } },
      },
    };
  }

  private async exportSearchWhenLocalUnsupported(
    includeExportInSearch: boolean,
    countryCode?: string
  ): Promise<Record<string, unknown> | null> {
    const code = countryCode?.trim().toUpperCase();
    if (!includeExportInSearch || !code) return null;
    if (!(await this.validateExportMarket(code))) return null;
    return this.exportMarketItemFilter(code);
  }

  private async validateExportMarket(countryCode: string): Promise<boolean> {
    return this.countryStateExists(
      {
        service_status: { _eq: 'active' },
        country_code: { _eq: countryCode },
      },
      'ValidateExportMarket'
    );
  }

  /** Active country with delivery on. Export-only markets fail this check. */
  private async validateLocationSupport(
    countryCode?: string,
    state?: string
  ): Promise<boolean> {
    return this.countryStateExists(
      {
        service_status: { _eq: 'active' },
        delivery_enabled: { _eq: true },
        ...(countryCode && { country_code: { _eq: countryCode } }),
        ...(state && { state_name: { _eq: state } }),
      },
      'ValidateLocationSupport'
    );
  }

  private async countryStateExists(
    where: Record<string, unknown>,
    queryName: string
  ): Promise<boolean> {
    try {
      const response = await this.hasuraSystemService.executeQuery(
        `query ${queryName}($where: supported_country_states_bool_exp!) {
          supported_country_states(where: $where, limit: 1) { id }
        }`,
        { where }
      );
      return (response.supported_country_states || []).length > 0;
    } catch (error) {
      this.logger.error(`Failed ${queryName}:`, error);
      return false;
    }
  }

  private async getViewCountsByInventoryIds(
    inventoryItemIds: string[]
  ): Promise<Record<string, number>> {
    if (!inventoryItemIds.length) {
      return {};
    }

    const query = `
      query GetItemViewEvents($inventoryItemIds: [uuid!]!) {
        item_view_events(
          where: {
            inventory_item_id: { _in: $inventoryItemIds }
          }
        ) {
          inventory_item_id
          viewer_type
          viewer_id
        }
      }
    `;

    try {
      const response = await this.hasuraSystemService.executeQuery(query, {
        inventoryItemIds,
      });

      const events =
        (response.item_view_events as Array<{
          inventory_item_id: string;
          viewer_type: string;
          viewer_id: string;
        }>) ?? [];

      const uniqueViewers: Record<string, Set<string>> = {};

      events.forEach((event) => {
        const key = `${event.viewer_type}:${event.viewer_id}`;
        if (!uniqueViewers[event.inventory_item_id]) {
          uniqueViewers[event.inventory_item_id] = new Set<string>();
        }
        uniqueViewers[event.inventory_item_id].add(key);
      });

      const result: Record<string, number> = {};
      Object.keys(uniqueViewers).forEach((inventoryId) => {
        result[inventoryId] = uniqueViewers[inventoryId].size;
      });

      return result;
    } catch (error) {
      this.logger.error('Failed to fetch item view counts:', error);
      return {};
    }
  }

  private async getActiveDealsByInventoryIds(
    inventoryItemIds: string[]
  ): Promise<
    Record<
      string,
      {
        discount_type: 'percentage' | 'fixed';
        discount_value: number;
        end_at: string;
      }
    >
  > {
    if (!inventoryItemIds.length) {
      return {};
    }

    const now = new Date().toISOString();

    const query = `
      query GetActiveItemDeals($inventoryItemIds: [uuid!]!, $now: timestamptz!) {
        item_deals(
          where: {
            inventory_item_id: { _in: $inventoryItemIds }
            is_active: { _eq: true }
            start_at: { _lte: $now }
            end_at: { _gte: $now }
          }
        ) {
          inventory_item_id
          discount_type
          discount_value
          end_at
        }
      }
    `;

    try {
      const response = await this.hasuraSystemService.executeQuery(query, {
        inventoryItemIds,
        now,
      });

      const deals =
        (response.item_deals as Array<{
          inventory_item_id: string;
          discount_type: 'percentage' | 'fixed';
          discount_value: number;
          end_at: string;
        }>) ?? [];

      const result: Record<
        string,
        {
          discount_type: 'percentage' | 'fixed';
          discount_value: number;
          end_at: string;
        }
      > = {};

      deals.forEach((deal) => {
        if (!result[deal.inventory_item_id]) {
          result[deal.inventory_item_id] = {
            discount_type: deal.discount_type,
            discount_value: deal.discount_value,
            end_at: deal.end_at,
          };
        }
      });

      return result;
    } catch (error) {
      this.logger.error('Failed to fetch item deals:', error);
      return {};
    }
  }

  private applyDealPrice(
    basePrice: number,
    discountType: string,
    discountValue: number
  ): number {
    if (discountType === 'percentage') {
      const factor = 1 - discountValue / 100;
      const value = basePrice * factor;
      return value > 0 ? value : 0;
    }

    if (discountType === 'fixed') {
      const value = basePrice - discountValue;
      return value > 0 ? value : 0;
    }

    return basePrice;
  }

  private clampInventoryListLimit(limit?: number): number {
    if (limit == null || !Number.isFinite(limit) || limit < 1) {
      return INVENTORY_LIST_DEFAULT_LIMIT;
    }
    return Math.min(Math.trunc(limit), INVENTORY_LIST_MAX_LIMIT);
  }

  /**
   * Batch-fetch rating aggregates for items and attach avg_rating, rating_count.
   */
  private async attachRatingAggregates(
    items: InventoryItem[]
  ): Promise<InventoryItem[]> {
    const itemIds = Array.from(
      new Set(items.map((i) => i.item?.id).filter(Boolean) as string[])
    );
    if (itemIds.length === 0) return items;

    const query = `
      query GetRatingAggregatesForItems($entityType: String!, $entityIds: [uuid!]!) {
        rating_aggregates(where: { entity_type: { _eq: $entityType }, entity_id: { _in: $entityIds } }) {
          entity_id
          average_rating
          total_ratings
        }
      }
    `;
    try {
      const response = await this.hasuraSystemService.executeQuery(query, {
        entityType: 'item',
        entityIds: itemIds,
      });
      const aggregates = (response.rating_aggregates as Array<{
        entity_id: string;
        average_rating: string | number;
        total_ratings: number;
      }>) ?? [];
      const ratingByItemId: Record<
        string,
        { avg_rating: number; rating_count: number }
      > = {};
      aggregates.forEach((row) => {
        const avg =
          typeof row.average_rating === 'string'
            ? parseFloat(row.average_rating)
            : Number(row.average_rating);
        ratingByItemId[row.entity_id] = {
          avg_rating: Number.isFinite(avg) ? avg : 0,
          rating_count: row.total_ratings ?? 0,
        };
      });

      return items.map((item) => {
        const itemId = item.item?.id;
        const rating = itemId ? ratingByItemId[itemId] : null;
        return {
          ...item,
          avg_rating: rating?.avg_rating ?? null,
          rating_count: rating?.rating_count ?? null,
        };
      });
    } catch (error: any) {
      this.logger.warn(
        `Rating aggregates skipped: ${error?.message ?? String(error)}`
      );
      return items;
    }
  }

  private static readonly RELEVANCE_WEIGHT_ORDERED_INVENTORY = 500;
  private static readonly RELEVANCE_WEIGHT_ORDERED_ITEM = 100;
  private static readonly RELEVANCE_WEIGHT_ORDERED_BRAND = 30;
  private static readonly RELEVANCE_WEIGHT_ORDERED_CATEGORY = 20;
  private static readonly RELEVANCE_WEIGHT_DEAL = 5;
  private static readonly RELEVANCE_DISTANCE_MAX_BOOST = 50;
  private static readonly RELEVANCE_WEIGHT_PROMOTED = 800;
  private static readonly RELEVANCE_WEIGHT_PROMOTED_SPONSORED = 1000;

  private computeRelevanceScore(
    item: InventoryItem,
    orderedInventoryIds: Set<string>,
    orderedItemIds: Set<string>,
    orderedBrandIds: Set<string>,
    orderedCategoryIds: Set<number>,
    nowMs: number
  ): number {
    const viewsCount = item.viewsCount ?? 0;
    let score = 1 + viewsCount;

    if (item.id && orderedInventoryIds.has(item.id)) {
      score += InventoryItemsService.RELEVANCE_WEIGHT_ORDERED_INVENTORY;
    }
    if (item.item_id && orderedItemIds.has(item.item_id)) {
      score += InventoryItemsService.RELEVANCE_WEIGHT_ORDERED_ITEM;
    }
    const brandId = item.item?.brand?.id;
    if (brandId && orderedBrandIds.has(brandId)) {
      score += InventoryItemsService.RELEVANCE_WEIGHT_ORDERED_BRAND;
    }
    const categoryId = item.item?.item_sub_category?.item_category?.id;
    if (
      categoryId !== undefined &&
      orderedCategoryIds.has(categoryId)
    ) {
      score += InventoryItemsService.RELEVANCE_WEIGHT_ORDERED_CATEGORY;
    }
    if (item.hasActiveDeal) {
      score += InventoryItemsService.RELEVANCE_WEIGHT_DEAL;
    }
    if (isPromotionActiveAt(item.promotion, nowMs)) {
      const sponsored = item.promotion?.sponsored === true;
      score += sponsored
        ? InventoryItemsService.RELEVANCE_WEIGHT_PROMOTED_SPONSORED
        : InventoryItemsService.RELEVANCE_WEIGHT_PROMOTED;
    }
    const dist = item.distance_value;
    if (dist != null && Number.isFinite(dist)) {
      score += Math.max(
        0,
        InventoryItemsService.RELEVANCE_DISTANCE_MAX_BOOST - dist / 1000
      );
    }
    const tier = (item.business_location as any)?.business?.reliability_tier as
      | string
      | undefined;
    if (tier === 'demote' || tier === 'restrict' || tier === 'suspend') {
      score *= 0.5;
    }
    // Restrict tier: treat items as closer-only by penalizing far listings harder.
    if (tier === 'restrict' && dist != null && Number.isFinite(dist)) {
      const maxM = (item.item?.max_delivery_distance || 0) * 1000 * 0.5;
      if (maxM > 0 && dist > maxM) {
        score *= 0.25;
      }
    }
    return score;
  }

  private async getRelevanceSignalsFromPastOrders(
    clientId: string | null
  ): Promise<{
    orderedInventoryIds: Set<string>;
    orderedItemIds: Set<string>;
    orderedBrandIds: Set<string>;
    orderedCategoryIds: Set<number>;
  }> {
    const empty = {
      orderedInventoryIds: new Set<string>(),
      orderedItemIds: new Set<string>(),
      orderedBrandIds: new Set<string>(),
      orderedCategoryIds: new Set<number>(),
    };
    if (!clientId) return empty;

    const query = `
      query GetPastOrderSignals($clientId: uuid!, $status: order_status!) {
        orders(
          where: { client_id: { _eq: $clientId }, current_status: { _eq: $status } }
          order_by: { created_at: desc }
          limit: 200
        ) {
          order_items {
            business_inventory_id
            business_inventory {
              item_id
              item {
                brand { id }
                item_sub_category { item_category { id } }
              }
            }
          }
        }
      }
    `;
    try {
      const response = await this.hasuraSystemService.executeQuery(query, {
        clientId,
        status: 'complete',
      });
      const orders = (response.orders as Array<{
        order_items: Array<{
          business_inventory_id: string;
          business_inventory: {
            item_id: string;
            item?: {
              brand?: { id: string };
              item_sub_category?: { item_category?: { id: number } };
            };
          };
        }>;
      }>) ?? [];

      const orderedInventoryIds = new Set<string>();
      const orderedItemIds = new Set<string>();
      const orderedBrandIds = new Set<string>();
      const orderedCategoryIds = new Set<number>();

      orders.forEach((order) => {
        (order.order_items || []).forEach((oi) => {
          if (oi.business_inventory_id) {
            orderedInventoryIds.add(oi.business_inventory_id);
          }
          const inv = oi.business_inventory;
          if (inv?.item_id) orderedItemIds.add(inv.item_id);
          const brandId = inv?.item?.brand?.id;
          if (brandId) orderedBrandIds.add(brandId);
          const catId = inv?.item?.item_sub_category?.item_category?.id;
          if (catId !== undefined) orderedCategoryIds.add(catId);
        });
      });

      return {
        orderedInventoryIds,
        orderedItemIds,
        orderedBrandIds,
        orderedCategoryIds,
      };
    } catch (error: any) {
      this.logger.warn(
        `Past order signals skipped: ${error?.message ?? String(error)}`
      );
      return empty;
    }
  }

  /**
   * Apply sort (or filter+sort for deals) based on sort mode.
   */
  private async applySortByMode(
    items: InventoryItem[],
    sort: InventorySortMode,
    clientId: string | null,
    preloadedRelevanceSignals?: Awaited<
      ReturnType<InventoryItemsService['getRelevanceSignalsFromPastOrders']>
    >
  ): Promise<InventoryItem[]> {
    switch (sort) {
      case 'relevance': {
        const signals =
          preloadedRelevanceSignals !== undefined
            ? preloadedRelevanceSignals
            : await this.getRelevanceSignalsFromPastOrders(clientId);
        return this.applyRelevanceSortWithSignals(items, signals);
      }
      case 'fastest': {
        const sorted = [...items];
        sorted.sort((a, b) => {
          const aVal = a.distance_value ?? Infinity;
          const bVal = b.distance_value ?? Infinity;
          if (aVal !== bVal) return aVal - bVal;
          return (
            new Date(b.created_at).getTime() -
            new Date(a.created_at).getTime()
          );
        });
        return sorted;
      }
      case 'cheapest': {
        const sorted = [...items];
        // buyerSortPrice walks and prices the whole row. Do it once per row, not on every comparison.
        const prices = new Map<InventoryItem, number>();
        for (const item of sorted) prices.set(item, buyerSortPrice(item));
        sorted.sort((a, b) => {
          const aPrice = prices.get(a) ?? Number.POSITIVE_INFINITY;
          const bPrice = prices.get(b) ?? Number.POSITIVE_INFINITY;
          if (aPrice !== bPrice) return aPrice - bPrice;
          const aDist = a.distance_value ?? Infinity;
          const bDist = b.distance_value ?? Infinity;
          if (aDist !== bDist) return aDist - bDist;
          return (
            new Date(b.created_at).getTime() -
            new Date(a.created_at).getTime()
          );
        });
        return sorted;
      }
      case 'top_rated': {
        const sorted = [...items];
        sorted.sort((a, b) => {
          const aAvg = a.avg_rating ?? 0;
          const bAvg = b.avg_rating ?? 0;
          if (bAvg !== aAvg) return bAvg - aAvg;
          const aCount = a.rating_count ?? 0;
          const bCount = b.rating_count ?? 0;
          if (bCount !== aCount) return bCount - aCount;
          return (
            new Date(b.created_at).getTime() -
            new Date(a.created_at).getTime()
          );
        });
        return sorted;
      }
      case 'deals': {
        const withDeals = items.filter((i) => i.hasActiveDeal === true);
        withDeals.sort((a, b) => {
          const aOrig = a.original_price ?? a.selling_price;
          const bOrig = b.original_price ?? b.selling_price;
          const aDisc = a.discounted_price ?? a.selling_price;
          const bDisc = b.discounted_price ?? b.selling_price;
          const aPct = aOrig > 0 ? ((aOrig - aDisc) / aOrig) * 100 : 0;
          const bPct = bOrig > 0 ? ((bOrig - bDisc) / bOrig) * 100 : 0;
          if (bPct !== aPct) return bPct - aPct;
          return (
            new Date(b.created_at).getTime() -
            new Date(a.created_at).getTime()
          );
        });
        return withDeals;
      }
      default:
        return items;
    }
  }

  private applyRelevanceSortWithSignals(
    items: InventoryItem[],
    signals: Awaited<
      ReturnType<InventoryItemsService['getRelevanceSignalsFromPastOrders']>
    >
  ): InventoryItem[] {
    const sorted = [...items];
    const nowMs = Date.now();
    sorted.sort((a, b) => {
      const scoreA = this.computeRelevanceScore(
        a,
        signals.orderedInventoryIds,
        signals.orderedItemIds,
        signals.orderedBrandIds,
        signals.orderedCategoryIds,
        nowMs
      );
      const scoreB = this.computeRelevanceScore(
        b,
        signals.orderedInventoryIds,
        signals.orderedItemIds,
        signals.orderedBrandIds,
        signals.orderedCategoryIds,
        nowMs
      );
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }
      return (
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
    return sorted;
  }

  /** After a list response: maybe compare it with the index in the background. Never throws. */
  shadowCompareCatalog(query: GetInventoryItemsQuery, served: PaginatedInventoryItems, servedMs: number): void {
    try {
      if (!this.catalogIndex?.wantsShadow({ query, country: query.country_code, state: query.state, page: served.page, limit: served.limit, discovery: query.discovery })) return;
      // ClientPriceInterceptor mutates the response in place right after this returns.
      const snapshot: PaginatedInventoryItems = JSON.parse(JSON.stringify(served));
      void this.catalogIndex.runShadow(() => this.catalogCompareTarget(query), snapshot, servedMs);
    } catch {
      // Shadow comparison must never affect a served response.
    }
  }

  /** Offline parity harness: both paths for one request, on any market. Null when not covered. */
  async compareCatalogPaths(query: GetInventoryItemsQuery, options: { walk?: boolean } = {}) {
    const target = await this.catalogCompareTarget(query);
    if (!target || !this.catalogIndex) return null;
    return options.walk ? compareWalk(target, this.catalogIndex) : comparePage(target, this.catalogIndex);
  }

  /** Offline parity harness: effect of the retuned Recommended score on one request. */
  async catalogRetuneReport(query: GetInventoryItemsQuery, candidates: InventoryItem[]) {
    const target = await this.catalogCompareTarget({ ...query, discovery: { sort: 'recommended' } });
    return target && this.catalogIndex ? retuneReport(target, this.catalogIndex, candidates) : null;
  }

  /** Offline parity harness: effect of photo quality on one unlocated request. */
  async catalogPhotoReport(query: GetInventoryItemsQuery, candidates: InventoryItem[]) {
    const target = await this.catalogCompareTarget({ ...query, discovery: { sort: 'recommended' } });
    return target && this.catalogIndex ? photoReport(target, this.catalogIndex, candidates) : null;
  }

  /** Offline parity harness: every listing the original path considers for a request. */
  async catalogCompareCandidates(query: GetInventoryItemsQuery): Promise<InventoryItem[]> {
    const target = await this.catalogCompareTarget(query);
    return target ? (await target.legacy()).ranking.candidates : [];
  }

  /** Offline parity harness: times each path directly, whichever serves traffic. */
  async timeCatalogPaths(query: GetInventoryItemsQuery): Promise<{ oldMs: number; newMs: number } | null> {
    const target = await this.catalogCompareTarget(query);
    if (!target?.legacyPage) return null;
    let t = Date.now();
    await target.legacyPage();
    const oldMs = Date.now() - t;
    t = Date.now();
    await target.indexed(target.sort);
    return { oldMs, newMs: Date.now() - t };
  }

  private async catalogCompareTarget(query: GetInventoryItemsQuery): Promise<CompareTarget | null> {
    const index = this.catalogIndex;
    if (!index) return null;
    const page = query.page ?? 1;
    const limit = this.clampInventoryListLimit(query.limit);
    const { country_code, state, clientId } = await this.resolveInventoryListGeo(query);
    const sort = index.comparableSort({ query, country: country_code, state, page, limit, discovery: query.discovery });
    if (!sort) return null;
    // Mirrors the browse arguments of getInventoryItems.
    const built = await this.buildInventoryCatalogWhere({
      is_active: true,
      include_unavailable: query.include_unavailable ?? false,
      category: query.category,
      subcategory: query.subcategory,
      location_name: query.location_name,
      business_name: query.business_name,
      brand: query.brand,
      min_price: query.min_price,
      max_price: query.max_price,
      currency: query.currency,
      business_location_id: query.business_location_id,
      business_id: query.business_id,
      country_code,
      state,
      collection: query.collection,
      food_only: false,
      requireCanAcceptOrders: sort === 'deals' || sort === 'top_rated',
      ownerPreview: false,
      export_only: false,
      includeExportListings: false,
      includeExportInSearch: false,
    });
    if ('unsupported' in built) return null;
    const classic = isClassicSort(sort) ? sort : null;
    const mode: InventorySortMode = classic ? legacyModeOf(classic) : 'relevance';
    const discovery: { sort: DiscoverySort } | undefined = !classic ? { sort: sort as DiscoverySort }
      : classic === 'relevance_stock' ? { sort: 'relevance' } : undefined;
    const params = {
      where: built.where, storeWhere: null, includeStoreMatches: false, page, limit,
      sort: mode, food_only: false, clientId, country_code, state, query,
      discovery, legacyOnly: true,
    };
    return {
      country: country_code as string, sort, page, limit,
      legacyPage: () => this.assembleInventoryListPage(params),
      indexed: async (indexSort) => {
        const compare: { sort: string; args?: CatalogPageArgs } = { sort: indexSort };
        const response = await this.assembleIndexedListPage(params, sort, compare);
        return { response, args: compare.args! };
      },
      // Keeps the full ranking, which the served path discards.
      legacy: async () => {
        const total = await this.countDistinctCatalogItemIds(params.where);
        const raw = total ? await this.fetchAllCatalogInventoryRows(params.where) : [];
        const mapped = await this.attachPaymentsEnabledToItemsAsync(raw.map((r) => this.mapItemTagsToTags(r)));
        const ids = mapped.map((i) => i.id);
        const [views, deals, signals, origin, popularity] = await Promise.all([
          this.getViewCountsByInventoryIds(ids),
          this.getActiveDealsByInventoryIds(ids),
          this.getRelevanceSignalsFromPastOrders(clientId),
          this.resolveTopLocationsOrigin(query),
          sort === 'popular' ? this.discoverySignals?.getPopularity(country_code) : undefined,
        ]);
        const region = origin ? await this.resolveShopperRegion(query) : null;
        const candidates = await this.attachRatingAggregates(
          this.applyHaversineDistanceForRanking(mapped.map((i) => this.attachDealAndViews(i, views, deals)), origin, region)
        );
        if (classic) {
          const at = Date.now();
          const rel = (i: InventoryItem) => this.computeRelevanceScore(i, signals.orderedInventoryIds, signals.orderedItemIds, signals.orderedBrandIds, signals.orderedCategoryIds, at);
          const ordered = this.attachFoodAvailability(discovery
            ? await this.rankForDiscovery({ items: candidates, mode: 'relevance', clientId, relevanceSignals: signals, country: country_code })
            : await this.applySortByMode(await this.pickBestListingPerItem(candidates, mode, clientId, signals), mode, clientId, signals));
          const count = classic === 'deals' ? new Set(ordered.map((i) => i.item_id)).size : total;
          const part = await this.attachLikeState(ordered.slice((page - 1) * limit, page * limit));
          const shape: PaginatedInventoryItems = total === 0
            ? { items: [], total: 0, page, limit, totalPages: 0 }
            : {
                items: discovery ? part.map((i) => ({ ...i, ...trustSignals(i, at) })) : part,
                total: count, page, limit, totalPages: Math.ceil(count / limit),
                ...(discovery && { discovery: { sort: discovery.sort, sort_control: sortControlState(count) } }),
                matched_stores: undefined,
              };
          return {
            response: shape,
            ranking: {
              total: count, candidates, ranked: ordered, repScore: rel,
              classic: (list: InventoryItem[], tie: (a: InventoryItem, b: InventoryItem) => number) =>
                rerankClassic(list, classic, classicComparator(classic, rel), tie),
            },
          };
        }
        const diversify = sort === 'recommended' && appliesStoreDiversity(query);
        const photos = sort === 'recommended' ? await this.discoverySignals?.getPhotoQuality() : undefined;
        const scored = this.attachFoodAvailability(
          await this.rankForDiscovery({ items: candidates, mode: sort as DiscoveryNewSort, clientId, relevanceSignals: signals, country: country_code, photos })
        );
        const ranked = diversify ? diversifyByStore(scored) : scored;
        const nowMs = Date.now();
        const slice = await this.attachLikeState(ranked.slice((page - 1) * limit, page * limit));
        const response: PaginatedInventoryItems = total === 0
          ? { items: [], total: 0, page, limit, totalPages: 0 }
          : {
              items: slice.map((i) => ({ ...i, ...trustSignals(i, nowMs) })),
              total, page, limit, totalPages: Math.ceil(total / limit),
              discovery: { sort: sort as DiscoveryNewSort, sort_control: sortControlState(total) },
              matched_stores: undefined,
            };
        return {
          response,
          ranking: {
            total, candidates, ranked, popularity, photos, scored: diversify ? scored : undefined,
            repScore: (i) => this.computeRelevanceScore(i, signals.orderedInventoryIds, signals.orderedItemIds, signals.orderedBrandIds, signals.orderedCategoryIds, nowMs),
          },
        };
      },
    };
  }

  /** Public rentals catalog shares the same geo rules as inventory. */
  async isCatalogLocationSupported(
    countryCode?: string,
    state?: string
  ): Promise<boolean> {
    return this.validateLocationSupport(countryCode, state);
  }

  async getActiveSupportedCountryCodes(): Promise<string[]> {
    return this.getSupportedCountryCodes();
  }

  /**
   * Get list of supported country codes from supported_country_states table
   */
  private async getSupportedCountryCodes(): Promise<string[]> {
    try {
      const query = `
        query GetSupportedCountryCodes {
          supported_country_states(
            where: { 
              service_status: { _eq: "active" },
              delivery_enabled: { _eq: true }
            },
            distinct_on: [country_code]
          ) {
            country_code
          }
        }
      `;

      const response = await this.hasuraSystemService.executeQuery(query);
      const locations = response.supported_country_states || [];

      return locations.map((loc: any) => loc.country_code);
    } catch (error) {
      this.logger.error('Failed to fetch supported country codes:', error);
      // Return empty array as fallback - this will show no items if there's an error
      return [];
    }
  }
}
