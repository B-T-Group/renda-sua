import type { DiscoveryNewSort } from '../discovery/discovery-sort.util';
import type { InventoryItem, PaginatedInventoryItems } from '../inventory-items.service';
import type { CatalogIndexService, CatalogPage, CatalogPageArgs } from './catalog-index.service';
import { compareOrder, diffResponses, explainOrder, paritySort, retuneEffect, type LegacyRanking, type ParityResult } from './catalog-parity';

/** Access to both implementations for one resolved request. */
export interface CompareTarget {
  country: string;
  sort: DiscoveryNewSort;
  page: number;
  limit: number;
  /** The served original path itself, for timing. */
  legacyPage?(): Promise<PaginatedInventoryItems>;
  legacy(): Promise<{ response: PaginatedInventoryItems; ranking: LegacyRanking }>;
  /** The hydrated indexed page and the arguments it was picked with. */
  indexed(indexSort: string): Promise<{ response: PaginatedInventoryItems; args: CatalogPageArgs }>;
}

export type CompareIndex = Pick<CatalogIndexService, 'comparePage' | 'parityInputs'>;

const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => {
  const t = Date.now();
  const out = await work();
  return [out, Date.now() - t];
};

async function settle(r: ParityResult, target: CompareTarget, index: CompareIndex, args: CatalogPageArgs, next: CatalogPage,
  offset: number, limit: number, load: () => Promise<LegacyRanking>): Promise<ParityResult> {
  if (r.verdict === 'match') return r;
  const legacy = await load();
  const ids = new Set([...legacy.candidates.map((c) => c.id), ...next.rows.map(([id]) => id)]);
  const inputs = await index.parityInputs({ country: target.country, location_id: args.location_id, ids: [...ids] });
  r.queuePending = inputs.pending;
  const causes = explainOrder(legacy, target.sort, inputs, next, offset, limit);
  if (causes) {
    r.causes = causes;
    r.verdict = 'explained';
  }
  return r;
}

function withFields(r: ParityResult, a: PaginatedInventoryItems, b: PaginatedInventoryItems): ParityResult {
  r.fields = diffResponses(a, b);
  if (r.fields.length) r.verdict = 'mismatch';
  return r;
}

const diffFieldsLeft = (a: PaginatedInventoryItems, b: PaginatedInventoryItems) => diffResponses(a, b).length > 0;

export interface CompareOutcome { result: ParityResult; indexMs: number; legacyMs?: number; walked?: number; duplicates?: number; topOverlap?: number }

/** Compares one page. The full original ranking is recomputed only to explain a difference. */
export async function comparePage(target: CompareTarget, index: CompareIndex, served?: PaginatedInventoryItems): Promise<CompareOutcome> {
  const [fresh, legacyMs] = served ? [null, undefined] : await timed(() => target.legacy());
  const old = served ?? fresh!.response;
  const [{ response, args }, indexMs] = await timed(() => target.indexed(paritySort(target.sort)));
  const next: CatalogPage = { total: response.total, rows: response.items.map((i) => [i.id, i.item_id]) };
  const offset = (target.page - 1) * target.limit;
  let current = fresh;
  const reload = async () => (current ??= await target.legacy());
  const r = await settle(compareOrder(old.total, old.items, next), target, index, args, next, offset, target.limit,
    async () => (await reload()).ranking);
  if (target.sort === 'recommended') {
    const retuned = await index.comparePage({ ...args, sort: 'recommended', offset, limit: target.limit, total: next.total });
    r.retune = retuneEffect(next, retuned);
  }
  withFields(r, old, response);
  if (served && r.fields.length) {
    // The served page may come from a shared cache; judge fields against the live original path.
    const live = await reload();
    if (r.fields.length && !diffFieldsLeft(live.response, response)) {
      r.fields = [];
      const order = await settle(compareOrder(old.total, old.items, next), target, index, args, next, offset, target.limit, async () => live.ranking);
      Object.assign(r, { verdict: order.verdict, causes: order.causes });
      if (r.verdict !== 'mismatch') {
        r.verdict = 'explained';
        if (!r.causes.includes('stale_page')) r.causes = [...r.causes, 'stale_page'];
      }
    }
  }
  return { result: r, indexMs, legacyMs };
}

/** Compares the whole order, paging through the index. Used by the offline harness. */
export async function compareWalk(target: CompareTarget, index: CompareIndex, max = 5000): Promise<CompareOutcome> {
  const [{ response: old, ranking }, legacyMs] = await timed(() => target.legacy());
  const [{ response, args }, indexMs] = await timed(() => target.indexed(paritySort(target.sort)));
  const rows: Array<[string, string]> = [];
  let total = 0;
  for (let offset = 0; offset < max; offset += 100) {
    const p = await index.comparePage({ ...args, sort: paritySort(target.sort), offset, limit: 100, total: offset ? total : undefined });
    total = p.total;
    rows.push(...p.rows);
    if (p.rows.length < 100 || rows.length >= total) break;
  }
  const limit = rows.length >= max ? rows.length : Infinity;
  const left: InventoryItem[] = ranking.ranked.slice(0, limit);
  const next = { total, rows };
  const r = await settle(compareOrder(ranking.total, left, next), target, index, args, next, 0, limit, async () => ranking);
  const duplicates = rows.length - new Set(rows.map(([, item]) => item)).size;
  if (duplicates) { r.verdict = 'mismatch'; r.causes = []; }
  const top = Math.min(50, limit);
  const r50 = { total, rows: rows.slice(0, top) };
  const head = compareOrder(ranking.total, left.slice(0, top), r50);
  const topOverlap = head.size ? head.overlap / head.size : 1;
  if (target.sort === 'recommended') {
    r.retune = retuneEffect(r50, await index.comparePage({ ...args, sort: 'recommended', offset: 0, limit: top, total }));
  }
  return { result: withFields(r, old, response), indexMs, legacyMs, walked: rows.length, duplicates, topOverlap };
}
