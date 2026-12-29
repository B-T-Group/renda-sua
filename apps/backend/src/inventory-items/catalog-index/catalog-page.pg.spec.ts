import { normalizeCity, sameCountryAndState } from '../../common/same-region.util';
import { preferInStockListings, sortDiscovery } from '../discovery/discovery-sort.util';
import { CatalogFixture, catalogPgEnabled } from './catalog-index.test-util';

function hav(a: number, b: number, c: number, d: number) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

(catalogPgEnabled() ? describe : describe.skip)('catalog_page on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  const origin = { lat: 4.05, lng: 9.7, country: 'CM', state: 'Littoral Region', city: 'douala' };
  let all: any[];
  let brand: string;
  let near1: string;
  let mean: number;
  let seed = 7;
  const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);

  const page = async (args: object) =>
    (await f.rows('SELECT result FROM catalog_page($1)', [{ country: 'CM', limit: 100, include_unavailable: true, diversify: false, ...args }]))[0].result;
  const ids = (r: any) => r.rows.map((x: string[]) => x[0]);

  /** The original in-memory algorithm over the same inputs. */
  function expected(sort: any, keep: (r: any) => boolean = () => true, opts: { near?: boolean; inv?: string[]; cat?: number } = {}) {
    const rows = all.filter(keep).map((r) => {
      const m = opts.near && r.city === 'Douala' && r.lat != null ? hav(origin.lat, origin.lng, r.lat, r.lng) : undefined;
      let rel = r.rel_base + (opts.inv?.includes(r.id) ? 500 : 0) + (opts.cat === r.category_id ? 20 : 0);
      if (m != null) rel += Math.max(0, 50 - m / 1000);
      rel *= r.reliability_mult;
      if (m != null && r.max_delivery_m && m > r.max_delivery_m) rel *= 0.25;
      return { ...r, rel, m, computed_available_quantity: r.stock_rank ? 0 : 1, created_at: r.created_at.toISOString(),
        rating_count: r.rating_count || null, avg_rating: r.avg_rating == null ? null : Number(r.avg_rating) };
    });
    const winners = new Map<string, any>();
    for (const r of preferInStockListings(rows) as any[]) {
      const w = winners.get(r.item_id);
      const better = !w || r.rel > w.rel || (r.rel === w.rel && (+r.k_created < +w.k_created || (r.k_created === w.k_created && r.id < w.id)));
      if (better) winners.set(r.item_id, r);
    }
    const list = [...winners.values()];
    const legacy = sort === 'recommended_legacy';
    const firstListed = new Map(all.map((r) => [r.item_id, -Number(r.k_listed)]));
    return sortDiscovery(list, legacy ? 'recommended' : sort, {
      firstListed,
      ratingMean: mean,
      popularity: new Map(list.map((r) => [r.item_id, { d30: r.orders_30, d90: r.orders_90 }])),
      blendScore: new Map(list.map((r) => {
        const base = -Number(legacy ? r.k_score_legacy : r.k_score);
        const local = r.m == null ? 0 : (legacy ? 2 : 15) * Math.max(0, 1 - r.m / 50000);
        return [r.item_id, base + Math.round(local * 1e6)];
      })),
    }).map((r) => r.id);
  }

  beforeAll(async () => {
    await f.start();
    await f.sync();
    const subs = [await f.category('Electronics'), await f.category('Fashion'), await f.category('Home_Decor')];
    brand = (await f.insert('brands', { name: 'Acme' })).id;
    const col = (await f.insert('collections', { slug: 'summer' })).id;
    const stores = [
      await f.store({ lat: 4.06, lng: 9.71 }),
      await f.store({ lat: 4.15, lng: 9.8, tier: 'restrict' }),
      await f.store({ lat: 4.3, lng: 9.9 }),
      await f.store({}),
      await f.store({ state: 'Centre', city: 'Yaoundé', lat: 3.87, lng: 11.5 }),
    ];
    near1 = stores[0].location;
    const items: string[] = [];
    const base = Date.parse('2026-01-01T00:00:00Z');
    for (let i = 0; i < 70; i++) {
      const st = i % stores.length;
      const l = await f.listing(stores[st].location, subs[i % 3],
        { brand_id: i % 4 ? null : brand, max_delivery_distance: 10 },
        { quantity: rnd(5), buyer_price: 100 * (1 + rnd(20)), created_at: new Date(base + rnd(5) * 1000 + (i % 2) * 0.5e3).toISOString() });
      items.push(l.item);
      if (i % 3) await f.views(l.id, rnd(6));
      if (i % 6 === 0) await f.insert('item_collections', { item_id: l.item, collection_id: col });
      if (i % 9 === 0) await f.insert('rating_aggregates', { entity_id: l.item, total_ratings: 1 + rnd(9), average_rating: 3 + rnd(3) });
      if (i % 7 === 0) await f.insert('catalog_item_sales', { country: 'CM', item_id: l.item, d30: rnd(2), d90: 2 + rnd(3) });
      if (i % 5 === 0) {
        const dup = await f.listing(stores[(st + 1 + (i % 3)) % 5].location, 0, {},
          { item_id: l.item, quantity: rnd(4), created_at: new Date(base + 9000).toISOString() });
        await f.views(dup.id, rnd(4));
      }
    }
    const ca = await f.store({ country: 'CA', state: 'QC', city: 'Montreal' });
    await f.listing(ca.location, 0, {}, { item_id: items[1] });
    await f.sync();
    all = await f.rows(`SELECT c.*, l.lat, l.lng, l.city FROM catalog_listings c JOIN catalog_locations l USING (location_id) WHERE c.country = 'CM'`);
    mean = (await f.rows(`SELECT rating_mean FROM catalog_market_stats WHERE country = 'CM'`))[0].rating_mean;
  });
  afterAll(() => f.stop());

  it.each(['recommended', 'recommended_legacy', 'popular', 'rating', 'newest'])('%s matches the in-memory order across pages', async (sort) => {
    const want = expected(sort);
    expect(want).toHaveLength(70);
    const got: string[] = [];
    for (let offset = 0; offset < 80; offset += 20) {
      const r = await page({ sort, limit: 20, offset });
      expect(r.total).toBe(70);
      got.push(...ids(r));
    }
    expect(got).toEqual(want);
  });

  it('applies stock and filters before choosing a representative', async () => {
    const cases: Array<[object, (r: any) => boolean]> = [
      [{ include_unavailable: false }, (r) => r.sellable],
      [{ state: 'Centre' }, (r) => r.state === 'Centre'],
      [{ category: 'FASH' }, (r) => r.category_id === 2],
      [{ subcategory: 'Fashion sub' }, (r) => r.subcategory_id === 2],
      [{ brand: 'acm' }, (r) => r.brand_id === brand],
      [{ collection: 'summer' }, (r) => r.collection_ids.length > 0],
      [{ min_price: 500, max_price: 1200 }, (r) => +r.buyer_price >= 500 && +r.buyer_price <= 1200],
      [{ currency: 'XAF', min_price: 0 }, (r) => +r.buyer_price >= 0],
      [{ location_id: near1, state: 'Ignored' }, (r) => r.location_id === near1],
      [{ business_id: all[3].business_id }, (r) => r.business_id === all[3].business_id],
      [{ collection: 'nope' }, () => false],
      [{ category: "x'); DROP TABLE items; --" }, () => false],
    ];
    for (const [args, keep] of cases) {
      const want = expected('recommended', keep);
      const r = await page(args);
      expect({ args, total: r.total, ids: ids(r) }).toEqual({ args, total: want.length, ids: want });
    }
  });

  it.each(['recommended', 'recommended_legacy', 'newest'])('%s with distance and history is exact', async (sort) => {
    const inv = all.filter((r, i) => r.is_multi && i % 2 === 0).map((r) => r.id);
    const want = expected(sort, () => true, { near: true, inv, cat: 2 });
    const got: string[] = [];
    for (let offset = 0; offset < 80; offset += 7) {
      got.push(...ids(await page({ sort, origin, limit: 7, offset, history: { inv, item: [], brand: [], cat: [2] } })));
    }
    expect(got).toEqual(want);
  });

  it('normalizes regions like the TypeScript helper', async () => {
    const samples = ['Douala ', 'Région du Littoral', 'North-West Region', 'Québec', 'The Province of X', 'Quebec City',
      'Bafoussam', "N'Djamena", 'city_hall', 'Extrême-Nord', 'State', 'état', 'Côte d’Ivoire', 'regionregion de', 'DOUALA CITY'];
    samples.push('littoral', 'Littoral', 'northwest', 'North West', 'nord', 'Extreme Nord');
    const out = await f.rows('SELECT a, catalog_region_part(a, true) c, catalog_region_part(a, false) s FROM unnest($1::text[]) a', [samples]);
    for (const x of out) {
      expect(x.c).toBe(normalizeCity(x.a));
      expect(x.s).toBe(x.s.trim());
      for (const y of out) {
        expect(x.s !== '' && x.s === y.s).toBe(sameCountryAndState({ country: 'CM', state: x.a }, { country: 'CM', state: y.a }));
      }
    }
  });

  it('refuses to serve when the sync is stale', async () => {
    await f.rows(`UPDATE catalog_sync_state SET heartbeat_at = now() - interval '3 minutes'`);
    expect(await page({})).toEqual({ error: 'stale' });
    await f.tick();
    await f.rows(`INSERT INTO catalog_dirty (kind, ref, enqueued_at) VALUES ('item', gen_random_uuid(), now() - interval '3 minutes')`);
    expect(await page({})).toEqual({ error: 'stale' });
  });
});
