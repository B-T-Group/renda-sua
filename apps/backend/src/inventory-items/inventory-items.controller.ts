import { MerchantPresenceService } from '../merchant-presence/merchant-presence.service';
import type {
  MerchantPresence,
  StorePresenceFields,
} from '../merchant-presence/merchant-presence.util';
import { catalogIndexCacheSuffix } from './catalog-index/catalog-index.rollout';
import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { ClientPriceInterceptor } from './client-price.interceptor';
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator';
import {
  buildExportOriginsCacheKey,
  buildInventoryItemsCacheKey,
  EXPORT_ORIGINS_TTL_SECONDS,
  buildStoresCacheKey,
  buildExportStoresCacheKey,
  inventoryItemsCacheTtlSeconds,
  isCatalogUserAuthenticated,
  isInventoryItemsCacheable,
  STORES_TTL_SECONDS,
} from '../catalog-cache/catalog-cache-keys';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import type {
  GetInventoryItemsQuery,
  InventoryItem,
  InventorySearchSuggestion,
  PaginatedInventoryItems,
  TopInventoryLocationRow,
  TopInventoryStoreRow,
} from './inventory-items.service';
import {
  InventoryItemsService,
  parseCatalogPriceBound,
} from './inventory-items.service';
import type { ExportOriginSummary } from './export-origins.util';
import {
  clampExportStoresWindow,
  type ExportStoresPage,
} from './export-stores.util';
import { DiscoveryRecoveryService } from './discovery/discovery-recovery.service';
import { resolveDiscoverySort } from './discovery/discovery-sort.util';
import { clusterPage } from './discovery/similar-clustering';
import {
  StoreBrowseContextService,
  type StoreBrowseContext,
} from './store-browse-context.service';

// Interface for query parameters as they come from HTTP requests (all strings)
interface GetInventoryItemsQueryParams {
  page?: string;
  limit?: string;
  search?: string;
  category?: string;
  subcategory?: string;
  location_name?: string;
  business_name?: string;
  brand?: string;
  min_price?: string;
  max_price?: string;
  currency?: string;
  is_active?: string;
  country_code?: string;
  state?: string;
  sort?: string;
  include_unavailable?: string;
  business_location_id?: string;
  business_id?: string;
  owner_preview?: string;
  origin_lat?: string;
  origin_lng?: string;
  collection?: string;
  food_only?: string;
  export_only?: string;
  origin_country?: string;
  cluster_similar?: string;
}

interface GetInventorySearchSuggestionsQueryParams
  extends Omit<GetInventoryItemsQueryParams, 'search'> {
  q?: string;
}

@ApiTags('Inventory Items')
@Controller('inventory-items')
@UseInterceptors(ClientPriceInterceptor)
export class InventoryItemsController {
  constructor(
    private readonly inventoryItemsService: InventoryItemsService,
    private readonly catalogCacheService: CatalogCacheService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly storeBrowseContextService: StoreBrowseContextService,
    @Optional()
    private readonly discoveryRecovery?: DiscoveryRecoveryService,
    @Optional()
    private readonly presence?: MerchantPresenceService
  ) {}

  /**
   * #342: with `discovery_sort_v1` on for the market, resolve the effective sort (Recommended on
   * browse, Best match on search, or the requested mode). Flag off (or any error) returns
   * undefined, which leaves the request on the original code path.
   */
  private async resolveDiscovery(
    query: GetInventoryItemsQueryParams,
    legacySort: string | undefined
  ) {
    if (!this.discoveryRecovery) return undefined;
    if (!(await this.discoveryRecovery.flagEnabled(query.country_code?.trim() || undefined))) {
      return undefined;
    }
    return resolveDiscoverySort({
      requested: query.sort,
      hasSearch: Boolean(query.search?.trim()),
      legacySort,
    });
  }

  @Public()
  @Get('top-locations')
  @ApiOperation({
    summary:
      'Nearest catalog locations when origin_lat/origin_lng is sent; otherwise ranked by item count',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Max locations to return (default 5, max 20)',
  })
  @ApiQuery({
    name: 'country_code',
    required: false,
    type: String,
    description: 'Same as inventory list (anonymous catalog scope)',
  })
  @ApiQuery({
    name: 'state',
    required: false,
    type: String,
    description: 'Optional state filter (with country_code)',
  })
  @ApiQuery({
    name: 'origin_lat',
    required: false,
    type: Number,
    description:
      'Current device latitude. Catalog distance uses these coordinates, not a saved address',
  })
  @ApiQuery({
    name: 'origin_lng',
    required: false,
    type: Number,
    description:
      'Current device longitude. Catalog distance uses these coordinates, not a saved address',
  })
  @ApiResponse({
    status: 200,
    description:
      'Locations with item counts, optional logo_url, optional distance_meters',
  })
  async getTopInventoryLocations(
    @Query('limit') limit?: string,
    @Query('country_code') country_code?: string,
    @Query('state') state?: string,
    @Query('is_active') is_active?: string,
    @Query('include_unavailable') include_unavailable?: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string
  ): Promise<{
    success: boolean;
    data: { locations: TopInventoryLocationRow[] };
    message: string;
  }> {
    const n = limit ? Math.min(parseInt(limit, 10) || 5, 20) : 5;
    const lat =
      origin_lat !== undefined ? Number.parseFloat(origin_lat) : undefined;
    const lng =
      origin_lng !== undefined ? Number.parseFloat(origin_lng) : undefined;
    const locations = await this.inventoryItemsService.getTopInventoryLocations(
      n,
      {
        country_code,
        state,
        is_active:
          is_active === 'true'
            ? true
            : is_active === 'false'
              ? false
              : undefined,
        include_unavailable:
          include_unavailable !== undefined
            ? include_unavailable === 'true'
            : undefined,
        ...(Number.isFinite(lat) && { origin_lat: lat }),
        ...(Number.isFinite(lng) && { origin_lng: lng }),
      }
    );
    return {
      success: true,
      data: { locations },
      message: 'Top locations retrieved successfully',
    };
  }

  @Public()
  @Get('export-origins')
  @ApiOperation({
    summary:
      'Countries with at least one live export item, with item, business and destination counts (Exports origin picker)',
  })
  @ApiResponse({
    status: 200,
    description:
      'data.origins: [{ country_code, item_count, business_count, destination_codes }] sorted by item_count desc',
  })
  async getExportOrigins(): Promise<{
    success: boolean;
    data: { origins: ExportOriginSummary[] };
    message: string;
  }> {
    const compute = async () => ({
      success: true,
      data: { origins: await this.inventoryItemsService.getExportOrigins() },
      message: 'Export origins retrieved successfully',
    });
    const generation = await this.catalogCacheService.getGeneration('global');
    return this.catalogCacheService.getOrCompute(
      buildExportOriginsCacheKey(generation),
      compute,
      { ttlSeconds: EXPORT_ORIGINS_TTL_SECONDS }
    );
  }

  @Public()
  @Get('stores')
  @ApiOperation({
    summary:
      'Public store directory: business locations with visible storefronts and listable inventory',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Max stores to return (default 20, max 50)',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description:
      'Filter stores by location or business name (substring, case-insensitive)',
  })
  @ApiQuery({
    name: 'country_code',
    required: false,
    type: String,
  })
  @ApiQuery({
    name: 'state',
    required: false,
    type: String,
  })
  @ApiQuery({
    name: 'origin_lat',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'origin_lng',
    required: false,
    type: Number,
  })
  @ApiQuery({
    name: 'include_unavailable',
    required: false,
    type: Boolean,
  })
  @ApiQuery({
    name: 'partners_only',
    required: false,
    type: Boolean,
    description: 'When true, only return active Rendasua partner stores',
  })
  @ApiQuery({
    name: 'business_id',
    required: false,
    type: String,
    description: 'When set, only return locations for this business UUID',
  })
  @ApiQuery({
    name: 'food_only',
    required: false,
    type: Boolean,
    description:
      'When true, only locations that sell cooked food (restaurant directory)',
  })
  @ApiQuery({
    name: 'export_only',
    required: false,
    type: Boolean,
    description:
      'Exports seller directory. When true, only locations with live export items in context; item_count counts export items only; adds `total` and `country` to data and `country` / `latest_export_at` to rows. Into: pass country_code (viewer market). From: pass origin_country. Order: export item count, newest export listing, name (never distance). Absent: response unchanged.',
  })
  @ApiQuery({
    name: 'origin_country',
    required: false,
    type: String,
    example: 'CA',
    description:
      'With export_only=true: sellers whose location is in this ISO-2 country (From view, /exports/{cc}). Ignored without export_only.',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    type: Number,
    description: 'With export_only=true: skip this many sellers (pagination with total).',
  })
  @ApiQuery({
    name: 'business_location_id',
    required: false,
    type: String,
    description:
      'With export_only=true: only this location (export seller page header). Ignored without export_only.',
  })
  @ApiResponse({
    status: 200,
    description: 'Stores with item counts and optional distance',
  })
  async getTopInventoryStores(
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('country_code') country_code?: string,
    @Query('state') state?: string,
    @Query('is_active') is_active?: string,
    @Query('include_unavailable') include_unavailable?: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string,
    @Query('partners_only') partners_only?: string,
    @Query('business_id') business_id?: string,
    @Query('food_only') food_only?: string,
    @Query('export_only') export_only?: string,
    @Query('origin_country') origin_country?: string,
    @Query('offset') offset?: string,
    @Query('business_location_id') business_location_id?: string
  ): Promise<{
    success: boolean;
    data:
      | { stores: TopInventoryStoreRow[] }
      | ExportStoresPage;
    message: string;
  }> {
    if (export_only === 'true') {
      return this.getExportStores({
        limit,
        offset,
        search,
        country_code,
        origin_country,
        business_location_id,
      });
    }
    const n = limit ? Math.min(parseInt(limit, 10) || 20, 50) : 20;
    const lat =
      origin_lat !== undefined ? Number.parseFloat(origin_lat) : undefined;
    const lng =
      origin_lng !== undefined ? Number.parseFloat(origin_lng) : undefined;
    const hasOrigin = Number.isFinite(lat) && Number.isFinite(lng);
    const partnersOnly = partners_only === 'true';
    const businessId = business_id?.trim() || undefined;
    const foodOnly = food_only === 'true';
    const cacheKey = buildStoresCacheKey({
      hasOrigin,
      search,
      countryCode: country_code,
      state,
      isActive: is_active,
      includeUnavailable: include_unavailable,
      limit: n,
      partnersOnly,
      businessId,
      foodOnly,
    });
    const storeQuery = {
      search,
      country_code,
      state,
      is_active:
        is_active === 'true'
          ? true
          : is_active === 'false'
            ? false
            : undefined,
      include_unavailable:
        include_unavailable !== undefined
          ? include_unavailable === 'true'
          : undefined,
      partners_only: partnersOnly || undefined,
      business_id: businessId,
      food_only: foodOnly || undefined,
      ...(hasOrigin && { origin_lat: lat, origin_lng: lng }),
    };

    if (cacheKey) {
      return await this.catalogCacheService.getOrCompute(
        cacheKey,
        async () => {
          const stores = await this.inventoryItemsService.getTopInventoryStores(
            n,
            storeQuery
          );
          return {
            success: true,
            data: { stores },
            message: 'Stores retrieved successfully',
          };
        },
        { ttlSeconds: STORES_TTL_SECONDS }
      );
    }

    const stores = await this.inventoryItemsService.getTopInventoryStores(
      n,
      storeQuery
    );
    return {
      success: true,
      data: { stores },
      message: 'Stores retrieved successfully',
    };
  }

  /** Exports seller directory branch of GET /stores (export_only=true). */
  private async getExportStores(params: {
    limit?: string;
    offset?: string;
    search?: string;
    country_code?: string;
    origin_country?: string;
    business_location_id?: string;
  }): Promise<{ success: boolean; data: ExportStoresPage; message: string }> {
    const window = clampExportStoresWindow(params.limit, params.offset);
    const query = {
      ...window,
      search: params.search?.trim() || undefined,
      country_code: params.country_code?.trim().toUpperCase() || undefined,
      origin_country: params.origin_country?.trim().toUpperCase() || undefined,
      business_location_id: params.business_location_id?.trim() || undefined,
    };
    const compute = async () => ({
      success: true,
      data: await this.inventoryItemsService.getExportStores(query),
      message: 'Stores retrieved successfully',
    });
    if (!query.country_code && !query.origin_country) return compute();
    const generation = await this.catalogCacheService.getGeneration('global');
    return this.catalogCacheService.getOrCompute(
      buildExportStoresCacheKey({
        generation,
        limit: query.limit,
        offset: query.offset,
        search: query.search,
        countryCode: query.country_code,
        originCountry: query.origin_country,
        businessLocationId: query.business_location_id,
      }),
      compute,
      { ttlSeconds: STORES_TTL_SECONDS }
    );
  }

  @Public()
  @Get('stores/:businessId')
  @ApiOperation({
    summary:
      'Get a single store header by business location id (or business id → primary location); public or owner preview',
  })
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiQuery({ name: 'country_code', required: false, type: String })
  @ApiQuery({ name: 'state', required: false, type: String })
  @ApiQuery({ name: 'origin_lat', required: false, type: Number })
  @ApiQuery({ name: 'origin_lng', required: false, type: Number })
  @ApiQuery({ name: 'include_unavailable', required: false, type: Boolean })
  @ApiQuery({
    name: 'owner_preview',
    required: false,
    type: Boolean,
    description:
      'When true and caller is the verified business owner, show hidden/unavailable catalog',
  })
  @ApiQuery({
    name: 'food_only',
    required: false,
    type: Boolean,
    description:
      'Count cooked-food inventory for Food menu store pages (default: shop lane)',
  })
  @ApiResponse({ status: 200, description: 'Store location header' })
  @ApiResponse({ status: 400, description: 'Invalid store id (must be a UUID)' })
  @ApiResponse({ status: 404, description: 'Store not found or not visible' })
  async getInventoryStoreById(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Query('country_code') country_code?: string,
    @Query('state') state?: string,
    @Query('is_active') is_active?: string,
    @Query('include_unavailable') include_unavailable?: string,
    @Query('owner_preview') owner_preview?: string,
    @Query('food_only') food_only?: string,
    @Query('origin_lat') origin_lat?: string,
    @Query('origin_lng') origin_lng?: string
  ): Promise<{
    success: boolean;
    data: { store: TopInventoryStoreRow & Partial<StorePresenceFields> };
    message: string;
  }> {
    const lat =
      origin_lat !== undefined ? Number.parseFloat(origin_lat) : undefined;
    const lng =
      origin_lng !== undefined ? Number.parseFloat(origin_lng) : undefined;
    const store = await this.inventoryItemsService.getInventoryStoreById(
      businessId,
      {
        country_code,
        state,
        is_active:
          is_active === 'true'
            ? true
            : is_active === 'false'
              ? false
              : undefined,
        include_unavailable:
          include_unavailable !== undefined
            ? include_unavailable === 'true'
            : undefined,
        owner_preview: owner_preview === 'true',
        food_only: food_only === 'true',
        ...(Number.isFinite(lat) && { origin_lat: lat }),
        ...(Number.isFinite(lng) && { origin_lng: lng }),
      }
    );
    if (!store) {
      throw new HttpException(
        { success: false, message: 'Store not found' },
        HttpStatus.NOT_FOUND
      );
    }
    return {
      success: true,
      data: {
        store: this.presence
          ? {
              ...store,
              ...(await this.presence.forStore({
                businessId: store.business_id,
                locationId: store.business_location_id,
                timezone: store.timezone,
              })),
            }
          : store,
      },
      message: 'Store retrieved successfully',
    };
  }

  @Public()
  @Get('stores/:businessId/browse-context')
  @ApiOperation({
    summary:
      'Store-scoped browse context: categories, deals, popular rails, and collections for the store feed',
  })
  @ApiParam({ name: 'businessId', format: 'uuid' })
  @ApiQuery({
    name: 'food_only',
    required: false,
    type: Boolean,
    description: 'Limit categories and rails to the cooked-food category',
  })
  @ApiQuery({
    name: 'owner_preview',
    required: false,
    type: Boolean,
    description:
      'When true and caller is the verified business owner, resolve hidden stores',
  })
  @ApiQuery({
    name: 'lang',
    required: false,
    type: String,
    description: 'Collection name language (en|fr)',
  })
  @ApiResponse({
    status: 200,
    description: 'Store browse context for search chips and mid-feed rails',
  })
  @ApiResponse({ status: 400, description: 'Invalid store id (must be a UUID)' })
  @ApiResponse({ status: 404, description: 'Store not found or not visible' })
  async getStoreBrowseContext(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Query('food_only') food_only?: string,
    @Query('owner_preview') owner_preview?: string,
    @Query('lang') lang?: string
  ): Promise<{
    success: boolean;
    data: StoreBrowseContext;
    message: string;
  }> {
    const context = await this.storeBrowseContextService.getBrowseContext(
      businessId,
      {
        food_only: food_only === 'true',
        owner_preview: owner_preview === 'true',
        lang,
      }
    );
    if (!context) {
      throw new HttpException(
        { success: false, message: 'Store not found' },
        HttpStatus.NOT_FOUND
      );
    }
    return {
      success: true,
      data: context,
      message: 'Store browse context retrieved successfully',
    };
  }

  @Public()
  @Get()
  @ApiOperation({
    summary:
      'Get paginated inventory items with optional filters (one listing per catalog item: nearest / most relevant by sort)',
  })
  @ApiResponse({
    status: 200,
    description:
      'Successfully retrieved inventory items. For each product (catalog `item_id`), a single best listing is returned: nearest by straight-line distance when `origin_lat`/`origin_lng` are sent, otherwise the best by the selected sort. `distance_value` is haversine meters and is set only when the device location and the store share a city, state, and country. Items may include avg_rating and rating_count. Results are ordered by the requested sort (relevance, fastest, cheapest, top_rated, or deals).',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                description:
                  'Item may include distance_value (haversine meters), avg_rating, rating_count',
              },
            },
            total: { type: 'number' },
            page: { type: 'number' },
            limit: { type: 'number' },
            totalPages: { type: 'number' },
            matched_stores: {
              type: 'array',
              description:
                'When search is set: up to 8 stores whose location or business name matched',
            },
          },
        },
        message: { type: 'string' },
      },
    },
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Items per page (default: 20, max 50)',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description:
      'Search term for item name, description, SKU, or brand, and for store location or business names (matched store listings are included after product hits)',
  })
  @ApiQuery({
    name: 'category',
    required: false,
    type: String,
    description: 'Filter by category name',
  })
  @ApiQuery({
    name: 'brand',
    required: false,
    type: String,
    description: 'Filter by brand name',
  })
  @ApiQuery({
    name: 'subcategory',
    required: false,
    type: String,
    description: 'Filter by subcategory name (exact match)',
  })
  @ApiQuery({
    name: 'location_name',
    required: false,
    type: String,
    description: 'Filter by business location display name (exact match)',
  })
  @ApiQuery({
    name: 'business_name',
    required: false,
    type: String,
    description: 'Filter by business (seller) display name (exact match)',
  })
  @ApiQuery({
    name: 'min_price',
    required: false,
    type: Number,
    description: 'Minimum price filter',
  })
  @ApiQuery({
    name: 'max_price',
    required: false,
    type: Number,
    description: 'Maximum price filter',
  })
  @ApiQuery({
    name: 'currency',
    required: false,
    type: String,
    description: 'Filter by currency (XAF, USD, etc.)',
  })
  @ApiQuery({
    name: 'is_active',
    required: false,
    type: Boolean,
    description: 'Filter by active status (default: true)',
  })
  @ApiQuery({
    name: 'country_code',
    required: false,
    type: String,
    description: 'Filter by country code (e.g., GA for Gabon)',
    example: 'GA',
  })
  @ApiQuery({
    name: 'state',
    required: false,
    type: String,
    description: 'Filter by state/province name',
    example: 'Littoral',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['relevance', 'fastest', 'cheapest', 'top_rated', 'deals'],
    description:
      'Sort order: relevance (views + past orders), fastest (by distance), cheapest, top_rated, or deals only. With discovery_sort_v1 on for the market, also recommended | popular | rating | newest (see 342 contract).',
  })
  @ApiQuery({
    name: 'include_unavailable',
    required: false,
    type: Boolean,
    description:
      'Include items with zero stock (default: false). When false, only items with computed_available_quantity > 0 are returned.',
  })
  @ApiQuery({
    name: 'business_location_id',
    required: false,
    type: String,
    description: 'Filter to a single business location (UUID)',
  })
  @ApiQuery({
    name: 'business_id',
    required: false,
    type: String,
    description: 'Filter to a single business / store (UUID)',
  })
  @ApiQuery({
    name: 'owner_preview',
    required: false,
    type: Boolean,
    description:
      'With business_id: when true and caller is the verified owner, bypass storefront visibility and include unavailable stock',
  })
  @ApiQuery({
    name: 'origin_lat',
    required: false,
    type: Number,
    description:
      'Current device latitude for straight-line catalog distance',
  })
  @ApiQuery({
    name: 'origin_lng',
    required: false,
    type: Number,
    description:
      'Current device longitude for straight-line catalog distance',
  })
  @ApiQuery({
    name: 'collection',
    required: false,
    type: String,
    description: 'Filter by platform collection slug (e.g. home-essentials)',
  })
  @ApiQuery({
    name: 'food_only',
    required: false,
    type: Boolean,
    description:
      'Restrict results to cooked food sold by restaurants. Each row then carries a food_availability block and dishes being served now rank first.',
  })
  @ApiQuery({
    name: 'export_only',
    required: false,
    type: Boolean,
    description:
      'When true, return only export_available items exported INTO the viewer country (destination markets section / /exports). Items whose home business location is in that same country are excluded — exports never come from local sellers.',
  })
  @ApiQuery({
    name: 'origin_country',
    required: false,
    type: String,
    example: 'CA',
    description:
      'With export_only=true: return export items (with at least one export market) whose home business location is in this ISO-2 country, whatever the viewer market. Public; used by the Exports "From" view and /exports/{cc}. Ignored without export_only.',
  })
  @ApiQuery({
    name: 'cluster_similar',
    required: false,
    type: Boolean,
    description:
      'When true, items of the same category and subcategory are placed next to each other within each page. Applies only to the default sort (recommended, or relevance without discovery_sort_v1) with no search or filters; ignored otherwise.',
  })
  async getInventoryItems(
    @Query() query: GetInventoryItemsQueryParams
  ): Promise<{
    success: boolean;
    data: PaginatedInventoryItems;
    message: string;
  }> {
    try {
      const validSorts = [
        'relevance',
        'fastest',
        'cheapest',
        'top_rated',
        'deals',
      ] as const;
      const sortParam = query.sort;
      const sort =
        sortParam && validSorts.includes(sortParam as any)
          ? (sortParam as (typeof validSorts)[number])
          : undefined;

      const discoverySort = await this.resolveDiscovery(query, sort);

      const oLat = query.origin_lat
        ? Number.parseFloat(query.origin_lat)
        : undefined;
      const oLng = query.origin_lng
        ? Number.parseFloat(query.origin_lng)
        : undefined;

      const processedQuery: GetInventoryItemsQuery = {
        page: query.page ? Number(query.page) : undefined,
        limit: query.limit ? Number(query.limit) : undefined,
        search: query.search,
        category: query.category,
        subcategory: query.subcategory,
        location_name: query.location_name,
        business_name: query.business_name,
        brand: query.brand,
        min_price: parseCatalogPriceBound(query.min_price),
        max_price: parseCatalogPriceBound(query.max_price),
        currency: query.currency,
        is_active:
          query.is_active !== undefined
            ? query.is_active === 'true'
            : undefined,
        country_code: query.country_code,
        state: query.state,
        sort,
        include_unavailable:
          query.include_unavailable !== undefined
            ? query.include_unavailable === 'true'
            : undefined,
        business_location_id: query.business_location_id?.trim() || undefined,
        business_id: query.business_id?.trim() || undefined,
        owner_preview: query.owner_preview === 'true',
        ...(Number.isFinite(oLat) && { origin_lat: oLat }),
        ...(Number.isFinite(oLng) && { origin_lng: oLng }),
        collection: query.collection?.trim() || undefined,
        food_only: query.food_only === 'true',
        export_only: query.export_only === 'true',
        ...(query.export_only === 'true' &&
          query.origin_country?.trim() && {
            origin_country: query.origin_country.trim().toUpperCase(),
          }),
        ...(discoverySort && { discovery: { sort: discoverySort } }),
        catalog_classic: true,
      };

      const cluster = query.cluster_similar === 'true';
      const requestedLimit = processedQuery.limit || 20;
      const clampedLimit = Math.min(Math.max(requestedLimit, 1), 50);
      const hasOrigin = Number.isFinite(oLat) && Number.isFinite(oLng);
      const isCacheable = isInventoryItemsCacheable({
        ownerPreview: processedQuery.owner_preview,
        businessId: processedQuery.business_id,
        hasOrigin,
        isAuthenticated: this.resolveCatalogAuth(),
      });

      if (isCacheable) {
        const generation = await this.catalogCacheService.getGeneration('global');
        const cacheKey = buildInventoryItemsCacheKey({
          generation,
          page: processedQuery.page,
          limit: clampedLimit,
          // Flag-on responses carry extra fields and a different order: never share a cache entry.
          sort: discoverySort
            ? `d_${discoverySort}${catalogIndexCacheSuffix(processedQuery.country_code)}`
            : catalogIndexCacheSuffix(processedQuery.country_code)
              ? `${sort ?? 'relevance'}_idx`
              : sort,
          search: processedQuery.search,
          category: processedQuery.category,
          subcategory: processedQuery.subcategory,
          locationName: processedQuery.location_name,
          businessName: processedQuery.business_name,
          brand: processedQuery.brand,
          minPrice: processedQuery.min_price,
          maxPrice: processedQuery.max_price,
          currency: processedQuery.currency,
          isActive: processedQuery.is_active,
          countryCode: processedQuery.country_code,
          state: processedQuery.state,
          includeUnavailable: processedQuery.include_unavailable,
          businessLocationId: processedQuery.business_location_id,
          collection: processedQuery.collection,
          foodOnly: processedQuery.food_only,
          exportOnly: processedQuery.export_only,
          originCountry: processedQuery.origin_country,
        });

        const cached = await this.catalogCacheService.getOrCompute(
          cacheKey,
          async () => {
            const startedAt = Date.now();
            const data =
              await this.inventoryItemsService.getInventoryItemsSharedCatalog(
                processedQuery
              );
            this.inventoryItemsService.shadowCompareCatalog?.(processedQuery, data, Date.now() - startedAt);
            return {
              success: true,
              data,
              message: 'Inventory items retrieved successfully',
            };
          },
          {
            ttlSeconds: inventoryItemsCacheTtlSeconds(
              processedQuery.search,
              discoverySort ? `d_${discoverySort}` : sort
            ),
          }
        );
        // After the cache, so both orders share one entry and comparisons see the ranked order.
        return cluster && cached?.data ? { ...cached, data: clusterPage(cached.data, processedQuery) } : cached;
      }

      // Signed-in viewers and requests with origin_lat/lng skip the per-page response
      // cache (liked state, distance), but share the cached candidate set per market.
      const startedAt = Date.now();
      const data =
        await this.inventoryItemsService.getInventoryItemsSharedCatalog(
          processedQuery
        );
      this.inventoryItemsService.shadowCompareCatalog?.(processedQuery, data, Date.now() - startedAt);

      return {
        success: true,
        data: cluster ? clusterPage(data, processedQuery) : data,
        message: 'Inventory items retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        {
          success: false,
          message: 'Failed to retrieve inventory items',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get('search/recovery')
  @ApiOperation({
    summary:
      'Empty-result recovery ladder (#342): typo fix, relaxable filters with counts, similar items, categories and popular near you. Requires discovery_sort_v1.',
  })
  @ApiQuery({
    name: 'export_only',
    required: false,
    type: Boolean,
    description:
      'When true, every rung (counts, similar, popular near you) is limited to export_available items exported to the viewer country.',
  })
  async getSearchRecovery(@Query() query: GetInventoryItemsQueryParams) {
    const country = query.country_code?.trim() || undefined;
    if (!this.discoveryRecovery || !(await this.discoveryRecovery.flagEnabled(country))) {
      return { success: true, data: { enabled: false }, message: 'Discovery disabled' };
    }
    const num = (v?: string) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
    const text = (v?: string) => v?.trim() || undefined;
    try {
      const data = await this.discoveryRecovery.recover({
        search: text(query.search),
        category: text(query.category),
        subcategory: text(query.subcategory),
        brand: text(query.brand),
        location_name: text(query.location_name),
        business_name: text(query.business_name),
        min_price: num(query.min_price),
        max_price: num(query.max_price),
        currency: text(query.currency),
        country_code: country,
        state: text(query.state),
        collection: text(query.collection),
        food_only: query.food_only === 'true',
        export_only: query.export_only === 'true',
      });
      return { success: true, data, message: 'Recovery suggestions retrieved' };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        { success: false, message: 'Failed to build recovery suggestions', error: error.message },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get('search/suggestions')
  @ApiOperation({
    summary: 'Get grouped search suggestions for the public item catalog',
  })
  @ApiResponse({
    status: 200,
    description: 'Grouped suggestions for terms, products, categories, and sellers',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'object',
          properties: {
            suggestions: {
              type: 'array',
              items: { type: 'object' },
            },
          },
        },
        message: { type: 'string' },
      },
    },
  })
  @ApiQuery({
    name: 'q',
    required: true,
    type: String,
    description: 'Search prefix (min 2 chars, max 64)',
  })
  @ApiQuery({
    name: 'include_unavailable',
    required: false,
    type: Boolean,
    description: 'Include items with zero stock (default: false)',
  })
  @ApiQuery({
    name: 'is_active',
    required: false,
    type: Boolean,
    description: 'Filter by active status (default: true)',
  })
  @ApiQuery({
    name: 'country_code',
    required: false,
    type: String,
    description: 'Market country filter. Does not replace device coordinates for distance',
  })
  @ApiQuery({
    name: 'state',
    required: false,
    type: String,
    description: 'Optional state filter (with country_code)',
  })
  @ApiQuery({
    name: 'business_location_id',
    required: false,
    type: String,
    description: 'Filter to a single business location (UUID)',
  })
  @ApiQuery({
    name: 'origin_lat',
    required: false,
    type: Number,
    description:
      'Current device latitude for straight-line catalog distance',
  })
  @ApiQuery({
    name: 'origin_lng',
    required: false,
    type: Number,
    description:
      'Current device longitude for straight-line catalog distance',
  })
  async getSearchSuggestions(
    @Query() query: GetInventorySearchSuggestionsQueryParams
  ): Promise<{
    success: boolean;
    data: { suggestions: InventorySearchSuggestion[] };
    message: string;
  }> {
    try {
      const oLat = query.origin_lat
        ? Number.parseFloat(query.origin_lat)
        : undefined;
      const oLng = query.origin_lng
        ? Number.parseFloat(query.origin_lng)
        : undefined;

      const suggestions = await this.inventoryItemsService.getInventorySearchSuggestions(
        {
          q: query.q ?? '',
          is_active:
            query.is_active !== undefined ? query.is_active === 'true' : true,
          include_unavailable:
            query.include_unavailable !== undefined
              ? query.include_unavailable === 'true'
              : false,
          country_code: query.country_code,
          state: query.state,
          business_location_id: query.business_location_id?.trim() || undefined,
          ...(Number.isFinite(oLat) && { origin_lat: oLat }),
          ...(Number.isFinite(oLng) && { origin_lng: oLng }),
        }
      );

      return {
        success: true,
        data: { suggestions },
        message: 'Search suggestions retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to retrieve search suggestions',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get(':id/similar')
  @ApiOperation({
    summary: 'Get similar inventory items by shared tags',
  })
  @ApiResponse({
    status: 200,
    description: 'List of similar inventory items (share at least one tag)',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: {
          type: 'array',
          items: { type: 'object' },
        },
        message: { type: 'string' },
      },
    },
  })
  async getSimilarInventoryItems(
    @Param('id') id: string,
    @Query('limit') limit?: string
  ): Promise<{
    success: boolean;
    data: InventoryItem[];
    message: string;
  }> {
    const limitNum = limit ? Math.min(parseInt(limit, 10) || 12, 24) : 12;
    const data =
      await this.inventoryItemsService.getSimilarInventoryItems(id, limitNum);
    return {
      success: true,
      data,
      message: 'Similar items retrieved successfully',
    };
  }

  @Public()
  @Get(':id/seo')
  @ApiProduces('text/html')
  @ApiOperation({
    summary:
      'HTML share landing page with Open Graph tags for crawlers; redirects people to the item page',
  })
  @ApiResponse({
    status: 200,
    description: 'HTML document with meta tags and redirect to the catalog item',
  })
  @ApiResponse({
    status: 404,
    description: 'Item not found; HTML with redirect to catalog',
  })
  async getInventoryItemShareHtml(
    @Param('id') id: string,
    @Res() res: Response
  ): Promise<void> {
    const { statusCode, html } =
      await this.inventoryItemsService.renderInventoryItemSharePage(id);
    res
      .status(statusCode)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=300')
      .send(html);
  }

  @Public()
  @Get(':id/order-stats')
  @ApiOperation({
    summary: 'Public order and view stats for an inventory listing (item detail social proof)',
  })
  @ApiResponse({
    status: 200,
    description: 'Counts for the last 30 days of order line items and last 7 days of view events',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        data: {
          type: 'object',
          properties: {
            recentOrders30d: { type: 'number' },
            last7dViews: { type: 'number' },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 500,
    description: 'Failed to load stats',
  })
  async getInventoryItemOrderStats(@Param('id') id: string): Promise<{
    success: boolean;
    data: { recentOrders30d: number; last7dViews: number };
    message: string;
  }> {
    try {
      const data = await this.inventoryItemsService.getInventoryItemOrderStats(id);
      return {
        success: true,
        data,
        message: 'Order stats retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        {
          success: false,
          message: 'Failed to retrieve order stats',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get a specific inventory item by ID' })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved inventory item',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        data: { type: 'object' },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Inventory item not found',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        error: { type: 'string' },
      },
    },
  })
  @ApiQuery({
    name: 'owner_preview',
    required: false,
    description:
      'When true and caller is the business owner, bypass public catalog visibility gates',
  })
  async getInventoryItemById(
    @Param('id') id: string,
    @Query('owner_preview') owner_preview?: string
  ): Promise<{
    success: boolean;
    data: InventoryItem & { presence?: MerchantPresence | null };
    message: string;
  }> {
    try {
      const data = await this.inventoryItemsService.getInventoryItemById(id, {
        owner_preview: owner_preview === 'true',
      });

      const withPresence = this.presence
        ? {
            ...data,
            presence: await this.presence.forItem({
              businessId: data.business_location?.business_id,
              locationId: data.business_location_id,
            }),
          }
        : data;

      return {
        success: true,
        data: withPresence,
        message: 'Inventory item retrieved successfully',
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        {
          success: false,
          message: 'Failed to retrieve inventory item',
          error: error.message,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  private resolveCatalogAuth(): boolean {
    try {
      return isCatalogUserAuthenticated(this.hasuraUserService.getUserId());
    } catch {
      return false;
    }
  }
}
