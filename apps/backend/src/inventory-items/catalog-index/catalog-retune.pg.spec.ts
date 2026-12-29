import { CatalogFixture, catalogPgEnabled } from './catalog-index.test-util';

/** Pins the Recommended weights approved on 2026-12-29, as revised that day at 8:55 AM ET. */
(catalogPgEnabled() ? describe : describe.skip)('approved Recommended weights on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  const DAY = 86_400_000;
  const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
  let sub: number;
  let loc: string;

  const score = async (o: Partial<Record<'o30' | 'o90' | 'v30' | 'v90' | 'age' | 'n' | 'mult' | 'photo', number>> & { promo?: boolean; avg?: number } = {}) =>
    // A zero photo score isolates the other terms.
    Number((await f.rows('SELECT catalog_rank_score($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) s',
      [o.o30 ?? 0, o.o90 ?? o.o30 ?? 0, o.v30 ?? 0, o.v90 ?? o.v30 ?? 0, o.promo ?? false, o.age ?? 365, o.avg ?? null, o.n ?? 0, o.mult ?? 1, o.photo ?? 0]))[0].s);

  beforeAll(async () => {
    await f.start();
    await f.sync();
    sub = await f.category();
    loc = (await f.store()).location;
  });
  afterAll(() => f.stop());

  it('matches the approved examples', async () => {
    const one = (x: number) => Math.round(x * 10) / 10;
    expect(await score()).toBe(0);
    expect(one(await score({ o30: 1 }))).toBe(11.7);
    expect(one(await score({ o30: 3 }))).toBe(21);
    expect(one(await score({ o30: 10 }))).toBe(29.2);
    expect(one(await score({ o90: 1 }))).toBe(7);
    expect(one(await score({ v30: 1 }))).toBe(4.8);
    expect(one(await score({ v30: 5 }))).toBe(12.5);
    expect(one(await score({ v30: 10 }))).toBe(16.8);
    expect(one(await score({ promo: true }))).toBe(15);
    expect(one(await score({ age: 0 }))).toBe(8);
    expect(one(await score({ age: 30 }))).toBe(4);
    expect(one(await score({ avg: 5, n: 1 }))).toBe(5.8);
    expect(one(await score({ avg: 5, n: 10 }))).toBe(8.3);
    expect(one(await score({ avg: 4, n: 7 }))).toBe(5);
    expect(one(await score({ avg: 3, n: 100000 }))).toBe(0);
  });

  it('follows each curve exactly', async () => {
    expect(await score({ o30: 2, o90: 6 })).toBeCloseTo((35 * 4) / 6, 9);
    expect(await score({ v30: 2, v90: 6 })).toBeCloseTo((24 * Math.log(5)) / Math.log(31), 9);
    expect(await score({ v30: 30 })).toBeCloseTo(24, 9);
    expect(await score({ v30: 5000 })).toBeCloseTo(24, 9);
    expect(await score({ age: 15 })).toBeCloseTo(6, 9);
    expect(await score({ age: 60 })).toBe(0);
    expect(await score({ avg: 2, n: 5 })).toBe(0); // (10 + 20) / 10 = 3
    expect(await score({ avg: 1, n: 50 })).toBe(0);
    expect(await score({ avg: 3.5, n: 5 })).toBeCloseTo(3.75, 9);
    expect(await score({ avg: 5, n: 0 })).toBe(0);
    expect(await score({ promo: true, age: 0, mult: 0.5 })).toBeCloseTo(11.5, 9);
    expect(await score({ photo: 100 })).toBe(8);
    expect(await score({ photo: 70, mult: 0.5 })).toBe(1);
    expect(Number((await f.rows('SELECT catalog_rank_score(0,0,0,0,false,365,null,0,1) s'))[0].s)).toBe(8);
  });

  it('counts only live promotions and deals, once', async () => {
    const mk = (promotion: object | null) => f.listing(loc, sub, {}, { created_at: ago(100), promotion: promotion && JSON.stringify(promotion) });
    const live = await mk({ promoted: true, start: ago(1), end: ago(-1) });
    const off = [await mk({ promoted: true, end: ago(1) }), await mk({ promoted: true, start: ago(-1) }), await mk({ promoted: false }), await mk({ sponsored: true })];
    const deal = await mk(null);
    for (const l of [live, deal]) await f.insert('item_deals', { inventory_item_id: l.id, start_at: ago(1), end_at: ago(-1) });
    await f.sync();
    expect((await f.get(live.id)).score).toBe(23);
    expect((await f.get(deal.id)).score).toBe(23);
    for (const l of off) expect((await f.get(l.id)).score).toBe(8);
    expect(-Number((await f.get(live.id)).k_score_legacy)).toBe(7.6e6);
  });

  it.each([['demote', 0.5], ['restrict', 0.5], ['suspend', 0.5], ['ok', 1], ['warn', 1]])('reliability tier %s multiplies by %d', async (tier, m) => {
    const s = await f.store({ tier: tier as string });
    const l = await f.listing(s.location, sub, {}, { created_at: ago(100), promotion: JSON.stringify({ promoted: true }) });
    await f.sync();
    expect((await f.get(l.id)).score).toBe(23 * (m as number));
  });

  it('adds up to 15 for distance, in the same city only', async () => {
    const origin = { lat: 10, lng: 10, country: 'GA', state: 'Estuaire', city: 'Libreville' };
    const far = await f.store({ country: 'GA', state: 'Estuaire', city: 'Owendo', lat: 10, lng: 10 });
    const rival = await f.listing(far.location, sub);
    const set = (id: string, key: number) => f.rows('UPDATE catalog_listings SET k_score = $2 WHERE id = $1', [id, -key]);
    for (const km of [0, 10, 25, 49, 60]) {
      const lat = 10 + ((km * 1000) / 6371000) * (180 / Math.PI);
      const s = await f.store({ country: 'GA', state: 'Estuaire', city: 'Libreville', lat, lng: 10 });
      const l = await f.listing(s.location, sub);
      await f.sync();
      await f.rows(`UPDATE catalog_listings SET k_score = 0 WHERE country = 'GA'`);
      const bonus = Math.round(15 * Math.max(0, 1 - km / 50) * 1e6);
      const first = async () => (await f.rows('SELECT result FROM catalog_page($1)', [{ country: 'GA', origin, limit: 1, diversify: false }]))[0].result.rows[0][0];
      const base = 20e6;
      await set(l.id, base);
      await set(rival.id, base + bonus - 10);
      expect(await first()).toBe(l.id);
      await set(rival.id, base + bonus + 10);
      expect(await first()).toBe(rival.id);
      await f.rows('DELETE FROM business_inventory WHERE id = $1', [l.id]);
    }
  });
});
