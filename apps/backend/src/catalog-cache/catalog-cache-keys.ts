export const SUPPORTED_COUNTRIES_CACHE_KEY = 'supported-countries';
/** Short TTL: supported_payment_systems is edited out-of-band (SQL/console), so no write path can invalidate it. */
export const SUPPORTED_COUNTRIES_TTL_SECONDS = 300;
export const ESSENTIALS_TTL_SECONDS = 180;
export const STORES_TTL_SECONDS = 180;

export function isCatalogUserAuthenticated(
  userId: string | null | undefined
): boolean {
  return Boolean(userId && userId !== 'anonymous');
}

export function isInventoryItemsCacheable(input: {
  ownerPreview?: boolean;
  businessId?: string;
  hasOrigin: boolean;
  isAuthenticated: boolean;
}): boolean {
  return (
    !input.ownerPreview &&
    !input.businessId &&
    !input.hasOrigin &&
    !input.isAuthenticated
  );
}

export function inventoryItemsCacheTtlSeconds(
  search?: string,
  sort?: string
): number {
  if (search || sort === 'deals') return 30;
  if (!sort || sort === 'relevance') return 120;
  return 60;
}

export function storesActiveFilter(isActive?: string): string {
  if (isActive === 'true') return 'true';
  if (isActive === 'false') return 'false';
  return 'any';
}

export function buildStoresCacheKey(input: {
  hasOrigin: boolean;
  search?: string;
  countryCode?: string;
  state?: string;
  isActive?: string;
  includeUnavailable?: string;
  limit: number;
  partnersOnly?: boolean;
  businessId?: string;
  foodOnly?: boolean;
}): string | null {
  if (input.hasOrigin) return null;
  if (input.partnersOnly || input.businessId) return null;
  return [
    'stores',
    input.search || 'all',
    input.countryCode || 'global',
    input.state || 'all',
    storesActiveFilter(input.isActive),
    input.includeUnavailable === 'true' ? 'true' : 'false',
    input.limit,
    input.foodOnly ? 'food' : 'all',
  ].join(':');
}

/** Exports seller directory (GET /stores?export_only=true); separate prefix so store keys never collide. */
export function buildExportStoresCacheKey(input: {
  generation: number;
  limit: number;
  offset: number;
  search?: string;
  countryCode?: string;
  originCountry?: string;
  businessLocationId?: string;
}): string {
  return [
    'export-stores',
    `g${input.generation}`,
    input.originCountry ? `from_${input.originCountry}` : `into_${input.countryCode || 'none'}`,
    input.search?.toLowerCase() || 'all',
    input.businessLocationId || 'any',
    input.limit,
    input.offset,
  ].join(':');
}

export function buildEssentialsCacheKey(
  countryCode?: string,
  state?: string,
  limit?: number
): string {
  return ['essentials', countryCode || 'global', state || 'all', limit || 8].join(
    ':'
  );
}

export interface InventoryItemsCacheKeyInput {
  generation: number;
  page?: number;
  limit: number;
  sort?: string;
  search?: string;
  category?: string;
  subcategory?: string;
  locationName?: string;
  businessName?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  currency?: string;
  isActive?: boolean;
  countryCode?: string;
  state?: string;
  includeUnavailable?: boolean;
  businessLocationId?: string;
  collection?: string;
  foodOnly?: boolean;
  exportOnly?: boolean;
  /** "From {country}" export view; omitted from the key when absent so existing keys are unchanged. */
  originCountry?: string;
}

function inventoryItemsFilterKeyParts(
  input: InventoryItemsCacheKeyInput
): Array<string | number> {
  return [
    input.search || '',
    input.category || '',
    input.subcategory || '',
    input.locationName || '',
    input.businessName || '',
    input.brand || '',
    input.minPrice || '',
    input.maxPrice || '',
    input.currency || '',
    input.isActive === false ? 'inactive' : 'active',
    input.countryCode || 'global',
    input.state || '',
    input.includeUnavailable ? 'incl' : 'avail',
    input.businessLocationId || '',
    input.collection || '',
    input.foodOnly ? 'food' : 'shop',
    input.exportOnly ? 'export' : 'local',
    ...(input.originCountry ? [`from_${input.originCountry}`] : []),
  ];
}

export function buildExportOriginsCacheKey(generation: number): string {
  return ['export-origins', `g${generation}`].join(':');
}

export const EXPORT_ORIGINS_TTL_SECONDS = 120;

export const CATALOG_EXPERIENCE_TTL_SECONDS = 90;
export const CATALOG_EXPERIENCE_RETURNING_TTL_SECONDS = 45;

export function buildCatalogExperienceCacheKey(input: {
  country?: string;
  state?: string;
  language: string;
  bucket: 'cold' | 'returning';
  userId?: string;
  surface?: string;
}): string {
  const who = input.bucket === 'returning' ? input.userId || 'user' : 'shared';
  return [
    'catalog-experience',
    input.country || 'global',
    input.state || 'all',
    input.language,
    input.bucket,
    who,
    input.surface || 'all',
  ].join(':');
}

export function buildCatalogCategoriesCacheKey(input: {
  country?: string;
  state?: string;
}): string {
  return ['catalog-categories', input.country || 'global', input.state || 'all'].join(':');
}

export function buildInventoryItemsCacheKey(
  input: InventoryItemsCacheKeyInput
): string {
  return [
    'items',
    input.generation,
    input.page || 1,
    input.limit,
    input.sort || 'relevance',
    ...inventoryItemsFilterKeyParts(input),
  ].join(':');
}

/**
 * Shared ranked-catalog candidates for GET /inventory-items (all viewers, with or without
 * origin or sign-in). Page and limit are deliberately absent: every page is sliced from one
 * cached candidate set. `scope` separates legacy and discovery ranking inputs only when they
 * change which rows are fetched (they do not today), so it is normally omitted.
 */
/** Candidate filter scope: sorts that share a scope fetch identical rows. */
export function catalogCandidateFilterScope(sort?: string): 'accepting' | 'all' {
  return sort === 'deals' || sort === 'top_rated' ? 'accepting' : 'all';
}

export function buildInventoryCatalogCandidatesCacheKey(
  input: Omit<InventoryItemsCacheKeyInput, 'page' | 'limit'> & {
    similarItemIds?: string[];
  }
): string {
  return [
    'items-candidates',
    'v2',
    input.generation,
    // Sorts share one candidate set unless the sort changes which rows are fetched:
    // `deals` and `top_rated` also require business.can_accept_orders. Every other sort
    // (relevance, fastest, cheapest, discovery modes) ranks the same rows per request.
    catalogCandidateFilterScope(input.sort),
    ...inventoryItemsFilterKeyParts({
      ...input,
      limit: 0,
    }),
    ...(input.similarItemIds?.length
      ? [`similar_${[...input.similarItemIds].sort().join(',')}`]
      : []),
  ].join(':');
}
