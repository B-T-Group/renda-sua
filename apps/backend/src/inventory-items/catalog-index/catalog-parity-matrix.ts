import { DISCOVERY_NEW_SORTS, type DiscoveryNewSort } from '../discovery/discovery-sort.util';
import type { GetInventoryItemsQuery, InventoryItem } from '../inventory-items.service';
import { CLASSIC_SORTS, isClassicSort, legacyModeOf, type CatalogIndexSort } from './catalog-index.rollout';

export const PARITY_MIN_OVERLAP = 0.98;

export interface ParityCase {
  name: string;
  sort: CatalogIndexSort;
  viewer: 'anonymous' | 'located' | 'history';
  query: GetInventoryItemsQuery;
  /** Compare the whole order instead of one page. */
  walk: boolean;
  /** Stands in for the reverse geocode of the origin. */
  region?: { country_code: string; state: string; city: string };
}

type Filters = Partial<GetInventoryItemsQuery>;

function mostCommon<T>(rows: T[], key: (r: T) => string | null | undefined): T | undefined {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (k) groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length)[0]?.[0];
}

/** Builds the parity matrix for one market from the listings it actually has. */
export function buildParityMatrix(country: string, candidates: InventoryItem[], opts: { history?: boolean; classic?: boolean; classicOnly?: boolean } = {}): ParityCase[] {
  const rows = candidates as any[];
  const cases: ParityCase[] = [];
  const classic = opts.classic || opts.classicOnly ? CLASSIC_SORTS : [];
  const add = (name: string, sort: CatalogIndexSort, f: Filters = {}, extra: Partial<ParityCase> = {}) => {
    if (opts.classicOnly && !isClassicSort(sort)) return;
    const mode: Filters = !isClassicSort(sort) ? { discovery: { sort } }
      : sort === 'relevance_stock' ? { sort: 'relevance', discovery: { sort: 'relevance' }, catalog_classic: true }
      : { sort: legacyModeOf(sort), catalog_classic: true };
    cases.push({ name, sort, viewer: 'anonymous', walk: true, ...extra,
      query: { country_code: country, page: 1, limit: 50, include_unavailable: true, ...f, ...mode } });
  };

  for (const sort of [...DISCOVERY_NEW_SORTS, ...classic] as Array<DiscoveryNewSort | CatalogIndexSort>) {
    add('all', sort);
    add('in_stock', sort, { include_unavailable: false });
    add('page_2', sort, { page: 2, limit: 25 }, { walk: false });
  }
  if (!rows.length) return cases;

  const addr = (r: any) => r.business_location?.address ?? {};
  const cat = (r: any) => r.item?.item_sub_category?.item_category?.name;
  const sub = (r: any) => r.item?.item_sub_category?.name;
  const slug = (r: any) => r?.item?.collections?.[0]?.slug;
  const prices = rows.map((r) => Number(r.selling_price)).filter(Number.isFinite).sort((a, b) => a - b);
  const mid = prices[prices.length >> 1];
  const filters: Array<[string, Filters | undefined]> = [
    ['state', { state: addr(mostCommon(rows, (r) => addr(r).state)).state }],
    ['category', { category: cat(mostCommon(rows, cat)) }],
    ['category_partial', { category: String(cat(mostCommon(rows, cat)) ?? '').slice(0, 4).toUpperCase() }],
    ['subcategory', { category: cat(mostCommon(rows, sub)), subcategory: sub(mostCommon(rows, sub)) }],
    ['brand', { brand: mostCommon(rows, (r) => r.item?.brand?.name)?.item.brand.name }],
    ['collection', { collection: slug(mostCommon(rows, slug)) }],
    ['currency', { currency: rows[0].item?.currency }],
    ['price_min', mid === undefined ? undefined : { min_price: mid }],
    ['price_max', mid === undefined ? undefined : { min_price: 0, max_price: mid }],
    ['store', { business_location_id: mostCommon(rows, (r) => r.business_location_id)?.business_location_id }],
    ['business', { business_id: mostCommon(rows, (r) => r.business_location?.business_id)?.business_location.business_id }],
    ['store_name', { location_name: mostCommon(rows, (r) => r.business_location?.name)?.business_location.name }],
    ['business_name', { business_name: mostCommon(rows, (r) => r.business_location?.business?.name)?.business_location.business.name }],
    ['no_match', { category: 'no such category zzq' }],
  ];
  const usable = filters.filter((f): f is [string, Filters] => Boolean(f[1]) && Object.values(f[1]!).every((v) => v !== undefined && v !== ''));
  for (const [name, f] of usable) add(name, 'recommended', f);
  // The representative choice is shared, so other sorts cover the filters that change their inputs.
  for (const [name, f] of usable.filter(([n]) => ['state', 'category', 'store'].includes(n))) {
    for (const sort of ['popular', 'rating', 'newest'] as const) add(name, sort, f);
    for (const sort of classic) add(name, sort, f);
  }
  for (const [name, f] of usable.filter(([n]) => n === 'price_max')) for (const sort of classic) if (sort === 'cheapest') add(name, sort, f);

  const geo = mostCommon(rows.filter((r) => addr(r).latitude != null && addr(r).longitude != null && addr(r).state && addr(r).city),
    (r) => `${addr(r).state}|${addr(r).city}`);
  if (geo) {
    const a = addr(geo);
    const at = { origin_lat: Number(a.latitude) + 0.01, origin_lng: Number(a.longitude) + 0.01 };
    const who = { viewer: 'located' as const, region: { country_code: a.country, state: a.state, city: a.city } };
    for (const sort of ['recommended', 'newest'] as const) add('located', sort, at, who);
    add('located_in_stock', 'recommended', { ...at, include_unavailable: false }, who);
    for (const sort of classic) add('located', sort, at, who);
    for (const sort of classic) if (sort === 'cheapest' || sort === 'fastest') add('located_page_2', sort, { ...at, page: 2, limit: 25 }, { ...who, walk: false });
    if (opts.history) for (const sort of classic) if (sort === 'relevance') add('located_history', sort, at, { ...who, viewer: 'history' });
    if (opts.history) add('located_history', 'recommended', at, { ...who, viewer: 'history' });
  }
  if (opts.history) for (const sort of ['recommended', 'popular'] as const) add('history', sort, {}, { viewer: 'history' });
  if (opts.history) for (const sort of classic) if (sort.startsWith('relevance')) add('history', sort, {}, { viewer: 'history' });
  return cases;
}
