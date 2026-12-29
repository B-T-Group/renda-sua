import { buyerSortPrice } from '../client-price.interceptor';
import { InventoryItemsService } from '../inventory-items.service';
import { classicComparator, rerankClassic } from './catalog-classic-parity';
import { CLASSIC_SORTS, legacyModeOf, type ClassicSort } from './catalog-index.rollout';
import { CATALOG_MIGRATIONS, CatalogFixture, catalogPgEnabled, migrationSql } from './catalog-index.test-util';
import { explainOrder } from './catalog-parity';

(catalogPgEnabled() ? describe : describe.skip)('classic catalog sorts on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  const svc: any = Object.create(InventoryItemsService.prototype);
  const origin = { lat: 4.05, lng: 9.7, country: 'CM', state: 'Littoral', city: 'Douala' };
  const items: any[] = [];
  let hist: { inv: string[]; item: string[]; brand: string[]; cat: number[] };
  const page = async (args: object) => (await f.rows('SELECT result FROM catalog_page($1)', [{ country: 'CM', include_unavailable: true, limit: 100, ...args }]))[0].result;
  const now = Date.now();
  const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();

  beforeAll(async () => {
    await f.start();
    await f.sync();
    const subs = [await f.category('Phones'), await f.category('Shoes')];
    const brand = (await f.insert('brands', { name: 'B' })).id;
    const stores = [
      { ...(await f.store({ lat: 4.06, lng: 9.71 })), near: true, tier: 'ok' },
      { ...(await f.store({ lat: 4.06, lng: 9.71 })), near: true, tier: 'ok' }, // same point: distance ties
      { ...(await f.store({ lat: 4.12, lng: 9.75, tier: 'restrict' })), near: true, tier: 'restrict' },
      { ...(await f.store({ state: 'Ouest', city: 'Bafoussam', lat: 5.47, lng: 10.4 })), near: false, tier: 'ok' },
      { ...(await f.store()), near: false, tier: 'ok', closed: true },
    ];
    await f.rows("UPDATE businesses SET lifecycle_status = 'draft' WHERE id = $1", [stores[4].business]);
    for (let i = 0; i < 60; i++) {
      const s: any = stores[i % 5];
      const twin = i >= 50 ? items[i - 50] : null;
      const store: any = twin ? stores[(i + 1) % 5] : s;
      const sub = twin ? twin.sub : i % 2;
      const price = 1000 * (1 + (i % 6));
      const qty = i % 9 === 0 ? 0 : 5;
      const created = ago(1 + ((i * 17) % 60) / 4);
      const promo = i === 7 ? { promoted: true } : null;
      const l = await f.listing(store.location, subs[sub], twin ? {} : { brand_id: i % 4 === 0 ? brand : null, max_delivery_distance: 10 },
        { ...(twin && { item_id: twin.item_id }), selling_price: price, buyer_price: price, quantity: qty, created_at: created, promotion: promo && JSON.stringify(promo) });
      const it: any = { id: l.id, item_id: l.item, sub, business_location_id: store.location, selling_price: price, commission_bps: 0,
        computed_available_quantity: qty, created_at: created, promotion: promo, open: !store.closed, near: store.near,
        item: { id: l.item, currency: 'XAF', max_delivery_distance: 10, brand: (twin ? twin.item.brand : i % 4 === 0 ? { id: brand } : null), item_sub_category: { item_category: { id: sub + 1 } } },
        business_location: { business: { reliability_tier: store.tier } }, avg_rating: null, rating_count: null };
      const views = i % 4;
      if (views) await f.views(l.id, views, 2);
      const deals: any = {};
      if (i % 8 === 3) {
        const d = i % 16 === 3 ? { discount_type: 'percentage', discount_value: 15 + i } : { discount_type: 'fixed', discount_value: 700 };
        await f.insert('item_deals', { inventory_item_id: l.id, ...d, start_at: ago(1), end_at: ago(-1) });
        deals[l.id] = { ...d, end_at: ago(-1) };
      }
      if (!twin && i % 5 === 1) {
        await f.insert('rating_aggregates', { entity_id: l.item, average_rating: 3 + (i % 3) * 0.5, total_ratings: 1 + (i % 4) });
        Object.assign(it, { avg_rating: 3 + (i % 3) * 0.5, rating_count: 1 + (i % 4) });
      }
      if (twin) Object.assign(it, { avg_rating: twin.avg_rating, rating_count: twin.rating_count });
      const [{ m }] = await f.rows('SELECT catalog_haversine_m($1, $2, latitude, longitude) m FROM addresses WHERE id = $3', [origin.lat, origin.lng, store.address]);
      it.m = m;
      items.push(svc.attachDealAndViews(it, { [l.id]: views }, deals));
    }
    hist = { inv: [items[10].id], item: [items[10].item_id, items[21].item_id], brand: [brand], cat: [2] };
    await f.sync();
  });
  afterAll(() => f.stop());

  const signals = (h?: typeof hist) => ({ orderedInventoryIds: new Set(h?.inv ?? []), orderedItemIds: new Set(h?.item ?? []),
    orderedBrandIds: new Set(h?.brand ?? []), orderedCategoryIds: new Set(h?.cat ?? []) });
  const pool = (sort: ClassicSort, o: any) => items
    .filter((i) => (o.all !== false || i.computed_available_quantity > 0) && (!['deals', 'top_rated'].includes(sort) || i.open)
      && (o.sub === undefined || i.sub === o.sub) && (!o.loc || i.business_location_id === o.loc))
    .map((i) => (o.near && i.near ? { ...i, distance_value: i.m } : { ...i }));
  const original = async (sort: ClassicSort, list: any[], h?: typeof hist) => {
    const sorted = list;
    const sig = signals(h);
    return sort === 'relevance_stock'
      ? svc.rankForDiscovery({ items: sorted, mode: 'relevance', clientId: null, relevanceSignals: sig })
      : svc.applySortByMode(await svc.pickBestListingPerItem(sorted, legacyModeOf(sort), null, sig), legacyModeOf(sort), null, sig);
  };

  it.each(CLASSIC_SORTS)('%s matches the original comparators, page by page', async (sort) => {
    const variants: any[] = [{}, { near: true }, { near: true, h: hist }, { h: hist, all: false }, { near: true, sub: 1 }, { near: true, h: hist, loc: items[0].business_location_id }];
    for (const o of variants) {
      const want = (await original(sort, pool(sort, o), o.h)).map((i: any) => i.id);
      expect(want.length).toBeGreaterThan(0);
      const args = { sort, include_unavailable: o.all !== false, ...(o.near && { origin }), ...(o.h && { history: o.h }),
        ...(o.sub !== undefined && { category: 'Shoes' }), ...(o.loc && { location_id: o.loc }) };
      const got: string[] = [];
      for (let offset = 0; offset < want.length; offset += 7) {
        const p = await page({ ...args, limit: 7, offset });
        expect(p.total).toBe(want.length);
        got.push(...p.rows.map((r: string[]) => r[0]));
      }
      expect(got).toEqual(want);
    }
  });

  it('rounds the sort price to the minor unit, as buyers see it', async () => {
    for (const currency of ['XAF', 'xof', 'JPY', 'GNF', 'XPF', 'CAD', 'USD']) {
      for (const price of [0, 3.8, 99.5, 8499.1, 1.005, 12.345, 250]) {
        const [{ p }] = await f.rows('SELECT catalog_sort_price($1, $2) p', [price, currency]);
        expect(p).toBe(buyerSortPrice({ selling_price: price, commission_bps: 700, commission_pricing_mode: 'included_in_price', currency }));
      }
    }
    expect((await f.rows("SELECT catalog_sort_price(NULL, 'XAF')::text p"))[0].p).toBe('Infinity');
  });

  it('explains full ties and rejects other differences', async () => {
    const t = ago(0.5);
    await f.rows('UPDATE business_inventory SET created_at = $1 WHERE id = ANY ($2)', [t, items.slice(30, 40).map((i) => i.id)]);
    await f.sync();
    items.slice(30, 40).forEach((i) => (i.created_at = t));
    const list = pool('fastest', { near: true });
    const order = classicComparator('fastest', () => 0);
    const classic = (c: any[], tie: any) => rerankClassic(c, 'fastest', order, tie);
    const ranked = classic(list, (a: any, b: any) => (a.id < b.id ? 1 : -1));
    const next = await page({ sort: 'fastest', origin });
    const legacy: any = { total: ranked.length, candidates: list, ranked, classic, repScore: () => 0 };
    const inputs = { mean: 0, pending: false, rows: {} };
    expect(explainOrder(legacy, 'fastest', inputs, next, 0, 100)).toEqual(['tie_order']);
    expect(explainOrder(legacy, 'fastest', inputs, { ...next, rows: [...next.rows].reverse() }, 0, 100)).toBeNull();
  });

  it('has indexes for the static orders and rolls back cleanly', async () => {
    await f.rows('SET enable_seqscan = off');
    const plan = async (q: string) => (await f.rows('EXPLAIN ' + q)).map((r) => r['QUERY PLAN']).join('\n');
    const from = "FROM catalog_listings c WHERE c.country = 'CM' AND c.lane = 'shop'";
    expect(await plan(`SELECT c.id ${from} AND NOT c.has_deal ORDER BY catalog_sort_price(c.buyer_price, c.currency), c.k_created, c.id LIMIT 5`)).toContain('price_idx');
    expect(await plan(`SELECT c.id ${from} AND c.can_accept_orders ORDER BY -COALESCE(c.avg_rating, 0)::float8, c.k_rcount, c.k_created, c.id LIMIT 5`)).toContain('top_rated_idx');
    expect(await plan(`SELECT c.id ${from} ORDER BY -(c.rel_base * c.reliability_mult), c.k_created, c.id LIMIT 5`)).toContain('rel_idx');
    expect(await plan(`SELECT c.id ${from} ORDER BY c.stock_rank, -(c.rel_base * c.reliability_mult), c.k_created, c.id LIMIT 5`)).toContain('rel_stock_idx');
    await f.rows('RESET enable_seqscan');
    const m = CATALOG_MIGRATIONS.find((n) => n.endsWith('_catalog_classic_sorts'))!;
    await f.rows(migrationSql(m, 'down'));
    await expect(page({ sort: 'cheapest' })).rejects.toThrow('bad sort');
    await f.rows(migrationSql(m));
    expect((await page({ sort: 'cheapest' })).total).toBe(50);
  });
});
