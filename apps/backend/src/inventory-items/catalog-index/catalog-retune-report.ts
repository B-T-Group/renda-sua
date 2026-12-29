import { diversityKey } from '../discovery/store-diversity';
import type { InventoryItem } from '../inventory-items.service';
import type { CompareIndex, CompareTarget } from './catalog-compare';

type Row = [string, string];
export interface Variety { stores: number; largestStore: number; businesses?: number; largestBusiness?: number }
export interface RetuneWindow {
  size: number;
  /** Items present in both the previous and the retuned window. */
  overlap: number;
  /** Positions holding a different item. */
  moved: number;
  before: Variety;
  after: Variety;
}
export interface RetuneReport {
  total: number;
  top20: RetuneWindow;
  top50: RetuneWindow;
  /** Retuned top 20 with each item's previous position (1-based). */
  top: Array<{ rank: number; was: number | null; id: string; name?: string; store?: string }>;
  /** Variety without and with the per-business cap, for each scoring. */
  diversity?: Record<'legacy' | 'retuned', Record<'top20' | 'top50', { before: Variety; after: Variety }>>;
}

function variety(rows: Row[], store: (id: string) => string): Variety {
  const n = new Map<string, number>();
  for (const [id] of rows) n.set(store(id), (n.get(store(id)) ?? 0) + 1);
  return { stores: n.size, largestStore: Math.max(0, ...n.values()) };
}

export function retuneWindow(before: Row[], after: Row[], n: number, store: (id: string) => string): RetuneWindow {
  const a = before.slice(0, n);
  const b = after.slice(0, n);
  const seen = new Set(a.map(([, item]) => item));
  const size = Math.max(a.length, b.length);
  let moved = 0;
  for (let i = 0; i < size; i++) if (a[i]?.[1] !== b[i]?.[1]) moved++;
  return { size, overlap: b.filter(([, item]) => seen.has(item)).length, moved, before: variety(a, store), after: variety(b, store) };
}

export function buildRetuneReport(total: number, before: Row[], after: Row[], candidates: InventoryItem[]): RetuneReport {
  const byId = new Map<string, any>(candidates.map((c) => [c.id, c]));
  const store = (id: string) => String(byId.get(id)?.business_location_id ?? id);
  const was = new Map(before.map(([, item], i) => [item, i + 1]));
  return {
    total,
    top20: retuneWindow(before, after, 20, store),
    top50: retuneWindow(before, after, 50, store),
    top: after.slice(0, 20).map(([id, item], i) => ({
      rank: i + 1, was: was.get(item) ?? null, id,
      name: byId.get(id)?.item?.name, store: byId.get(id)?.business_location?.business?.name,
    })),
  };
}

export function diversityOf(rows: Row[], n: number, candidates: Map<string, InventoryItem>): Variety {
  const head = rows.slice(0, n);
  const s = variety(head, (id) => String(candidates.get(id)?.business_location_id ?? id));
  const b = variety(head, (id) => { const c = candidates.get(id); return c ? diversityKey(c) : id; });
  return { ...s, businesses: b.stores, largestBusiness: b.largestStore };
}

/** Offline harness: how the retune (without the cap) and the cap change one request's Recommended list. */
export async function retuneReport(target: CompareTarget, index: CompareIndex, candidates: InventoryItem[], max = 5000): Promise<RetuneReport> {
  const served = (await target.indexed('recommended')).args;
  const args = { ...served, diversify: false };
  const after = await index.comparePage({ ...args, sort: 'recommended', offset: 0, limit: 50 });
  const wanted = new Set(after.rows.slice(0, 20).map(([, item]) => item));
  const before: Row[] = [];
  for (let offset = 0; offset < Math.min(max, after.total); offset += 100) {
    const p = await index.comparePage({ ...args, sort: 'recommended_legacy', offset, limit: 100, total: after.total });
    before.push(...p.rows);
    for (const [, item] of p.rows) wanted.delete(item);
    if (!wanted.size || p.rows.length < 100) break;
  }
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const effect = (raw: Row[], capped: Row[]) => ({
    top20: { before: diversityOf(raw, 20, byId), after: diversityOf(capped, 20, byId) },
    top50: { before: diversityOf(raw, 50, byId), after: diversityOf(capped, 50, byId) },
  });
  const capped = (sort: string) => index.comparePage({ ...served, sort, offset: 0, limit: 50, total: after.total });
  const [legacyCapped, retunedCapped] = [await capped('recommended_legacy'), await capped('recommended')];
  return { ...buildRetuneReport(after.total, before, after.rows, candidates),
    diversity: { legacy: effect(before, legacyCapped.rows), retuned: effect(after.rows, retunedCapped.rows) } };
}
