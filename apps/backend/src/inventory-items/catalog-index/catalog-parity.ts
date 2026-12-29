/**
 * Pure comparison of the original in-memory ranking with the catalog_listings index.
 * The original path is always compared with k_score_legacy, so the intended retune never
 * counts against parity; the retune's effect is reported on its own.
 */
import { listingRankSignals } from '../../catalog-experience/catalog-listing-rank';
import { scoreRecommended, type PhotoQualityMap } from '../../catalog-experience/photo-quality';
import { CATALOG_RANKING_WEIGHTS } from '../../catalog-experience/catalog-ranking.weights';
import {
  bayesianRating, firstListedByItem, inStock, marketMeanRating, preferInStockListings, sortDiscovery,
  buildComparator, type DiscoveryNewSort, type PopularityMap,
} from '../discovery/discovery-sort.util';
import { diversifyByStore } from '../discovery/store-diversity';
import type { InventoryItem, PaginatedInventoryItems } from '../inventory-items.service';
import type { CatalogPage } from './catalog-index.service';
import { isClassicSort, isRelevanceSort, type CatalogIndexSort } from './catalog-index.rollout';

export const paritySort = (sort: CatalogIndexSort) => (sort === 'recommended' ? 'recommended_legacy' : sort);

type LagSignal = 'views' | 'rating' | 'sales' | 'deal' | 'photo';
/** One stored listing, as returned by catalog_parity_inputs. */
export type StoredRow = [
  stock: number, views: number, promoted: boolean, ratingCount: number, avg: number | null,
  d30: number, d90: number, listedMs: number, legacyKey: number, multi: boolean,
  refreshedMs: number, buyerPrice: number, lag: LagSignal[],
  photo?: number | null, photoKeys?: [key: number, neutralKey: number, legacyGap: number] | null,
];
export interface ParityInputs {
  mean: number;
  pending: boolean;
  rows: Record<string, StoredRow>;
  markets?: Record<string, number> | null;
}

/** Everything the original path knew when it ranked a request. */
export interface LegacyRanking {
  total: number;
  /** Every matching listing, with distance applied. */
  candidates: InventoryItem[];
  /** One listing per item, in the served order. */
  ranked: InventoryItem[];
  /** Score order before the store diversity re-rank, when that applies. */
  scored?: InventoryItem[];
  popularity?: PopularityMap;
  photos?: PhotoQualityMap;
  /** Score the original path uses to pick a representative listing. */
  repScore: (item: InventoryItem) => number;
  /** Classic sorts: re-ranks candidates, settling full ties with `tie`. */
  classic?: (candidates: InventoryItem[], tie: (a: InventoryItem, b: InventoryItem) => number) => InventoryItem[];
}

export type ParityVerdict = 'match' | 'explained' | 'mismatch';
export type ParityCause =
  | 'rounding' | 'freshness_lag' | 'market_mean' | 'first_listed' | 'representative_tie'
  | 'signal_lag' | 'stale_page' | 'tie_order';

export interface RetuneEffect { identical: boolean; overlap: number; moved: number }

export interface ParityResult {
  verdict: ParityVerdict;
  causes: ParityCause[];
  total: { old: number; new: number };
  size: number;
  overlap: number;
  /** Positions holding a different listing. */
  moved: number;
  firstDiff: number | null;
  /** Items present on only one side of the compared window. */
  onlyOld: string[];
  onlyNew: string[];
  /** Same item represented by another store's listing. */
  otherListing: number;
  /** Differing response field paths; never values. */
  fields: string[];
  retune?: RetuneEffect;
  queuePending?: boolean;
}

type Pair = [string, string];
const CLOCK_DERIVED = new Set(['item.food_availability.refresh_at']);
const MAX_FRESHNESS_LAG_MS = 3 * 3600_000;
const SAMPLE = 5;
const pairs = (items: InventoryItem[]): Pair[] => items.map((i) => [i.id, i.item_id]);
const same = (a: Pair[], b: Pair[]) => a.length === b.length && a.every((p, i) => p[0] === b[i][0]);

function diffOrder(a: Pair[], b: Pair[]) {
  const byItem = new Map(a.map(([id, item]) => [item, id]));
  const others = new Set(b.map(([, item]) => item));
  let moved = 0;
  let firstDiff: number | null = null;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]?.[0] === b[i]?.[0]) continue;
    moved++;
    firstDiff ??= i;
  }
  const common = b.filter(([, item]) => byItem.has(item));
  return {
    moved,
    firstDiff,
    overlap: common.length,
    otherListing: common.filter(([id, item]) => byItem.get(item) !== id).length,
    onlyOld: a.filter(([, item]) => !others.has(item)).map(([id]) => id),
    onlyNew: b.filter(([, item]) => !byItem.has(item)).map(([id]) => id),
  };
}

/** Field paths whose JSON differs. Array positions collapse to [] and sensitive key chars are dropped. */
export function diffFields(a: unknown, b: unknown, path = '', out = new Set<string>()): string[] {
  if (a === b) return [...out];
  const [x, y] = [a, b];
  if (x && y && typeof x === 'object' && typeof y === 'object' && Array.isArray(x) === Array.isArray(y)) {
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) out.add(`${path}[].length`);
      else x.forEach((v, i) => diffFields(v, y[i], `${path}[]`, out));
    } else {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
        diffFields((x as any)[k], (y as any)[k], path ? `${path}.${k}` : k, out);
      }
    }
  } else if (CLOCK_DERIVED.has(path) && typeof x === 'string' && typeof y === 'string'
    && Math.abs(Date.parse(x) - Date.parse(y)) <= 5 * 60_000) {
    // Derived from the clock at computation time.
  } else {
    out.add(path.replace(/[^\w.[\]]/g, '') || '$');
  }
  return [...out];
}

/** Compares the envelope and every listing both responses contain, as clients would see them. */
export function diffResponses(a: PaginatedInventoryItems, b: PaginatedInventoryItems): string[] {
  const clean = (v: unknown) => JSON.parse(JSON.stringify(v));
  const { items: left, total: _t1, totalPages: _p1, ...ea } = clean(a);
  const { items: right, total: _t2, totalPages: _p2, ...eb } = clean(b);
  const out = new Set<string>(diffFields(ea, eb));
  // A differing total is already reported on its own.
  if (a.total !== b.total) for (const f of [...out]) if (f.startsWith('discovery')) out.delete(f);
  const other = new Map<string, unknown>(right.map((i: any) => [i.id, i]));
  for (const item of left) if (other.has(item.id)) diffFields(item, other.get(item.id), 'item', out);
  return [...out].sort();
}

export function retuneEffect(legacyOrder: CatalogPage, retuned: CatalogPage): RetuneEffect {
  const d = diffOrder(legacyOrder.rows, retuned.rows);
  return { identical: d.moved === 0, overlap: d.overlap, moved: d.moved };
}

export function compareOrder(oldTotal: number, old: InventoryItem[], next: CatalogPage): ParityResult {
  const a = pairs(old);
  const d = diffOrder(a, next.rows);
  return {
    verdict: d.moved === 0 && oldTotal === next.total ? 'match' : 'mismatch',
    causes: [],
    total: { old: oldTotal, new: next.total },
    size: Math.max(a.length, next.rows.length),
    overlap: d.overlap,
    moved: d.moved,
    firstDiff: d.firstDiff,
    onlyOld: d.onlyOld.slice(0, SAMPLE),
    onlyNew: d.onlyNew.slice(0, SAMPLE),
    otherListing: d.otherListing,
    fields: [],
  };
}

const STEPS: ParityCause[] = ['rounding', 'freshness_lag', 'market_mean', 'first_listed', 'representative_tie', 'signal_lag'];

/** Re-ranks the original candidates with acknowledged differences applied the way the index applies them. */
function rerank(legacy: LegacyRanking, sort: DiscoveryNewSort, inputs: ParityInputs, next: CatalogPage, on: Set<ParityCause>, nowMs: number): InventoryItem[] {
  const stored = (i: InventoryItem): StoredRow | undefined => inputs.rows[i.id];
  let winners = legacy.scored ?? legacy.ranked;
  if (on.has('representative_tie') || on.has('signal_lag')) {
    const chosen = new Map(next.rows.map(([id, item]) => [item, id]));
    const candidates = new Map(preferInStockListings(legacy.candidates).map((c) => [c.id, c]));
    winners = winners.map((w) => {
      const alt = candidates.get(chosen.get(w.item_id) ?? '');
      if (!alt || alt.id === w.id) return w;
      const tie = legacy.repScore(alt) === legacy.repScore(w) && Date.parse(alt.created_at) === Date.parse(w.created_at);
      if (tie && on.has('representative_tie')) return alt;
      const lagging = [alt, w].some((c) => stored(c)?.[12].some((s) => s === 'views' || s === 'deal'));
      return lagging && on.has('signal_lag') ? alt : w;
    });
  }
  const mean = on.has('market_mean') ? inputs.mean : marketMeanRating(legacy.scored ?? legacy.ranked);
  const firstListed = firstListedByItem(legacy.candidates);
  if (on.has('first_listed')) {
    for (const w of winners) {
      const s = stored(w);
      // Only listings of multi-store items can have an earlier sibling outside the filter.
      if (s?.[9] && s[7] < (firstListed.get(w.item_id) ?? Infinity)) firstListed.set(w.item_id, s[7]);
    }
  }
  const inputsOf = (w: InventoryItem) => {
    const s = stored(w);
    const lag = (k: LagSignal) => Boolean(s && on.has('signal_lag') && s[12].includes(k));
    const sig = listingRankSignals(w, 0, { ratingMean: mean });
    const pop = legacy.popularity?.get(w.item_id) ?? { d30: 0, d90: 0 };
    return {
      s,
      views: lag('views') ? s![1] : sig.popularity ?? 0,
      promoted: lag('deal') ? s![2] : sig.promotion === 1,
      avg: lag('rating') ? s![4] : w.avg_rating,
      count: lag('rating') ? s![3] : w.rating_count,
      pop: lag('sales') ? { d30: s![5], d90: s![6] } : pop,
      photo: lag('photo') ? s![13] : legacy.photos?.get(w.item_id),
      local: sig.local ?? 0,
      fresh: sig.freshness ?? 0,
    };
  };
  const quant = on.has('rounding');
  const cached = new Map(winners.map((w) => [w.id, inputsOf(w)]));
  const get = (w: InventoryItem) => cached.get(w.id)!;

  if (sort === 'newest') return sortDiscovery(winners, sort, { firstListed });
  if (sort === 'popular') {
    return sortDiscovery(winners, sort, { firstListed, popularity: new Map(winners.map((w) => [w.item_id, get(w).pop])) });
  }
  const tail = buildComparator('newest', { firstListed });
  const score = new Map<string, number | null>();
  for (const w of winners) {
    const x = get(w);
    const bayes = bayesianRating(x.avg, x.count, mean);
    if (sort === 'rating') {
      score.set(w.id, bayes !== null && quant ? Math.round(bayes * 1e9) : bayes);
      continue;
    }
    let fresh = x.fresh;
    const age = x.s ? nowMs - x.s[10] : Infinity;
    if (on.has('freshness_lag') && age <= MAX_FRESHNESS_LAG_MS) {
      fresh = Math.max(0, 1 - (x.s![10] - Date.parse(w.created_at)) / (30 * 86_400_000));
    }
    const parts = {
      popularity: x.views, promotion: x.promoted ? 1 : 0, inventory: inStock(w) ? 1 : 0, freshness: fresh,
      rating: bayes === null ? 0 : Math.max(0, Math.min(1, bayes / 5)),
    };
    if (quant) {
      let key = Math.round(scoreRecommended(parts, x.photo) * 1e6);
      // Float rounding at the last digit is noise, not a different score.
      if (x.s && Math.abs(x.s[8] - key) <= 1) key = x.s[8];
      score.set(w.id, key + Math.round(CATALOG_RANKING_WEIGHTS.local * x.local * 1e6));
    } else {
      score.set(w.id, scoreRecommended({ ...parts, local: x.local }, x.photo));
    }
  }
  return [...winners].sort((a, b) => {
    const stock = Number(inStock(b)) - Number(inStock(a));
    if (stock) return stock;
    const sa = score.get(a.id) ?? -Infinity;
    const sb = score.get(b.id) ?? -Infinity;
    if (sa !== sb) return sb - sa;
    if (sort === 'rating') {
      const c = (get(b).count ?? 0) - (get(a).count ?? 0);
      if (c) return c;
    }
    return tail(a, b);
  });
}

/**
 * Classic sorts accept two differences: full ties, which the original path leaves in fetch order
 * and the index settles by listing id, and views or ratings the sync has not picked up yet.
 */
function explainClassic(legacy: LegacyRanking, sort: CatalogIndexSort, inputs: ParityInputs, next: CatalogPage, offset: number, limit: number): ParityCause[] | null {
  const rank = legacy.classic;
  if (!rank) return null;
  const byId = (a: InventoryItem, b: InventoryItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const fits = (list: InventoryItem[], tie: typeof byId) => same(pairs(rank(list, tie).slice(offset, offset + limit)), next.rows);
  if (fits(legacy.candidates, byId)) return ['tie_order'];
  const lagged = legacy.candidates.map((c) => {
    const s = inputs.rows[c.id];
    if (!s) return c;
    if (isRelevanceSort(sort) && s[12].includes('views') && s[1] !== (c.viewsCount ?? 0)) return { ...c, viewsCount: s[1] };
    if (sort === 'top_rated' && s[12].includes('rating')) return { ...c, avg_rating: s[4], rating_count: s[3] } as InventoryItem;
    return c;
  });
  if (fits(lagged, () => 0)) return ['signal_lag'];
  return fits(lagged, byId) ? ['tie_order', 'signal_lag'] : null;
}

/**
 * Decides whether an ordering difference comes only from differences the design accepts.
 * A cause is listed only when removing it alone brings the difference back.
 */
export function explainOrder(legacy: LegacyRanking, sort: CatalogIndexSort, inputs: ParityInputs, next: CatalogPage, offset: number, limit: number, nowMs = Date.now()): ParityCause[] | null {
  const window = (items: InventoryItem[]) => pairs(items.slice(offset, offset + limit));
  if (legacy.total !== next.total) return null;
  if (same(window(legacy.ranked), next.rows)) return ['stale_page'];
  if (isClassicSort(sort)) return explainClassic(legacy, sort, inputs, next, offset, limit);
  const fits = (on: Set<ParityCause>) => {
    const order = rerank(legacy, sort, inputs, next, on, nowMs);
    return same(window(legacy.scored ? diversifyByStore(order) : order), next.rows);
  };
  const on = new Set<ParityCause>();
  for (const step of STEPS) {
    on.add(step);
    if (!fits(on)) continue;
    for (const c of [...on]) {
      on.delete(c);
      if (!fits(on)) on.add(c);
    }
    return STEPS.filter((s) => on.has(s));
  }
  return null;
}

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 100);

/** Log-safe summary: counts, field paths and a few listing ids. */
export function parityFields(r: ParityResult) {
  return {
    verdict: r.verdict,
    causes: r.causes.join(',') || undefined,
    total_old: r.total.old,
    total_new: r.total.new,
    size: r.size,
    overlap_pct: pct(r.overlap, r.size),
    moved: r.moved,
    first_diff: r.firstDiff ?? undefined,
    other_listing: r.otherListing || undefined,
    only_old: r.onlyOld.slice(0, 2).join(',') || undefined,
    only_new: r.onlyNew.slice(0, 2).join(',') || undefined,
    fields: r.fields.slice(0, 8).join(',') || undefined,
    queue_pending: r.queuePending || undefined,
    retune_overlap_pct: r.retune ? pct(r.retune.overlap, r.size) : undefined,
    retune_moved: r.retune?.moved,
  };
}
