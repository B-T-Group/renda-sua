import { isUuid } from '../../common/uuid.util';
import { isDiscoveryNewSort, type DiscoveryNewSort } from '../discovery/discovery-sort.util';
import type { InventorySortMode } from '../inventory-items.service';
import type { GetInventoryItemsQuery } from '../inventory-items.service';

/**
 * Markets (ISO country codes) served from catalog_listings. Changed only by deploy; there is no
 * runtime flag. Empty means every request uses the original path.
 */
export const CATALOG_INDEX_MARKETS: ReadonlySet<string> = new Set<string>(['GA', 'TG', 'CM']);

/** Rows per page beyond which offset paging stays on the original path. */
const MAX_OFFSET = 5000;
/** The distance merge reads offset + limit rows per nearby store. */
const MAX_LOCATED_OFFSET = 1000;

const STRING_FILTERS = [
  'category', 'subcategory', 'location_name', 'business_name', 'brand', 'currency',
  'business_location_id', 'business_id', 'collection', 'country_code', 'state',
] as const;

/** Classic sorts. relevance_stock is discovery `relevance` on browse: in-stock items first. */
export const CLASSIC_SORTS = ['cheapest', 'fastest', 'top_rated', 'deals', 'relevance', 'relevance_stock'] as const;
export type ClassicSort = (typeof CLASSIC_SORTS)[number];
export type CatalogIndexSort = DiscoveryNewSort | ClassicSort;
export const isClassicSort = (s: unknown): s is ClassicSort => (CLASSIC_SORTS as readonly unknown[]).includes(s);
/** The original sort mode behind a classic index sort. */
export const legacyModeOf = (s: ClassicSort): InventorySortMode => (s === 'relevance_stock' ? 'relevance' : s);
export const isRelevanceSort = (s: string) => s === 'relevance' || s === 'relevance_stock';

/** The sort to serve from the index, or null when this request belongs on the original path. */
export function catalogIndexSort(
  p: { query: GetInventoryItemsQuery; country?: string; state?: string; page: number; limit: number; discovery?: { sort: string } },
  markets: ReadonlySet<string> = CATALOG_INDEX_MARKETS
): CatalogIndexSort | null {
  const { query: q, country, page, limit } = p;
  if (!country || !markets.has(country)) return null;
  const mode = p.discovery?.sort;
  let sort: CatalogIndexSort;
  if (isDiscoveryNewSort(mode)) {
    if (q.sort && q.sort !== 'relevance') return null;
    sort = mode;
  } else if (q.catalog_classic !== true) {
    // Internal callers of getInventoryItems keep the original path.
    return null;
  } else if (p.discovery) {
    if (mode !== 'relevance' || (q.sort && q.sort !== 'relevance')) return null;
    sort = 'relevance_stock';
  } else {
    const classic: string = q.sort ?? 'relevance';
    if (classic === 'relevance_stock' || !isClassicSort(classic)) return null;
    sort = classic;
  }
  if (q.search?.trim() || q.similar_item_ids || q.food_only || q.export_only) return null;
  if (q.owner_preview || q.is_active === false) return null;
  if (!Number.isInteger(page) || page < 1 || (page - 1) * limit > MAX_OFFSET) return null;
  if (q.origin_lat !== undefined && (page - 1) * limit > MAX_LOCATED_OFFSET) return null;
  // Express can hand over arrays or objects for oddly shaped query strings.
  const values = [...STRING_FILTERS.map((k) => q[k]), p.state, country];
  if (values.some((v) => v != null && (typeof v !== 'string' || v.includes('\u0000')))) return null;
  if ([q.min_price, q.max_price].some((v) => v !== undefined && !Number.isFinite(v))) return null;
  for (const id of [q.business_location_id, q.business_id]) {
    if (id?.trim() && !isUuid(id)) return null;
  }
  return sort;
}

/** Cache-key suffix so a deploy that switches a market never serves the other path's page. */
export function catalogIndexCacheSuffix(
  country: string | undefined,
  markets: ReadonlySet<string> = CATALOG_INDEX_MARKETS
): string {
  return country && markets.has(country) ? '_idx' : '';
}

export interface ShadowConfig {
  /** Share of eligible requests compared in the background. */
  rate: number;
  /** Minimum gap between two comparisons in one process. */
  minIntervalMs: number;
}

/** Background shadow sampling for markets not switched yet. Changed only by deploy. */
export function catalogShadowConfig(env: Record<string, string | undefined> = process.env): ShadowConfig {
  // Only deployed backends sample; tests, CI and local runs stay off.
  if (env.JEST_WORKER_ID || env.CI || env.NODE_ENV === 'test') return { rate: 0, minIntervalMs: 0 };
  const deployed = (env.DEPLOYMENT_ENV ?? '').trim().toLowerCase();
  if (deployed === 'development') return { rate: 0.25, minIntervalMs: 5_000 };
  if (deployed === 'production') return { rate: 0.02, minIntervalMs: 60_000 };
  return { rate: 0, minIntervalMs: 0 };
}

/** Every market is covered by shadow comparison. */
export const ALL_MARKETS = { has: () => true } as unknown as ReadonlySet<string>;
