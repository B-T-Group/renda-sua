import { listingRankSignals } from '../../catalog-experience/catalog-listing-rank';
import { scoreCatalogCandidate } from '../../catalog-experience/catalog-ranking.weights';
import { DISCOVERY_NEW_SORTS, firstListedByItem, marketMeanRating, sortDiscovery, type DiscoveryNewSort } from '../discovery/discovery-sort.util';
import { CATALOG_MIGRATIONS, CatalogFixture, catalogPgEnabled, migrationSql } from './catalog-index.test-util';
import { compareOrder, explainOrder, paritySort, type LegacyRanking, type ParityInputs } from './catalog-parity';

(catalogPgEnabled() ? describe : describe.skip)('catalog parity on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  const items: any[] = [];
  const rpc = async (fn: string, args: object) => (await f.rows(`SELECT result FROM ${fn}($1)`, [args]))[0].result;
  const popularity = new Map<string, { d30: number; d90: number }>();

  const legacy = (list: any[], sort: DiscoveryNewSort): LegacyRanking => {
    const mean = marketMeanRating(list);
    return { total: list.length, candidates: list, popularity, repScore: () => 1, ranked: sortDiscovery(list, sort, {
      ratingMean: mean, popularity, firstListed: firstListedByItem(list),
      blendScore: new Map(list.map((i) => [i.item_id, scoreCatalogCandidate(listingRankSignals(i, 0, { ratingMean: mean }))])) }) };
  };
  const compare = async (list: any[], sort: DiscoveryNewSort, args: object = {}) => {
    const l = legacy(list, sort);
    const next = await rpc('catalog_page', { country: 'CM', sort: paritySort(sort), limit: 100, diversify: false, ...args });
    const r = compareOrder(l.total, l.ranked, next);
    const inputs: ParityInputs = await rpc('catalog_parity_inputs', { country: 'CM', ids: list.map((i) => i.id) });
    return { r, causes: r.verdict === 'match' ? [] : explainOrder(l, sort, inputs, next, 0, 100), inputs };
  };

  beforeAll(async () => {
    await f.start();
    await f.sync();
    const subs = [await f.category('Phones'), await f.category('Shoes')];
    const { location } = await f.store();
    for (let i = 0; i < 24; i++) {
      const cat = i % 2;
      const created = new Date(Date.now() - (2 + i * 3) * 86_400_000).toISOString();
      const promo = i === 5 ? { promoted: true } : i === 6 ? { promoted: true, end: '2020-01-01T00:00:00Z' } : null;
      const l = await f.listing(location, subs[cat], {}, { created_at: created, promotion: promo && JSON.stringify(promo) });
      const views = i % 4;
      if (views) await f.views(l.id, views, 3);
      const it: any = { id: l.id, item_id: l.item, cat, created_at: created, computed_available_quantity: 5, viewsCount: views, promotion: promo, avg_rating: null, rating_count: null };
      const rating = i === 0 ? [5, 1] : i === 2 ? [4.5, 60] : i === 1 || i === 3 ? [2, 80] : null;
      if (rating) {
        await f.insert('rating_aggregates', { entity_id: l.item, average_rating: rating[0], total_ratings: rating[1] });
        await f.rows(`UPDATE rating_aggregates SET updated_at = now() - interval '1 day'`);
        Object.assign(it, { avg_rating: rating[0], rating_count: rating[1] });
      }
      if (i % 7 === 0) {
        await f.insert('catalog_item_sales', { country: 'CM', item_id: l.item, d30: 1, d90: 2 });
        popularity.set(l.item, { d30: 1, d90: 2 });
      }
      items.push(it);
    }
    await f.sync();
  });
  afterAll(() => f.stop());

  it('gives unrated listings no legacy rating points', async () => {
    const l = items[23];
    expect(-Number((await f.get(l.id)).k_score_legacy)).toBe((l.viewsCount + 1) * 1e6);
  });

  it.each(DISCOVERY_NEW_SORTS)('%s matches the original comparators for the whole market', async (sort) => {
    const { r, causes } = await compare(items, sort);
    expect(r.total).toEqual({ old: 24, new: 24 });
    expect(causes?.filter((c) => c !== 'rounding')).toEqual([]);
  });

  it('explains the market mean inside a filter', async () => {
    const { r, causes } = await compare(items.filter((i) => i.cat === 0), 'rating', { category: 'Phones' });
    expect(r.verdict).toBe('mismatch');
    expect(causes).toEqual(['market_mean']);
  });

  it('explains a view the sync has not picked up yet', async () => {
    const i = items[8];
    const { causes } = await compare(items.map((x) => (x === i ? { ...x, viewsCount: 40 } : x)), 'recommended');
    expect(causes).toBeNull();
    await f.rows(`INSERT INTO item_view_events (inventory_item_id) SELECT $1 FROM generate_series(1, 40)`, [i.id]);
    const after = await compare(items.map((x) => (x === i ? { ...x, viewsCount: 40 } : x)), 'recommended');
    expect(after.inputs.rows[i.id][12]).toContain('views');
    expect(after.causes).toContain('signal_lag');
  });

  it('lists markets and re-applies cleanly', async () => {
    expect((await rpc('catalog_parity_inputs', { markets: true })).markets).toEqual({ CM: 24 });
    const m = CATALOG_MIGRATIONS.find((n) => n.endsWith('_catalog_parity_inputs'))!;
    await f.rows(migrationSql(m, 'down'));
    await f.sync();
    expect(-Number((await f.get(items[23].id)).k_score_legacy)).toBe((items[23].viewsCount + 2) * 1e6);
    await f.rows(migrationSql(m));
    await f.sync();
    expect(-Number((await f.get(items[23].id)).k_score_legacy)).toBe((items[23].viewsCount + 1) * 1e6);
  });
});
