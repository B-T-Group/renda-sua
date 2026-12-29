/**
 * Per-store diversity for the Recommended sort. Mirrors catalog_diversify and the diversity
 * branch of catalog_page in SQL (kept identical by catalog-diversity.pg.spec).
 *
 * Greedy re-rank of the score-ordered list: each position takes the best remaining item whose
 * business has fewer than 4 of the previous 24 items and did not take both previous positions.
 * When nothing qualifies the window cap relaxes first, then the run limit. Nothing is dropped.
 *
 * Only the first DIVERSITY_HORIZON positions are re-ranked, from a bounded candidate set, so the
 * database never reads the whole market. Later positions keep score order.
 */
import type { GetInventoryItemsQuery, InventoryItem } from '../inventory-items.service';
import { inStock } from './discovery-sort.util';

export const DIVERSITY_WINDOW = 25;
export const DIVERSITY_MAX_PER_WINDOW = 4;
export const DIVERSITY_MAX_RUN = 2;
export const DIVERSITY_HORIZON = 500;
/** Businesses, best first, whose own top items supplement the candidates. */
export const DIVERSITY_BUSINESSES = 16;
export const DIVERSITY_PER_BUSINESS = (DIVERSITY_HORIZON / DIVERSITY_WINDOW) * DIVERSITY_MAX_PER_WINDOW;

/** Store-scoped lists show one store, so they are exempt. */
export function appliesStoreDiversity(q: Partial<GetInventoryItemsQuery>): boolean {
  if (q.food_only || q.owner_preview) return false;
  return ![q.business_location_id, q.business_id, q.location_name, q.business_name].some((v) => typeof v === 'string' && v.trim());
}

export function diversityKey(item: InventoryItem): string {
  const loc: any = item.business_location;
  return String(loc?.business_id ?? loc?.business?.id ?? item.business_location_id ?? item.id);
}

/** Greedily picks up to `limit` indexes of `keys` (given in score order). */
export function greedyDiverse(keys: string[], limit: number): number[] {
  const queues = new Map<string, { q: number[]; i: number; n: number }>();
  keys.forEach((k, i) => {
    const e = queues.get(k) ?? { q: [], i: 0, n: 0 };
    e.q.push(i);
    queues.set(k, e);
  });
  let live = [...queues.entries()];
  const out: number[] = [];
  const total = Math.min(limit, keys.length);
  while (out.length < total) {
    const len = out.length;
    const run = len >= DIVERSITY_MAX_RUN && keys[out[len - 1]] === keys[out[len - 2]] ? keys[out[len - 1]] : null;
    let strict = -1, loose = -1, any = -1;
    for (const [k, e] of live) {
      const h = e.q[e.i];
      if (any < 0 || h < any) any = h;
      if (k === run) continue;
      if (loose < 0 || h < loose) loose = h;
      if (e.n < DIVERSITY_MAX_PER_WINDOW && (strict < 0 || h < strict)) strict = h;
    }
    const pick = strict >= 0 ? strict : loose >= 0 ? loose : any;
    const e = queues.get(keys[pick])!;
    e.i++;
    e.n++;
    out.push(pick);
    if (e.i === e.q.length) live = live.filter(([, x]) => x !== e);
    if (len >= DIVERSITY_WINDOW - 1) queues.get(keys[out[len - (DIVERSITY_WINDOW - 1)]])!.n--;
  }
  return out;
}

/** `sorted` is in Recommended order: in stock first, then by score. */
export function diversifyByStore(sorted: InventoryItem[], horizon = DIVERSITY_HORIZON): InventoryItem[] {
  if (sorted.length < 2) return sorted;
  const quota = (horizon / DIVERSITY_WINDOW) * DIVERSITY_MAX_PER_WINDOW;
  let cand = sorted;
  if (sorted.length > horizon) {
    // Supplement only within the stock group the horizon ends in, so stock order is preserved.
    const group = inStock(sorted[horizon - 1]);
    const per = new Map<string, number>();
    cand = [];
    sorted.forEach((it, i) => {
      let take = i < horizon;
      if (inStock(it) === group) {
        const k = diversityKey(it);
        let n = per.get(k);
        if (n === undefined && per.size < DIVERSITY_BUSINESSES) n = 0;
        if (n !== undefined) {
          per.set(k, n + 1);
          if (n < quota) take = true;
        }
      }
      if (take) cand.push(it);
    });
  }
  const head: InventoryItem[] = [];
  const stocked = cand.filter(inStock);
  for (const part of [stocked, cand.filter((it) => !inStock(it))]) {
    for (const i of greedyDiverse(part.map(diversityKey), horizon - head.length)) head.push(part[i]);
  }
  if (cand === sorted) return head;
  const used = new Set(head);
  return head.concat(sorted.filter((it) => !used.has(it)));
}
