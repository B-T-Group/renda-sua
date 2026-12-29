import type { CollectionSummary } from '../types/collections';
import type {
  CatalogInventoryItem,
  DiscoveryRecoveryEnvelope,
  DiscoverySortMode,
  InventoryItemByIdEnvelope,
  InventoryItemsApiEnvelope,
  InventorySortMode,
} from '../types/inventoryCatalog';
import type {
  CatalogStoreEnvelope,
  CatalogStoresEnvelope,
  ExportSeller,
  ExportSellersEnvelope,
  ExportSellersPage,
} from '../types/stores';
import { parseExportSellersPage } from '../utils/exportSellers';
import { FOOD_CATEGORY_NAME } from '../utils/foodAvailability';
import { apiRequest } from './apiClient';
import { publicApiGet } from './publicApiClient';

export interface StoreBrowseCategory {
  id: number;
  name: string;
  item_count: number;
}

export interface StorePopularGroup {
  category_name: string;
  items: CatalogInventoryItem[];
}

export interface StoreBrowseContext {
  business_location_id: string;
  categories: StoreBrowseCategory[];
  deals: CatalogInventoryItem[];
  popular: StorePopularGroup[];
  collections: CollectionSummary[];
}

export interface StoreBrowseContextEnvelope {
  success: boolean;
  data: StoreBrowseContext;
  message?: string;
}

export interface FetchStoreBrowseContextParams {
  food_only?: boolean;
  owner_preview?: boolean;
  lang?: string;
}

export interface FetchInventoryItemsParams {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  subcategory?: string;
  business_name?: string;
  business_id?: string;
  business_location_id?: string;
  brand?: string;
  collection?: string;
  sort?: InventorySortMode | DiscoverySortMode;
  is_active?: boolean;
  include_unavailable?: boolean;
  /** Ask the API to keep similar items together within each page (default unfiltered browse only). */
  cluster_similar?: boolean;
  owner_preview?: boolean;
  country_code?: string;
  state?: string;
  origin_lat?: number;
  origin_lng?: number;
  /** Restrict the list to cooked food sold by restaurants (the Food tab). */
  food_only?: boolean;
  /** Only export_available items for the viewer market. */
  export_only?: boolean;
  /**
   * With export_only: list exports that ship FROM this country (business
   * location country) instead of exports INTO the viewer market.
   */
  origin_country?: string;
}

export interface FetchCatalogStoresParams {
  limit?: number;
  search?: string;
  country_code?: string;
  state?: string;
  origin_lat?: number;
  origin_lng?: number;
  include_unavailable?: boolean;
  owner_preview?: boolean;
  partners_only?: boolean;
  business_id?: string;
  /** Only locations that sell cooked food. */
  food_only?: boolean;
}

/** Exported for tests — Food-tab queries must pin the cooked-food category. */
export function buildInventoryItemsQuery(
  params: FetchInventoryItemsParams
): URLSearchParams {
  const search = new URLSearchParams();
  search.set('page', String(params.page ?? 1));
  search.set('limit', String(params.limit ?? 25));
  search.set('is_active', String(params.is_active !== false));
  const category =
    params.category?.trim() ||
    (params.food_only === true ? FOOD_CATEGORY_NAME : undefined);
  if (params.search) search.set('search', params.search);
  if (category) search.set('category', category);
  if (params.subcategory) search.set('subcategory', params.subcategory);
  if (params.business_name) search.set('business_name', params.business_name);
  if (params.business_id) search.set('business_id', params.business_id);
  if (params.business_location_id) {
    search.set('business_location_id', params.business_location_id);
  }
  if (params.brand) search.set('brand', params.brand);
  if (params.collection) search.set('collection', params.collection);
  if (params.food_only === true) search.set('food_only', 'true');
  if (params.export_only === true) search.set('export_only', 'true');
  if (params.export_only === true && params.origin_country?.trim()) {
    search.set('origin_country', params.origin_country.trim().toUpperCase());
  }
  if (params.sort) search.set('sort', params.sort);
  if (params.include_unavailable === true) search.set('include_unavailable', 'true');
  if (params.cluster_similar === true) search.set('cluster_similar', 'true');
  if (params.owner_preview === true) search.set('owner_preview', 'true');
  if (params.country_code) search.set('country_code', params.country_code);
  if (params.state) search.set('state', params.state);
  if (typeof params.origin_lat === 'number' && Number.isFinite(params.origin_lat)) {
    search.set('origin_lat', String(params.origin_lat));
  }
  if (typeof params.origin_lng === 'number' && Number.isFinite(params.origin_lng)) {
    search.set('origin_lng', String(params.origin_lng));
  }
  return search;
}

function inventoryItemsListPath(params: FetchInventoryItemsParams): string {
  const q = buildInventoryItemsQuery(params).toString();
  return q ? `/inventory-items?${q}` : '/inventory-items';
}

export async function fetchPublicInventoryItems(
  params: FetchInventoryItemsParams,
  init?: { signal?: AbortSignal }
): Promise<InventoryItemsApiEnvelope> {
  return publicApiGet<InventoryItemsApiEnvelope>(inventoryItemsListPath(params), undefined, init);
}

export async function fetchAuthenticatedInventoryItems(
  params: FetchInventoryItemsParams,
  init?: { signal?: AbortSignal }
): Promise<InventoryItemsApiEnvelope> {
  return apiRequest<InventoryItemsApiEnvelope>(inventoryItemsListPath(params), {
    method: 'GET',
    signal: init?.signal,
  });
}

export async function fetchPublicInventoryItemById(
  id: string,
  init?: { signal?: AbortSignal }
): Promise<InventoryItemByIdEnvelope> {
  const path = `/inventory-items/${encodeURIComponent(id)}`;
  return publicApiGet<InventoryItemByIdEnvelope>(path, undefined, init);
}

export async function fetchAuthenticatedInventoryItemById(
  id: string,
  init?: { signal?: AbortSignal }
): Promise<InventoryItemByIdEnvelope> {
  const path = `/inventory-items/${encodeURIComponent(id)}`;
  return apiRequest<InventoryItemByIdEnvelope>(path, { method: 'GET', signal: init?.signal });
}

export function catalogStoresPath(params: FetchCatalogStoresParams): string {
  const search = new URLSearchParams();
  search.set('limit', String(params.limit ?? 20));
  if (params.search?.trim()) search.set('search', params.search.trim());
  if (params.country_code) search.set('country_code', params.country_code);
  if (params.state) search.set('state', params.state);
  if (params.include_unavailable === true) search.set('include_unavailable', 'true');
  if (params.partners_only === true) search.set('partners_only', 'true');
  if (params.business_id?.trim()) search.set('business_id', params.business_id.trim());
  if (params.food_only === true) search.set('food_only', 'true');
  if (typeof params.origin_lat === 'number' && Number.isFinite(params.origin_lat)) {
    search.set('origin_lat', String(params.origin_lat));
  }
  if (typeof params.origin_lng === 'number' && Number.isFinite(params.origin_lng)) {
    search.set('origin_lng', String(params.origin_lng));
  }
  const q = search.toString();
  return q ? `/inventory-items/stores?${q}` : '/inventory-items/stores';
}

export async function fetchPublicCatalogStores(
  params: FetchCatalogStoresParams,
  init?: { signal?: AbortSignal }
): Promise<CatalogStoresEnvelope> {
  return publicApiGet<CatalogStoresEnvelope>(catalogStoresPath(params), undefined, init);
}

export async function fetchAuthenticatedCatalogStores(
  params: FetchCatalogStoresParams,
  init?: { signal?: AbortSignal }
): Promise<CatalogStoresEnvelope> {
  return apiRequest<CatalogStoresEnvelope>(catalogStoresPath(params), {
    method: 'GET',
    signal: init?.signal,
  });
}

export async function fetchPublicCatalogStoreById(
  locationOrBusinessId: string,
  params?: Omit<FetchCatalogStoresParams, 'limit' | 'search'>,
  init?: { signal?: AbortSignal }
): Promise<CatalogStoreEnvelope> {
  const search = new URLSearchParams();
  if (params?.country_code) search.set('country_code', params.country_code);
  if (params?.include_unavailable === true) search.set('include_unavailable', 'true');
  if (params?.owner_preview === true) search.set('owner_preview', 'true');
  if (params?.food_only === true) search.set('food_only', 'true');
  if (typeof params?.origin_lat === 'number' && Number.isFinite(params.origin_lat)) {
    search.set('origin_lat', String(params.origin_lat));
  }
  if (typeof params?.origin_lng === 'number' && Number.isFinite(params.origin_lng)) {
    search.set('origin_lng', String(params.origin_lng));
  }
  const q = search.toString();
  const path = `/inventory-items/stores/${encodeURIComponent(locationOrBusinessId)}${q ? `?${q}` : ''}`;
  return publicApiGet<CatalogStoreEnvelope>(path, undefined, init);
}

export async function fetchAuthenticatedCatalogStoreById(
  locationOrBusinessId: string,
  params?: Omit<FetchCatalogStoresParams, 'limit' | 'search'>,
  init?: { signal?: AbortSignal }
): Promise<CatalogStoreEnvelope> {
  const search = new URLSearchParams();
  if (params?.country_code) search.set('country_code', params.country_code);
  if (params?.include_unavailable === true) search.set('include_unavailable', 'true');
  if (params?.owner_preview === true) search.set('owner_preview', 'true');
  if (params?.food_only === true) search.set('food_only', 'true');
  if (typeof params?.origin_lat === 'number' && Number.isFinite(params.origin_lat)) {
    search.set('origin_lat', String(params.origin_lat));
  }
  if (typeof params?.origin_lng === 'number' && Number.isFinite(params.origin_lng)) {
    search.set('origin_lng', String(params.origin_lng));
  }
  const q = search.toString();
  const path = `/inventory-items/stores/${encodeURIComponent(locationOrBusinessId)}${q ? `?${q}` : ''}`;
  return apiRequest<CatalogStoreEnvelope>(path, { method: 'GET', signal: init?.signal });
}

function storeBrowseContextPath(
  locationOrBusinessId: string,
  params?: FetchStoreBrowseContextParams
): string {
  const search = new URLSearchParams();
  if (params?.food_only === true) search.set('food_only', 'true');
  if (params?.owner_preview === true) search.set('owner_preview', 'true');
  if (params?.lang) search.set('lang', params.lang);
  const q = search.toString();
  return `/inventory-items/stores/${encodeURIComponent(locationOrBusinessId)}/browse-context${
    q ? `?${q}` : ''
  }`;
}

export async function fetchPublicStoreBrowseContext(
  locationOrBusinessId: string,
  params?: FetchStoreBrowseContextParams,
  init?: { signal?: AbortSignal }
): Promise<StoreBrowseContextEnvelope> {
  return publicApiGet<StoreBrowseContextEnvelope>(
    storeBrowseContextPath(locationOrBusinessId, params),
    undefined,
    init
  );
}

export async function fetchAuthenticatedStoreBrowseContext(
  locationOrBusinessId: string,
  params?: FetchStoreBrowseContextParams,
  init?: { signal?: AbortSignal }
): Promise<StoreBrowseContextEnvelope> {
  return apiRequest<StoreBrowseContextEnvelope>(
    storeBrowseContextPath(locationOrBusinessId, params),
    { method: 'GET', signal: init?.signal }
  );
}

export type StockAvailabilityStatus = 'pending' | 'confirmed' | 'adjusted' | 'unavailable';

export interface StockAvailabilityCheckData {
  messageId: string;
  status: StockAvailabilityStatus;
  inventoryId: string;
  itemId: string;
  itemName: string;
  itemImageUrl: string | null;
  locationName: string | null;
  businessName: string | null;
  quantityAtRequest: number;
  currentQuantity: number;
  currentAvailable: number;
  clientName: string;
  quantityAfterResponse?: number;
  respondedAt?: string;
}

export async function requestStockAvailabilityCheck(
  inventoryId: string
): Promise<{ success: boolean; messageId: string }> {
  return apiRequest(`/inventory-items/${encodeURIComponent(inventoryId)}/availability-check`, {
    method: 'POST',
  });
}

export async function fetchStockAvailabilityCheck(
  messageId: string,
  headerOverrides?: Record<string, string>
): Promise<{ success: boolean; data: StockAvailabilityCheckData }> {
  return apiRequest(
    `/inventory-items/availability-checks/${encodeURIComponent(messageId)}`,
    { method: 'GET' },
    headerOverrides
  );
}

export async function respondStockAvailabilityCheck(
  messageId: string,
  body: { action: 'confirm' | 'unavailable' | 'adjust'; quantity?: number },
  headerOverrides?: Record<string, string>
): Promise<{ success: boolean; data: StockAvailabilityCheckData }> {
  return apiRequest(
    `/inventory-items/availability-checks/${encodeURIComponent(messageId)}/respond`,
    { method: 'POST', body: JSON.stringify(body) },
    headerOverrides
  );
}

export interface FetchSearchRecoveryParams {
  search?: string;
  category?: string;
  subcategory?: string;
  brand?: string;
  location_name?: string;
  business_name?: string;
  min_price?: number;
  max_price?: number;
  currency?: string;
  country_code?: string;
  state?: string;
  collection?: string;
  food_only?: boolean;
  export_only?: boolean;
}

export function searchRecoveryPath(params: FetchSearchRecoveryParams): string {
  const search = new URLSearchParams();
  if (params.search?.trim()) search.set('search', params.search.trim());
  if (params.category?.trim()) search.set('category', params.category.trim());
  if (params.subcategory?.trim()) search.set('subcategory', params.subcategory.trim());
  if (params.brand?.trim()) search.set('brand', params.brand.trim());
  if (params.location_name?.trim()) search.set('location_name', params.location_name.trim());
  if (params.business_name?.trim()) search.set('business_name', params.business_name.trim());
  if (typeof params.min_price === 'number') search.set('min_price', String(params.min_price));
  if (typeof params.max_price === 'number') search.set('max_price', String(params.max_price));
  if (params.currency?.trim()) search.set('currency', params.currency.trim());
  if (params.country_code?.trim()) search.set('country_code', params.country_code.trim());
  if (params.state?.trim()) search.set('state', params.state.trim());
  if (params.collection?.trim()) search.set('collection', params.collection.trim());
  if (params.food_only === true) search.set('food_only', 'true');
  if (params.export_only === true) search.set('export_only', 'true');
  const q = search.toString();
  return q ? `/inventory-items/search/recovery?${q}` : '/inventory-items/search/recovery';
}

export async function fetchSearchRecovery(
  params: FetchSearchRecoveryParams,
  init?: { signal?: AbortSignal }
): Promise<DiscoveryRecoveryEnvelope> {
  return publicApiGet<DiscoveryRecoveryEnvelope>(searchRecoveryPath(params), undefined, init);
}

export interface ExportOriginSummary {
  country_code: string;
  item_count: number;
  business_count: number;
  destination_codes: string[];
}

interface ExportOriginsEnvelope {
  success: boolean;
  data?: { origins?: ExportOriginSummary[] };
  message?: string;
}

/** Countries with live export items (public, cached server-side). */
export async function fetchExportOrigins(init?: {
  signal?: AbortSignal;
}): Promise<ExportOriginSummary[]> {
  const envelope = await publicApiGet<ExportOriginsEnvelope>(
    '/inventory-items/export-origins',
    undefined,
    init
  );
  if (!envelope?.success) return [];
  return Array.isArray(envelope.data?.origins) ? envelope.data!.origins! : [];
}

/** Into / From context shared by the Exports seller carousel, list and seller page. */
export interface ExportSellersQuery {
  direction: 'into' | 'from';
  /** Viewer (shopping) market; used for Into. */
  marketCode?: string | null;
  /** Origin country; used for From. */
  originCode?: string | null;
  search?: string;
  limit?: number;
  offset?: number;
  /** One seller (seller page header). */
  businessLocationId?: string;
}

/** GET /inventory-items/stores?export_only=true with the Into or From param. */
export function exportSellersPath(q: ExportSellersQuery): string {
  const search = new URLSearchParams();
  search.set('export_only', 'true');
  search.set('limit', String(q.limit ?? 10));
  if (q.offset && q.offset > 0) search.set('offset', String(q.offset));
  const origin = q.originCode?.trim().toUpperCase();
  const market = q.marketCode?.trim().toUpperCase();
  if (q.direction === 'from' && origin) search.set('origin_country', origin);
  else if (market) search.set('country_code', market);
  if (q.search?.trim()) search.set('search', q.search.trim());
  if (q.businessLocationId?.trim()) {
    search.set('business_location_id', q.businessLocationId.trim());
  }
  return `/inventory-items/stores?${search.toString()}`;
}

/** Public seller directory for the Exports lane (cached server-side). */
export async function fetchExportSellers(
  q: ExportSellersQuery,
  init?: { signal?: AbortSignal }
): Promise<ExportSellersPage> {
  const envelope = await publicApiGet<ExportSellersEnvelope>(exportSellersPath(q), undefined, init);
  return parseExportSellersPage<ExportSeller>(envelope, q);
}
