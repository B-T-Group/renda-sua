import { diversifyByStore, greedyDiverse } from '../discovery/store-diversity';
import { CatalogFixture, catalogPgEnabled } from './catalog-index.test-util';

(catalogPgEnabled() ? describe : describe.skip)('store diversity on Postgres', () => {
  jest.setTimeout(120_000);
  const f = new CatalogFixture();
  let seed = 11;
  const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
  const page = async (args: object) =>
    (await f.rows('SELECT result FROM catalog_page($1)', [{ country: 'CM', limit: 100, include_unavailable: true, ...args }]))[0].result;
  const walk = async (args: object, step = 100) => {
    const ids: string[] = [];
    for (let offset = 0; ; offset += step) {
      const r = await page({ ...args, limit: step, offset });
      ids.push(...r.rows.map((x: string[]) => x[0]));
      if (r.rows.length < step) { expect(ids).toHaveLength(r.total); return ids; }
    }
  };
  const origin = { lat: 4.05, lng: 9.7, country: 'CM', state: 'Littoral', city: 'Douala' };
  let byId: Map<string, any>;
  let big: { location: string; business: string };

  async function market(country: string, sizes: number[], soldOutEvery = 0) {
    const subs = [await f.category(`A${country}`), await f.category(`B${country}`)];
    for (const [b, n] of sizes.entries()) {
      const s = await f.store({ country, lat: 4.05 + b * 0.01, lng: 9.7, state: b % 5 === 4 ? 'Centre' : 'Littoral' });
      if (!big) big = s;
      const second = b === 0 ? await f.store({ country, business: s.business, lat: 4.1, lng: 9.7 }) : s;
      await f.rows(`WITH it AS (INSERT INTO items (item_sub_category_id) SELECT CASE WHEN g % 3 = 0 THEN $4::int ELSE $3::int END FROM generate_series(1, $5) g RETURNING id),
        num AS (SELECT id, row_number() OVER () r FROM it)
        INSERT INTO business_inventory (business_location_id, item_id, created_at, quantity)
        SELECT CASE WHEN r % 4 = 0 THEN $2::uuid ELSE $1::uuid END, id, now() - make_interval(mins => ($6 * 600 + r * 7)::int),
               CASE WHEN $7 > 0 AND r % GREATEST($7, 1) = 0 THEN 0 ELSE 5 END FROM num`,
        [s.location, second.location, subs[0], subs[1], n, b, soldOutEvery]);
    }
  }

  beforeAll(async () => {
    await f.start();
    await f.sync();
    await market('CM', [700, ...Array.from({ length: 24 }, (_, i) => 20 + ((i * 13) % 60))]);
    await market('GA', [150, 120, 100, 90, 80, 70, 60, 50], 2);
    await market('TG', [60, 20, 10, 5]);
    await f.sync();
    await f.rows(`UPDATE catalog_listings SET k_score_legacy = -((abs(hashtext(id::text)) % 40) * 1000000)::bigint`);
    await f.rows('ANALYZE');
    byId = new Map((await f.rows('SELECT id, item_id, business_id, location_id, stock_rank FROM catalog_listings')).map((r) => [r.id,
      { id: r.id, item_id: r.item_id, business_location_id: r.location_id, computed_available_quantity: r.stock_rank ? 0 : 1, business_location: { business_id: r.business_id } }]));
  });
  afterAll(() => f.stop());

  it('runs the same greedy re-rank as TypeScript', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    for (let t = 0; t < 40; t++) {
      const m = 1 + (t % 12);
      const keys = Array.from({ length: 20 + rnd(200) }, () => ids[rnd(3) ? 0 : rnd(m)]);
      const limit = t % 2 ? 1000 : 1 + rnd(keys.length);
      const got = (await f.rows('SELECT catalog_diversify($1::uuid[], $2) r', [keys, limit]))[0].r;
      expect(got).toEqual(greedyDiverse(keys, limit).map((i) => i + 1));
    }
  });

  it.each([
    {}, { sort: 'recommended_legacy' }, { origin }, { origin, sort: 'recommended_legacy' }, { state: 'Littoral' }, { category: 'BCM' },
    { country: 'GA' }, { country: 'GA', include_unavailable: false }, { country: 'GA', origin: { ...origin, country: 'GA' } }, { country: 'TG' },
  ])('matches TypeScript across pages: %j', async (args) => {
    const raw = await walk({ ...args, diversify: false });
    const want = diversifyByStore(raw.map((id) => byId.get(id))).map((i) => i.id);
    expect(want).not.toEqual(raw);
    expect(await walk(args)).toEqual(want);
  });

  it('pages stably with odd page sizes and caps the leading business', async () => {
    const ids = await walk({}, 37);
    expect(ids).toEqual(await walk({}));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0, 25).filter((id) => byId.get(id).business_location.business_id === big.business)).toHaveLength(4);
  });

  it('leaves store-scoped requests and other sorts alone', async () => {
    for (const args of [{ location_id: big.location }, { business_id: big.business }, { location_name: 'Loc' }, { business_name: 'Biz' }, { sort: 'newest' }]) {
      expect(await page(args)).toEqual(await page({ ...args, diversify: false }));
    }
  });
});
