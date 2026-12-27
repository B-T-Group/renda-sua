import { Injectable } from '@nestjs/common';
import { FOOD_CATEGORY_NAME } from '../food/food.constants';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  SELLABLE_PARENT_STOCK_GQL,
  VariantInventoryService,
} from '../item-variants/variant-inventory.service';
import type { InventoryItem } from '../inventory-items/inventory-items.service';
import {
  CollectionsService,
  type CollectionSummary,
} from '../collections/collections.service';
import type { TopInventoryStoreRow } from '../inventory-items/inventory-items.service';

export interface TopInCategoryResponse {
  category_name: string;
  items: InventoryItem[];
}

export interface DealsResponse {
  items: InventoryItem[];
}

export interface EssentialsResponse {
  collections: CollectionSummary[];
}

export interface FeaturedStoreResponse {
  stores: TopInventoryStoreRow[];
}

export interface BagComplementsResponse {
  items: Array<InventoryItem & { reason_label?: string }>;
}

interface StopQueryOptions {
  country_code?: string;
  state?: string;
  origin_lat?: number;
  origin_lng?: number;
  limit?: number;
  /** Only export_available items exported to `country_code` (the /exports scope). */
  export_only?: boolean;
}

interface TopInCategoryOptions extends StopQueryOptions {
  category?: string;
  subcategory?: string;
}

interface BagComplementsOptions extends StopQueryOptions {
  inventory_item_ids: string[];
}

interface FeaturedLocationRow {
  id: string;
  name: string;
  logo_url?: string | null;
  business: {
    id: string;
    name: string;
    is_verified?: boolean | null;
    can_accept_orders?: boolean | null;
    is_storefront_visible?: boolean | null;
  };
  address?: { city?: string | null } | null;
  business_inventory_aggregate: {
    aggregate: { count: number };
  };
}

const INVENTORY_ITEM_SELECTION = `
  id
  selling_price
  commission_bps
  legacy_client_price
  legacy_commission_bps
  computed_available_quantity
  is_active
  business_location_id
  item_id
  promotion
  variant_price_overrides {
    id
    item_variant_id
    selling_price
    legacy_client_price
    legacy_commission_bps
  }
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
    is_active
    brand {
      id
      name
    }
    sku
    item_sub_category {
      id
      name
      item_category {
        id
        name
      }
    }
    item_images(order_by: { created_at: asc }, limit: 5) {
      id
      image_url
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
      is_active
    }
  }
  business_location {
    id
    name
    commission_pricing_mode
    address {
      id
      city
    }
    business {
      id
      name
      is_verified
      can_accept_orders
    }
  }
`;

@Injectable()
export class CatalogStopsService {
  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly collectionsService: CollectionsService,
    private readonly variantInventory: VariantInventoryService
  ) {}

  /**
   * Get top items in category (reuses inventory item shape from GET /inventory-items).
   */
  async getTopInCategory(
    options: TopInCategoryOptions
  ): Promise<TopInCategoryResponse> {
    const limit = Math.min(options.limit ?? 8, 20);
    const { category, subcategory } = options;
    const exportScope = this.exportItemScope(options);
    if (!exportScope) {
      return { category_name: category || subcategory || 'All', items: [] };
    }
    const itemWhere = {
      ...this.buildItemWhere(category, subcategory),
      ...exportScope.item,
    };
    const locationWhere = this.buildLocationWhere(options);

    const query = `
      query GetTopInCategory(
        $itemWhere: items_bool_exp!
        $locationWhere: business_locations_bool_exp!
        $limit: Int!
      ) {
        business_inventory(
          where: {
            is_active: { _eq: true }
            item_variant_id: { _is_null: true }
            ${SELLABLE_PARENT_STOCK_GQL}
            item: $itemWhere
            business_location: $locationWhere
          }
          limit: $limit
        ) {
          ${INVENTORY_ITEM_SELECTION}
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      limit,
      itemWhere,
      locationWhere,
    });
    const listings = (result.business_inventory || []) as InventoryItem[];
    await this.variantInventory.attachAvailableQuantities(listings);
    const categoryName = this.resolveCategoryName(
      listings,
      category,
      subcategory
    );
    const enriched = await this.enrichWithRatings(listings);
    this.sortByRatingThenViews(enriched);

    return {
      category_name: categoryName,
      items: enriched.slice(0, limit),
    };
  }

  /**
   * Get deals (only deal-active rows, same inventory item shape).
   */
  async getDeals(options: StopQueryOptions): Promise<DealsResponse> {
    const limit = Math.min(options.limit ?? 8, 20);
    const now = new Date().toISOString();
    const exportScope = this.exportItemScope(options);
    if (!exportScope) return { items: [] };
    const locationWhere = this.buildLocationWhere(options);

    const query = `
      query GetActiveDeals(
        $now: timestamptz!
        $itemExportScope: items_bool_exp!
        $locationWhere: business_locations_bool_exp!
        $limit: Int!
      ) {
        item_deals(
          where: {
            is_active: { _eq: true }
            start_at: { _lte: $now }
            end_at: { _gte: $now }
            business_inventory: {
              is_active: { _eq: true }
              item_variant_id: { _is_null: true }
              ${SELLABLE_PARENT_STOCK_GQL}
              item: {
                _and: [
                  { is_active: { _eq: true }, moderation_status: { _eq: "approved" } }
                  $itemExportScope
                ]
              }
              business_location: $locationWhere
            }
          }
          limit: $limit
          order_by: { start_at: desc }
        ) {
          id
          discount_type
          discount_value
          start_at
          end_at
          business_inventory {
            ${INVENTORY_ITEM_SELECTION}
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      now,
      limit,
      itemExportScope: exportScope.item,
      locationWhere,
    });
    const deals = (result.item_deals || []) as Array<{
      discount_type: 'percentage' | 'fixed';
      discount_value: number;
      end_at: string;
      business_inventory: InventoryItem;
    }>;

    const listings = deals.map((deal) => deal.business_inventory);
    await this.variantInventory.attachAvailableQuantities(listings);
    return { items: deals.map((deal) => this.mapDealItem(deal)) };
  }

  /**
   * Featured/essentials collections with in-area listings.
   * Reuses CollectionsService (preview images + min 4 listings filter).
   */
  async getEssentials(options: StopQueryOptions): Promise<EssentialsResponse> {
    const limit = Math.min(options.limit ?? 8, 20);
    const collections = await this.collectionsService.listCollections({
      featured: true,
      country_code: options.country_code,
      state: options.state,
      origin_lat: options.origin_lat,
      origin_lng: options.origin_lng,
    });
    return { collections: collections.slice(0, limit) };
  }

  /**
   * Get featured stores (catalog store shape).
   */
  async getFeaturedStore(
    options: StopQueryOptions
  ): Promise<FeaturedStoreResponse> {
    const limit = Math.min(options.limit ?? 1, 5);
    const locationWhere = this.buildLocationWhere(options, {
      business_inventory_aggregate: {
        count: { predicate: { _gt: 0 } },
      },
    });

    const query = `
      query GetFeaturedStores(
        $locationWhere: business_locations_bool_exp!
        $limit: Int!
      ) {
        business_locations(
          where: $locationWhere
          limit: $limit
          order_by: { created_at: desc }
        ) {
          id
          name
          logo_url
          business {
            id
            name
            is_verified
            can_accept_orders
            is_storefront_visible
          }
          address {
            city
          }
          business_inventory_aggregate(
            where: {
              is_active: { _eq: true }
              item_variant_id: { _is_null: true }
              ${SELLABLE_PARENT_STOCK_GQL}
              item: {
                moderation_status: { _eq: "approved" }
                ${SHOP_ITEM_GQL}
              }
            }
          ) {
            aggregate {
              count
            }
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      limit,
      locationWhere,
    });
    const locations = (result.business_locations || []) as FeaturedLocationRow[];
    return { stores: locations.map((loc) => this.mapFeaturedStore(loc)) };
  }

  /**
   * Get bag complements (if weak BE signal, return empty array).
   */
  async getBagComplements(
    options: BagComplementsOptions
  ): Promise<BagComplementsResponse> {
    if (!options.inventory_item_ids.length) {
      return { items: [] };
    }

    const limit = Math.min(options.limit ?? 6, 12);
    const categoryIds = await this.getCartCategoryIds(
      options.inventory_item_ids
    );
    if (!categoryIds.length) {
      return { items: [] };
    }

    const locationWhere = this.buildLocationWhere(options);
    const complementQuery = `
      query GetComplementItems(
        $categoryIds: [Int!]!
        $excludeIds: [uuid!]!
        $locationWhere: business_locations_bool_exp!
        $limit: Int!
      ) {
        business_inventory(
          where: {
            is_active: { _eq: true }
            item_variant_id: { _is_null: true }
            ${SELLABLE_PARENT_STOCK_GQL}
            id: { _nin: $excludeIds }
            item: {
              is_active: { _eq: true }
              moderation_status: { _eq: "approved" }
              item_sub_category: {
                item_category_id: { _in: $categoryIds }
              }
              ${SHOP_ITEM_GQL}
            }
            business_location: $locationWhere
          }
          limit: $limit
        ) {
          ${INVENTORY_ITEM_SELECTION}
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(
      complementQuery,
      {
        categoryIds,
        excludeIds: options.inventory_item_ids,
        locationWhere,
        limit,
      }
    );
    const listings = (result.business_inventory || []) as InventoryItem[];
    await this.variantInventory.attachAvailableQuantities(listings);
    const items = listings.map((item) => ({
      ...item,
      reason_label: 'Popular in same category',
    }));

    return { items };
  }

  private buildItemWhere(
    category?: string,
    subcategory?: string
  ): Record<string, unknown> {
    const itemWhere: Record<string, unknown> = {
      is_active: { _eq: true },
      // F-M7: only moderated (approved) items may surface in catalog modules
      moderation_status: { _eq: 'approved' },
    };
    if (subcategory?.trim()) {
      itemWhere.item_sub_category = { name: { _eq: subcategory.trim() } };
    } else if (category?.trim()) {
      itemWhere.item_sub_category = {
        item_category: { name: { _ilike: `%${category.trim()}%` } },
      };
    }
    return itemWhere;
  }

  /**
   * Country/state live on addresses, storefront visibility on businesses.
   * business_locations has neither country_code nor storefront_visible.
   */
  private buildLocationWhere(
    options: StopQueryOptions,
    extras: Record<string, unknown> = {}
  ): Record<string, unknown> {
    const country = options.country_code?.trim();
    const state = options.state?.trim();
    // Export listings sit in the seller's country; the viewer market is matched on export_markets.
    const address: Record<string, unknown> = options.export_only
      ? { country: { _is_null: false } }
      : { country: country ? { _eq: country } : { _is_null: false } };
    if (state && !options.export_only) {
      address.state = { _eq: state };
    }
    return {
      is_active: { _eq: true },
      business: { is_storefront_visible: { _eq: true } },
      address,
      ...extras,
    };
  }

  /**
   * Item-level filter for the /exports scope. Returns `{ item: {} }` when export-only is off and
   * null when it is on without a viewer market (nothing can be exported to an unknown market).
   */
  private exportItemScope(
    options: StopQueryOptions
  ): { item: Record<string, unknown> } | null {
    if (!options.export_only) return { item: shopItemScope() };
    const code = options.country_code?.trim().toUpperCase();
    if (!code) return null;
    return {
      item: {
        export_available: { _eq: true },
        export_markets: { country_code: { _eq: code } },
      },
    };
  }

  private resolveCategoryName(
    listings: InventoryItem[],
    category?: string,
    subcategory?: string
  ): string {
    return (
      listings[0]?.item?.item_sub_category?.item_category?.name ||
      category ||
      subcategory ||
      'All'
    );
  }

  private sortByRatingThenViews(items: InventoryItem[]): void {
    items.sort((a, b) => {
      const ratingDiff = (b.avg_rating || 0) - (a.avg_rating || 0);
      if (ratingDiff !== 0) return ratingDiff;
      return (b.viewsCount || 0) - (a.viewsCount || 0);
    });
  }

  private mapDealItem(deal: {
    discount_type: 'percentage' | 'fixed';
    discount_value: number;
    end_at: string;
    business_inventory: InventoryItem;
  }): InventoryItem {
    const original = deal.business_inventory.selling_price;
    const discounted =
      deal.discount_type === 'percentage'
        ? original * (1 - deal.discount_value / 100)
        : Math.max(0, original - deal.discount_value);
    return {
      ...deal.business_inventory,
      hasActiveDeal: true,
      original_price: original,
      discounted_price: discounted,
      deal_discount_type: deal.discount_type,
      deal_discount_value: deal.discount_value,
      deal_end_at: deal.end_at,
    };
  }

  private mapFeaturedStore(loc: FeaturedLocationRow): TopInventoryStoreRow {
    return {
      business_id: loc.business.id,
      business_location_id: loc.id,
      name: loc.name,
      city: loc.address?.city || null,
      logo_url: loc.logo_url || null,
      item_count: loc.business_inventory_aggregate.aggregate.count,
      is_verified: loc.business.is_verified === true,
      can_accept_orders: loc.business.can_accept_orders === true,
      is_storefront_visible: loc.business.is_storefront_visible === true,
    };
  }

  private async getCartCategoryIds(inventoryItemIds: string[]): Promise<number[]> {
    const cartQuery = `
      query GetCartItemCategories($itemIds: [uuid!]!) {
        business_inventory(where: { id: { _in: $itemIds } }) {
          item {
            item_sub_category {
              item_category_id
            }
          }
        }
      }
    `;
    const cartResult = await this.hasuraSystemService.executeQuery(cartQuery, {
      itemIds: inventoryItemIds,
    });
    const cartItems = (cartResult.business_inventory || []) as Array<{
      item?: { item_sub_category?: { item_category_id?: number } | null } | null;
    }>;
    return [
      ...new Set(
        cartItems
          .map((row) => row.item?.item_sub_category?.item_category_id)
          .filter((id): id is number => typeof id === 'number')
      ),
    ];
  }

  private async enrichWithRatings(
    listings: InventoryItem[]
  ): Promise<InventoryItem[]> {
    const itemIds = listings.map((l) => l.item_id);
    if (!itemIds.length) return [];

    const statsQuery = `
      query GetItemStats($itemIds: [uuid!]!) {
        rating_aggregates(
          where: {
            entity_type: { _eq: "item" }
            entity_id: { _in: $itemIds }
          }
        ) {
          entity_id
          average_rating
          total_ratings
        }
      }
    `;

    const statsResult = await this.hasuraSystemService.executeQuery(statsQuery, {
      itemIds,
    });
    const ratings = (statsResult.rating_aggregates || []) as Array<{
      entity_id: string;
      average_rating: number;
      total_ratings: number;
    }>;
    const ratingMap = new Map(ratings.map((r) => [r.entity_id, r]));

    return listings.map((inv) => {
      const rating = ratingMap.get(inv.item_id);
      return {
        ...inv,
        avg_rating: rating?.average_rating ?? null,
        rating_count: rating?.total_ratings ?? null,
      };
    });
  }
}

/** Shop rails: local goods only. Food and exports have their own menus. */
const SHOP_ITEM_GQL = `
  export_available: { _eq: false }
  _not: {
    _or: [
      { is_cooked_food: { _eq: true } }
      { item_sub_category: { item_category: { name: { _eq: "${FOOD_CATEGORY_NAME}" } } } }
    ]
  }
`;

function shopItemScope(): Record<string, unknown> {
  return {
    export_available: { _eq: false },
    _not: {
      _or: [
        { is_cooked_food: { _eq: true } },
        {
          item_sub_category: {
            item_category: { name: { _eq: FOOD_CATEGORY_NAME } },
          },
        },
      ],
    },
  };
}
