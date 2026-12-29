/** Parity helpers for the classic sorts: the original comparators as pure functions. */
import { buyerSortPrice } from '../client-price.interceptor';
import { inStock, preferInStockListings } from '../discovery/discovery-sort.util';
import type { InventoryItem } from '../inventory-items.service';
import type { ClassicSort } from './catalog-index.rollout';

export type Cmp = (a: InventoryItem, b: InventoryItem) => number;
const newer = (a: InventoryItem, b: InventoryItem) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
const cmp = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
const dist = (i: InventoryItem) => i.distance_value ?? Infinity;
const pct = (i: InventoryItem) => {
  const o = i.original_price ?? i.selling_price;
  const d = i.discounted_price ?? i.selling_price;
  return o > 0 ? ((o - d) / o) * 100 : 0;
};

export function classicComparator(sort: ClassicSort, relevance: (i: InventoryItem) => number): Cmp {
  const memo = new Map<InventoryItem, number>();
  const key = (f: (i: InventoryItem) => number) => (i: InventoryItem) => {
    let v = memo.get(i);
    if (v === undefined) memo.set(i, (v = f(i)));
    return v;
  };
  let primary: Cmp;
  switch (sort) {
    case 'cheapest': { const p = key((i) => buyerSortPrice({ ...i })); primary = (a, b) => cmp(p(a), p(b)) || cmp(dist(a), dist(b)); break; }
    case 'fastest': primary = (a, b) => cmp(dist(a), dist(b)); break;
    case 'top_rated': primary = (a, b) => cmp(b.avg_rating ?? 0, a.avg_rating ?? 0) || cmp(b.rating_count ?? 0, a.rating_count ?? 0); break;
    case 'deals': primary = (a, b) => cmp(pct(b), pct(a)); break;
    case 'relevance': { const r = key(relevance); primary = (a, b) => cmp(r(b), r(a)); break; }
    case 'relevance_stock': { const r = key(relevance); primary = (a, b) => cmp(inStock(a) ? 0 : 1, inStock(b) ? 0 : 1) || cmp(r(b), r(a)); break; }
  }
  return (a, b) => primary(a, b) || newer(a, b);
}

/** One listing per item, in order. `tie` settles full ties, which the original path leaves in fetch order. */
export function rerankClassic(candidates: InventoryItem[], sort: ClassicSort, order: Cmp, tie: Cmp): InventoryItem[] {
  const pool = sort === 'deals' ? candidates.filter((c) => c.hasActiveDeal === true)
    : sort === 'relevance_stock' ? preferInStockListings(candidates) : candidates;
  const seen = new Set<string>();
  return [...pool].sort((a, b) => order(a, b) || tie(a, b)).filter((c) => !seen.has(c.item_id) && Boolean(seen.add(c.item_id)));
}
