import { isUuid } from '../../common/uuid.util';
import { isDiscoveryNewSort, type DiscoveryNewSort } from '../discovery/discovery-sort.util';
import type { GetInventoryItemsQuery } from '../inventory-items.service';

/**
 * Markets (ISO country codes) served from catalog_listings. Changed only by deploy; there is no
 * runtime flag. Empty means every request uses the original path.
 */
export const CATALOG_INDEX_MARKETS: ReadonlySet<string> = new Set<string>([]);

/** Rows per page beyond which offset paging stays on the original path. */
const MAX_OFFSET = 5000;
/** The distance merge reads offset + limit rows per nearby store. */
const MAX_LOCATED_OFFSET = 1000;

const STRING_FILTERS = [
  'category', 'subcategory', 'location_name', 'business_name', 'brand', 'currency',
  'business_location_id', 'business_id', 'collection', 'country_code', 'state',
] as const;

/** The sort to serve from the index, or null when this request belongs on the original path. */
export function catalogIndexSort(
  p: { query: GetInventoryItemsQuery; country?: string; state?: string; page: number; limit: number; discovery?: { sort: string } },
  markets: ReadonlySet<string> = CATALOG_INDEX_MARKETS
): DiscoveryNewSort | null {
  const { query: q, country, page, limit } = p;
  if (!country || !markets.has(country)) return null;
  const sort = p.discovery?.sort;
  if (!isDiscoveryNewSort(sort)) return null;
  if (q.search?.trim() || q.similar_item_ids || q.food_only || q.export_only) return null;
  if (q.owner_preview || q.is_active === false) return null;
  if (q.sort && q.sort !== 'relevance') return null;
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
