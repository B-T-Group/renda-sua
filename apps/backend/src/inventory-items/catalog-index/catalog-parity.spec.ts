import { Logger } from '@nestjs/common';
import { listingRankSignals } from '../../catalog-experience/catalog-listing-rank';
import { scoreRecommended } from '../../catalog-experience/photo-quality';
import { firstListedByItem, marketMeanRating, sortDiscovery, type DiscoveryNewSort } from '../discovery/discovery-sort.util';
import { diversifyByStore } from '../discovery/store-diversity';
import { InventoryItemsService } from '../inventory-items.service';
import { comparePage, compareWalk, type CompareTarget } from './catalog-compare';
import { catalogShadowConfig } from './catalog-index.rollout';
import { CatalogIndexService } from './catalog-index.service';
import { diffFields, diffResponses, explainOrder, parityFields, type LegacyRanking, type ParityInputs, type StoredRow } from './catalog-parity';
import { buildParityMatrix } from './catalog-parity-matrix';
import { CatalogShadow, SHADOW_MAX_FAILURES, SHADOW_PAUSE_MS } from './catalog-shadow';

const NOW = Date.now();
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const item = (n: string, o: any = {}): any => ({ id: `i-${n}`, item_id: `t-${n}`, computed_available_quantity: 2,
  created_at: iso(NOW - 100 * DAY), viewsCount: 0, avg_rating: null, rating_count: null, ...o });
const page = (items: any[]) => ({ total: items.length, rows: items.map((i) => [i.id, i.item_id] as [string, string]) });

function legacy(items: any[], sort: DiscoveryNewSort, extra: Partial<LegacyRanking> = {}): LegacyRanking {
  const candidates = extra.candidates ?? items;
  const mean = marketMeanRating(items);
  const ranked = sortDiscovery(items, sort, { firstListed: firstListedByItem(candidates), ratingMean: mean, popularity: extra.popularity,
    blendScore: new Map(items.map((i) => [i.item_id, scoreRecommended(listingRankSignals(i, 0, { ratingMean: mean }), extra.photos?.get(i.item_id))])) });
  return { total: items.length, candidates, ranked, repScore: () => 1, ...extra };
}
const row = (i: any, o: Partial<Record<number, unknown>> = {}): StoredRow => {
  const r: any[] = [0, i.viewsCount, false, i.rating_count ?? 0, i.avg_rating, 0, 0, Date.parse(i.created_at), -1e9, false, NOW, 10, []];
  for (const [k, v] of Object.entries(o)) r[+k] = v;
  return r as StoredRow;
};
const inputs = (items: any[], mean = 0, o: Record<string, Partial<Record<number, unknown>>> = {}): ParityInputs =>
  ({ mean, pending: false, rows: Object.fromEntries(items.map((i) => [i.id, row(i, o[i.id])])) });
const explain = (l: LegacyRanking, sort: DiscoveryNewSort, inp: ParityInputs, order: any[]) => explainOrder(l, sort, inp, page(order), 0, 50, NOW);

describe('explaining differences', () => {
  beforeAll(() => Logger.overrideLogger(false));

  it('rejects an unexplained swap or a different total', () => {
    const items = [item('a', { viewsCount: 9 }), item('b', { viewsCount: 3 })];
    const l = legacy(items, 'recommended');
    expect(explain(l, 'recommended', inputs(items), [items[1], items[0]])).toBeNull();
    expect(explainOrder(l, 'recommended', inputs(items), { ...page(items), total: 5 }, 0, 50)).toBeNull();
    expect(explain(l, 'recommended', inputs(items), l.ranked)).toEqual(['stale_page']);
  });

  it('recognizes the per-market rating mean', () => {
    const items = [item('a', { avg_rating: 4.5, rating_count: 100 }), item('b', { avg_rating: 5, rating_count: 1 })];
    const l = legacy(items, 'rating');
    expect(l.ranked[0].id).toBe('i-b');
    expect(explain(l, 'rating', inputs(items, 3), items)).toEqual(['market_mean']);
  });

  it('recognizes freshness measured at refresh time, within bounds', () => {
    // b's score was stored an hour ago, when b was a little fresher.
    const items = [item('a', { created_at: iso(NOW - 10 * DAY + 60_000) }), item('b', { created_at: iso(NOW - 10 * DAY) })];
    const l = legacy(items, 'recommended');
    expect(explain(l, 'recommended', inputs(items, 0, { 'i-b': { 10: NOW - 3600_000 } }), [items[1], items[0]])).toContain('freshness_lag');
    expect(explain(l, 'recommended', inputs(items, 0, { 'i-b': { 10: NOW - 9 * 3600_000 } }), [items[1], items[0]])).toBeNull();
  });

  it('recognizes score rounding', () => {
    // A 1 mm distance gap is below the stored precision.
    const base = NOW - 400 * DAY;
    const near = (n: string, m: number) => item(n, { created_at: iso(base), distance_value: m });
    const items = [near('a', 10_000), near('b', 9_999.999)];
    const l = legacy(items, 'recommended');
    expect(l.ranked[0].id).toBe('i-b');
    expect(explain(l, 'recommended', inputs(items), items)).toEqual(['rounding']);
  });

  it('accepts an earlier sibling date only for multi-store items', () => {
    const items = [item('a', { created_at: iso(NOW - 90 * DAY) }), item('b')];
    const l = legacy(items, 'newest');
    const earlier = NOW - 200 * DAY;
    expect(explain(l, 'newest', inputs(items, 0, { 'i-a': { 7: earlier, 9: true } }), [items[1], items[0]])).toEqual(['first_listed']);
    expect(explain(l, 'newest', inputs(items, 0, { 'i-a': { 7: earlier } }), [items[1], items[0]])).toBeNull();
  });

  it('accepts another representative only on a tie', () => {
    const a = item('a');
    const a2 = item('a', { id: 'i-a2' });
    const l = legacy([a], 'newest', { candidates: [a, a2] });
    expect(explain(l, 'newest', inputs([a, a2]), [a2])).toEqual(['representative_tie']);
    expect(explain({ ...l, repScore: (i) => (i.id === 'i-a' ? 2 : 1) }, 'newest', inputs([a, a2]), [a2])).toBeNull();
  });

  it('explains differences through the store diversity re-rank', () => {
    const mk = (n: string, b: string, o: any) => item(n, { business_location: { business_id: b }, ...o });
    const items = [mk('a', 'x', { viewsCount: 9 }), mk('b', 'x', { viewsCount: 8 }),
      mk('c', 'y', { created_at: iso(NOW - 10 * DAY + 60_000) }), mk('d', 'z', { created_at: iso(NOW - 10 * DAY) })];
    const base = legacy(items, 'recommended');
    const l = { ...base, scored: base.ranked, ranked: diversifyByStore(base.ranked) };
    expect(l.ranked.map((i) => i.id)).toEqual(['i-a', 'i-b', 'i-c', 'i-d']);
    expect(explain(l, 'recommended', inputs(items, 0, { 'i-d': { 10: NOW - 3600_000 } }), [items[0], items[1], items[3], items[2]])).toContain('freshness_lag');
  });

  it('uses photo quality and explains a stale photo score', () => {
    const items = [item('a', { viewsCount: 1 }), item('b')];
    const l = legacy(items, 'recommended', { photos: new Map([['t-a', 50]]) });
    expect(l.ranked[0].id).toBe('i-b');
    expect(explain(l, 'recommended', inputs(items, 0, { 'i-a': { 13: 100 } }), items)).toBeNull();
    expect(explain(l, 'recommended', inputs(items, 0, { 'i-a': { 12: ['photo'], 13: 100 } }), items)).toEqual(['signal_lag']);
  });

  it('accepts lagging signals only with recent source activity', () => {
    const items = [item('a'), item('b')];
    const l = legacy(items, 'popular', { popularity: new Map([['t-b', { d30: 1, d90: 1 }]]) });
    expect(explain(l, 'popular', inputs(items, 0, { 'i-b': { 12: ['sales'] } }), items)).toEqual(['signal_lag']);
    expect(explain(l, 'popular', inputs(items), items)).toBeNull();
  });
});

describe('response comparison', () => {
  const res = (items: any[], total = items.length): any => ({ items, total, page: 1, limit: 5, totalPages: 1, matched_stores: undefined });
  it('reports paths, ignores undefined and clock drift', () => {
    expect(diffFields({ a: [{ b: 1 }], c: 'x' }, { a: [{ b: 2 }] })).toEqual(['a[].b', 'c']);
    const at = (ms: number) => res([{ id: '1', x: { y: 1 }, food_availability: { refresh_at: iso(ms) } }]);
    expect(diffResponses(res([{ id: '1', z: undefined }]), res([{ id: '1' }]))).toEqual([]);
    expect(diffResponses(at(NOW), at(NOW + 5000))).toEqual([]);
    expect(diffResponses(at(NOW), at(NOW + DAY))).toEqual(['item.food_availability.refresh_at']);
  });
});

describe('comparing paths', () => {
  const items = [item('c', { viewsCount: 50 }), item('b', { viewsCount: 20 }), item('a', { viewsCount: 10 })];
  const l = legacy(items, 'recommended');
  const response = (list: any[], total = list.length): any => ({ items: list, total, page: 1, limit: 50, totalPages: 1 });
  function fake(order: any[], total = order.length) {
    const pick = (a: any) => {
      const o = page(a.sort === 'recommended' ? [...order].reverse() : order).rows;
      return { total, rows: o.slice(a.offset, a.offset + a.limit) };
    };
    const index: any = { comparePage: jest.fn(async (a) => pick(a)), parityInputs: jest.fn(async () => inputs(items)) };
    const target: CompareTarget = { country: 'CM', sort: 'recommended', page: 1, limit: 50,
      legacy: jest.fn(async () => ({ response: response(l.ranked), ranking: l })),
      indexed: async (sort) => { const args: any = { country: 'CM', offset: 0, limit: 53 }; return { response: response(sort === 'recommended_legacy' ? order : [], total), args }; } };
    return { index, target };
  }

  it('separates the retune from parity and skips the reload on a match', async () => {
    const { index, target } = fake(l.ranked);
    const { result } = await comparePage(target, index, response(l.ranked));
    expect(result).toMatchObject({ verdict: 'match', moved: 0, retune: { identical: false, overlap: 3, moved: 2 } });
    expect(target.legacy).not.toHaveBeenCalled();
    expect(parityFields(result)).toMatchObject({ verdict: 'match', overlap_pct: 100, retune_moved: 2 });
  });

  it('treats a stale served page as explained and a real difference as a mismatch', async () => {
    const { index, target } = fake(l.ranked);
    expect((await comparePage(target, index, response([...l.ranked].reverse()))).result).toMatchObject({ verdict: 'explained', causes: ['stale_page'] });
    const stale = response(l.ranked.map((i) => ({ ...i, viewsCount: 0 })));
    expect((await comparePage(target, index, stale)).result).toMatchObject({ verdict: 'explained', causes: ['stale_page'], fields: [] });
    const bad = fake([...l.ranked].reverse());
    expect((await comparePage(bad.target, bad.index)).result).toMatchObject({ verdict: 'mismatch', firstDiff: 0 });
  });

  it('walks the whole list and catches duplicates', async () => {
    const ok = fake(l.ranked);
    expect(await compareWalk(ok.target, ok.index)).toMatchObject({ walked: 3, duplicates: 0, topOverlap: 1, result: { verdict: 'match' } });
    const dup = fake([items[0], items[0], items[1]]);
    expect(await compareWalk(dup.target, dup.index)).toMatchObject({ duplicates: 1, result: { verdict: 'mismatch' } });
  });

  it('throttles and pauses shadow sampling', async () => {
    expect(catalogShadowConfig({ NODE_ENV: 'test' }).rate).toBe(0);
    expect(catalogShadowConfig({ DEPLOYMENT_ENV: 'production' }).rate).toBe(0.02);
    expect(catalogShadowConfig({ DEPLOYMENT_ENV: 'development' }).rate).toBe(0.25);
    expect(catalogShadowConfig({ NODE_ENV: 'development' }).rate).toBe(0);
    const s = new CatalogShadow({ rate: 1, minIntervalMs: 0 }, () => 0.5);
    expect(new CatalogShadow({ rate: 0.1, minIntervalMs: 0 }, () => 0.5).wants()).toBe(false);
    const { index, target } = fake(l.ranked);
    const running = s.run(async () => target, index, response(l.ranked));
    expect(s.wants()).toBe(false);
    await running;
    expect(s.wants()).toBe(true);
    for (let i = 0; i < SHADOW_MAX_FAILURES; i++) await s.run(async () => { throw new Error('stale'); }, index, response([]));
    expect(s.wants()).toBe(false);
    expect(s.wants(Date.now() + SHADOW_PAUSE_MS + 10)).toBe(true);
  });
});

describe('service wiring', () => {
  beforeAll(() => Logger.overrideLogger(false));
  function setup() {
    const rows = [1, 2, 3].map((n) => ({ id: `inv-${n}`, item_id: `item-${n}`, business_location_id: 'l', computed_available_quantity: 3, selling_price: 100 * n,
      created_at: iso(NOW - (100 + n) * DAY),
      item: { id: `item-${n}`, currency: 'XAF', item_tags: [], item_collections: [{ collection: { id: 'c', slug: 'hot' } }], item_sub_category: { name: 'S', item_category: { id: 1, name: 'Electronics' } } },
      business_location: { id: '11111111-1111-4111-8111-111111111111', name: 'L', business_id: 'b', business: { name: 'B' }, address: { country: 'CM', state: 'Littoral', city: 'Douala', latitude: 4, longitude: 9.7 } } }));
    const pages: any[] = [];
    const wheres: string[] = [];
    const hasura: any = { executeQuery: jest.fn(async (q: string, v: any = {}) => {
      if (q.includes('CatalogPage')) { pages.push(v.args); return { catalog_page: [{ result: { total: 3, rows: rows.map((r) => [r.id, r.item_id]) } }] }; }
      if (q.includes('ParityInputs')) return { catalog_parity_inputs: [{ result: { mean: 0, pending: false, rows: {} } }] };
      if (q.includes('ValidateLocationSupport')) return { supported_country_states: [{ id: 1 }] };
      if (q.includes('DistinctCatalogItemCount')) { wheres.push(JSON.stringify(v.where)); return { business_inventory_aggregate: { aggregate: { count: 3 } } }; }
      if (q.includes('CatalogInventoryList')) return { business_inventory: structuredClone(rows) };
      return {};
    }) };
    const index = new CatalogIndexService(hasura);
    const user: any = { getUser: async () => ({ client: { id: 'c1' } }), getUserId: () => 'u1' };
    const geo: any = { reverseGeocode: async () => ({ country_code: 'CM', state: 'Littoral', city: 'Douala' }) };
    const svc = new InventoryItemsService(hasura, user, geo, { get: () => undefined } as any, {} as any, {} as any, undefined, undefined, undefined, undefined, index);
    // These wiring checks use CM as a market still served by the original path.
    (index as any).markets = new Set(['GA', 'TG']);
    return { svc, index, pages, wheres };
  }
  const query: any = { country_code: 'CM', state: 'Littoral', category: 'Elec', min_price: 0, currency: 'XAF', limit: 25, include_unavailable: true,
    origin_lat: 4.01, origin_lng: 9.7, discovery: { sort: 'recommended' } };

  it('rebuilds the same filter and response as the served path', async () => {
    const { svc, wheres, pages } = setup();
    const served = await svc.getInventoryItems(query);
    const target = (await (svc as any).catalogCompareTarget(query)) as CompareTarget;
    expect((await target.legacy()).response).toStrictEqual(served);
    expect(wheres[1]).toBe(wheres[0]);
    expect((await svc.compareCatalogPaths(query, { walk: true }))!.result.verdict).toBe('match');
    expect(pages[0].sort).toBe('recommended_legacy');
    expect(await svc.timeCatalogPaths(query)).toEqual({ oldMs: expect.any(Number), newMs: expect.any(Number) });
    expect(await svc.compareCatalogPaths({ ...query, search: 'abc' })).toBeNull();
    const matrix = buildParityMatrix('CM', await svc.catalogCompareCandidates(query), { history: true });
    expect(matrix.map((c) => c.name)).toEqual(expect.arrayContaining(['all', 'in_stock', 'collection', 'store', 'price_min', 'located', 'history']));
    expect(buildParityMatrix('CM', [])).toHaveLength(12);
  });

  it('shadows unswitched markets only and never throws', async () => {
    const { svc, index, pages } = setup();
    const served = await svc.getInventoryItems(query);
    svc.shadowCompareCatalog(query, served, 10);
    expect(pages).toHaveLength(0);
    (index as any).shadow = new CatalogShadow({ rate: 1, minIntervalMs: 0 });
    const run = jest.spyOn(index, 'runShadow');
    (index as any).markets = new Set(['CM']);
    svc.shadowCompareCatalog(query, served, 10);
    expect(run).not.toHaveBeenCalled();
    (index as any).markets = new Set();
    const log = jest.spyOn((index as any).shadow.logger, 'log');
    svc.shadowCompareCatalog(query, served, 10);
    (served.items[0] as any).client_price = 120; // what the price interceptor does next
    await run.mock.results[0].value;
    expect(log.mock.calls[0][0]).toContain('verdict=match');
    expect(pages.map((p) => p.sort)).toEqual(['recommended_legacy', 'recommended']);
    jest.spyOn(index, 'wantsShadow').mockImplementation(() => { throw new Error('x'); });
    expect(() => svc.shadowCompareCatalog(query, served, 10)).not.toThrow();
  });
});
