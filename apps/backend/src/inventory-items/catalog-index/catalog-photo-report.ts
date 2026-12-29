import { diversifyByStore } from '../discovery/store-diversity';
import type { InventoryItem } from '../inventory-items.service';
import type { CompareIndex, CompareTarget } from './catalog-compare';
import { diversityOf, retuneWindow, type Variety } from './catalog-retune-report';
import type { StoredRow } from './catalog-parity';

type Row = [string, string];
export interface PhotoMove { id: string; name?: string; store?: string; photo: number | null; was: number; now: number }
export interface PhotoEffect {
  /** Items that moved up or down once photo quality counts. */
  gained: number;
  lost: number;
  top20: { overlap: number; moved: number; before: Variety; after: Variety };
  up: PhotoMove[];
  down: PhotoMove[];
}
export interface PhotoReport { total: number; scored: number; penalised: number; legacy: PhotoEffect; retuned: PhotoEffect }

/** Orders rows the way catalog_page does, without distance. */
export function orderByKey(rows: Row[], inputs: Record<string, StoredRow>, key: (s: StoredRow) => number): Row[] {
  return [...rows].sort(([a, ai], [b, bi]) => {
    const x = inputs[a], y = inputs[b];
    return x[0] - y[0] || key(y) - key(x) || y[7] - x[7] || (ai < bi ? -1 : ai > bi ? 1 : 0);
  });
}

export function photoEffect(before: Row[], after: Row[], inputs: Record<string, StoredRow>, byId: Map<string, InventoryItem>): PhotoEffect {
  const was = new Map(before.map(([id], i) => [id, i + 1]));
  const moves: PhotoMove[] = after.map(([id], i) => {
    const c: any = byId.get(id);
    return { id, name: c?.item?.name, store: c?.business_location?.business?.name, photo: inputs[id]?.[13] ?? null, was: was.get(id)!, now: i + 1 };
  });
  const up = moves.filter((m) => m.now < m.was).sort((a, b) => b.was - b.now - (a.was - a.now));
  const down = moves.filter((m) => m.now > m.was).sort((a, b) => b.now - b.was - (a.now - a.was));
  const w = retuneWindow(before, after, 20, (id) => id);
  return { gained: up.length, lost: down.length, up: up.slice(0, 5), down: down.slice(0, 5),
    top20: { overlap: w.overlap, moved: w.moved, before: diversityOf(before, 20, byId), after: diversityOf(after, 20, byId) } };
}

export function buildPhotoReport(rows: Row[], inputs: Record<string, StoredRow>, candidates: InventoryItem[]): PhotoReport {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const known = rows.filter(([id]) => inputs[id]?.[14] && byId.has(id));
  const served = (key: (s: StoredRow) => number) =>
    diversifyByStore(orderByKey(known, inputs, key).map(([id]) => byId.get(id)!)).map((i) => [i.id, i.item_id] as Row);
  const q = known.map(([id]) => inputs[id][13]).filter((v): v is number => v != null);
  return {
    total: known.length, scored: q.length, penalised: q.filter((v) => v < 90).length,
    legacy: photoEffect(served((s) => s[8] + s[14]![2]), served((s) => s[8]), inputs, byId),
    retuned: photoEffect(served((s) => s[14]![1]), served((s) => s[14]![0]), inputs, byId),
  };
}

/** Offline harness: the served order against the same weights with every photo neutral. */
export async function photoReport(target: CompareTarget, index: CompareIndex, candidates: InventoryItem[], max = 5000): Promise<PhotoReport> {
  const { args } = await target.indexed('recommended');
  const rows: Row[] = [];
  let total: number | undefined;
  for (let offset = 0; offset < max; offset += 100) {
    const p = await index.comparePage({ ...args, sort: 'recommended', diversify: false, offset, limit: 100, total });
    total = p.total;
    rows.push(...p.rows);
    if (p.rows.length < 100) break;
  }
  const inputs = await index.parityInputs({ country: target.country, ids: rows.map(([id]) => id), photo: true });
  return buildPhotoReport(rows, inputs.rows, candidates);
}
