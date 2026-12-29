/**
 * Similar-items clustering for the default browse feed.
 *
 * Reorders the items of ONE already-ranked page, so page membership never changes and pages stay
 * disjoint. Runs once, on the finished page, whichever path (catalog index or in-memory) built it.
 *
 * 1. Items are grouped by subcategory (by category when there is no subcategory). Subcategory
 *    groups of the same category sit together. Every group takes the position of its best-ranked
 *    item and keeps rank order inside. Uncategorized and catch-all ("Other") items stay alone.
 * 2. No store appears more than DIVERSITY_MAX_RUN times in a row. A run is broken by pulling
 *    forward the nearest item of another store in the same subcategory, then the same category.
 *    Failing that, the next category's items go first and the rest of the run follows them.
 *    Nothing is dropped. When one store holds too much of the page for any valid order, only
 *    swaps inside a group are made.
 * 3. On Recommended, in-stock items stay ahead of sold-out ones.
 */
import type { GetInventoryItemsQuery, InventoryItem, PaginatedInventoryItems } from '../inventory-items.service';
import { inStock } from './discovery-sort.util';
import { appliesStoreDiversity, DIVERSITY_MAX_RUN, diversityKey } from './store-diversity';

const present = (v: unknown) => v !== undefined && v !== null && !(typeof v === 'string' && !v.trim());

/** Only the default sort of an unfiltered browse. Country, state and origin are market scope. */
export function appliesSimilarClustering(q: Partial<GetInventoryItemsQuery>): boolean {
  const isDefault = q.discovery
    ? q.discovery.sort === 'recommended' && (!q.sort || q.sort === 'relevance')
    : !q.sort || q.sort === 'relevance';
  if (!isDefault || q.export_only || q.similar_item_ids || q.is_active === false) return false;
  if (!appliesStoreDiversity(q)) return false;
  return ![q.search, q.category, q.subcategory, q.brand, q.collection, q.currency, q.min_price, q.max_price].some(present);
}

const CATCH_ALL = new Set(['other', 'others', 'autre', 'autres', 'misc', 'miscellaneous', 'divers', 'uncategorized', 'non classe', 'sans categorie']);

const normalize = (name: unknown) =>
  typeof name === 'string' ? name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ') : '';

/** Normalized name, so duplicate rows of one category meet; the id when there is no name. */
function taxon(t: { id?: unknown; name?: unknown } | null | undefined, fallbackId?: unknown): string | null {
  const name = normalize(t?.name);
  if (name) return CATCH_ALL.has(name) ? null : name;
  const id = t?.id ?? fallbackId;
  return present(id) ? `#${id}` : null;
}

interface Entry { item: InventoryItem; store: string; family: string; group: string }

function entryOf(item: InventoryItem, i: number): Entry {
  const sub = item.item?.item_sub_category;
  const category = taxon(sub?.item_category);
  const subcategory = taxon(sub, item.item?.item_sub_category_id);
  const family = category ? `c:${category}` : subcategory ? `s:${subcategory}` : `i:${i}`;
  return { item, store: diversityKey(item), family, group: `${family}|${subcategory ?? ''}` };
}

function groupBy(entries: Entry[], key: (e: Entry) => string): Entry[][] {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = key(e);
    const g = groups.get(k);
    if (g) g.push(e);
    else groups.set(k, [e]);
  }
  return [...groups.values()];
}

/** Whether `counts` (n items) can follow a run of `run` items from `last` without breaking the limit. */
function feasible(counts: Map<string, number>, n: number, last: string | null, run: number): boolean {
  for (const [store, c] of counts) {
    if (c <= DIVERSITY_MAX_RUN - run) continue;
    const cap = DIVERSITY_MAX_RUN * (n - c + 1) - (store === last ? run : 0);
    if (c > cap) return false;
  }
  return true;
}

function breakRuns(order: Entry[]): Entry[] {
  const counts = new Map<string, number>();
  for (const e of order) counts.set(e.store, (counts.get(e.store) ?? 0) + 1);
  const strict = feasible(counts, order.length, null, 0);
  const rest = [...order];
  const out: Entry[] = [];
  let last: string | null = null;
  let run = 0;

  // Family currently filling in for a deferred run, kept together instead of one item at a time.
  let filler: string | null = null;

  while (rest.length) {
    const head = rest[0];
    const ok = (e: Entry) => {
      if (e.store === last && run >= DIVERSITY_MAX_RUN) return false;
      if (!strict) return true;
      const c = counts.get(e.store) ?? 0;
      counts.set(e.store, c - 1);
      const fine = feasible(counts, rest.length - 1, e.store, e.store === last ? run + 1 : 1);
      counts.set(e.store, c);
      return fine;
    };
    let pick = -1;
    if (filler !== null) {
      if (head.family !== filler) pick = rest.findIndex((e) => e.family === filler && ok(e));
      if (pick < 0) filler = null;
    }
    if (pick < 0) pick = ok(head) ? 0 : rest.findIndex((e) => e.group === head.group && ok(e));
    if (pick < 0 && strict) {
      pick = rest.findIndex((e) => e.family === head.family && ok(e));
      if (pick < 0) {
        pick = rest.findIndex(ok);
        if (pick >= 0) filler = rest[pick].family;
      }
    }
    if (pick < 0) pick = 0;
    const [e] = rest.splice(pick, 1);
    counts.set(e.store, (counts.get(e.store) ?? 0) - 1);
    run = e.store === last ? run + 1 : 1;
    last = e.store;
    out.push(e);
  }
  return out;
}

function clusterPart(items: InventoryItem[]): InventoryItem[] {
  if (items.length < 3) return items;
  const order = groupBy(items.map(entryOf), (e) => e.family)
    .flatMap((family) => groupBy(family, (e) => e.group).flat());
  return breakRuns(order).map((e) => e.item);
}

/** Returns a new array with the same items; the input is never mutated (it may be cached). */
export function clusterSimilarItems(items: InventoryItem[], stockFirst = true): InventoryItem[] {
  if (!Array.isArray(items) || items.length < 3) return items;
  if (!stockFirst) return clusterPart(items);
  return [...clusterPart(items.filter(inStock)), ...clusterPart(items.filter((it) => !inStock(it)))];
}

export function clusterPage(page: PaginatedInventoryItems, q: Partial<GetInventoryItemsQuery>): PaginatedInventoryItems {
  if (!page || !Array.isArray(page.items) || !appliesSimilarClustering(q)) return page;
  return { ...page, items: clusterSimilarItems(page.items, Boolean(q.discovery)) };
}
