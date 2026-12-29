import { CATALOG_MIGRATIONS, CatalogFixture, catalogPgEnabled, migrationSql } from './catalog-index.test-util';

(catalogPgEnabled() ? describe : describe.skip)('catalog sync on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  let sub: number;
  let s: Awaited<ReturnType<CatalogFixture['store']>>;
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  beforeAll(async () => {
    await f.start();
    sub = await f.category();
    s = await f.store();
    await f.rows(`WITH i AS (INSERT INTO items (item_sub_category_id) SELECT $1 FROM generate_series(1, 25) RETURNING id)
      INSERT INTO business_inventory (business_location_id, item_id) SELECT $2, id FROM i`, [sub, s.location]);
    await f.rows('DELETE FROM catalog_dirty');
  });
  afterAll(() => f.stop());

  const queued = async () => (await f.rows('SELECT count(*)::int n FROM catalog_dirty'))[0].n;

  it('backfills in batches and publishes stats', async () => {
    expect(await f.tick(10)).toMatchObject({ sweeping: true });
    expect((await f.rows('SELECT count(*)::int n FROM catalog_listings'))[0].n).toBe(10);
    expect((await f.rows('SELECT backfilled_at FROM catalog_sync_state'))[0].backfilled_at).toBeNull();
    await f.tick(10);
    expect(await f.tick(10)).toMatchObject({ sweeping: false, drift: null });
    expect((await f.rows('SELECT total_all, total_sellable FROM catalog_market_stats'))[0]).toEqual({ total_all: 25, total_sellable: 25 });
  });

  it('stores only eligible listings in the right lane', async () => {
    const food = await f.category('Restaurant & Cooked Food');
    const dish = await f.listing(s.location, food, { is_cooked_food: true });
    const hidden: Array<{ id: string; item: string }> = [];
    hidden.push(await f.listing(s.location, sub, { moderation_status: 'pending' }));
    hidden.push(await f.listing(s.location, sub, { export_available: true }));
    hidden.push(await f.listing(s.location, sub, { is_cooked_food: true }));
    hidden.push(await f.listing(s.location, sub, {}, { is_active: false }));
    await f.sync();
    expect((await f.get(dish.id)).lane).toBe('food');
    for (const h of hidden) expect(await f.get(h.id)).toBeUndefined();
    await f.rows(`UPDATE items SET moderation_status = 'approved' WHERE id = $1`, [hidden[0].item]);
    await f.sync();
    expect((await f.get(hidden[0].id)).lane).toBe('shop');
  });

  it('ignores unrelated column updates', async () => {
    await f.rows('UPDATE business_inventory SET reorder_point = 3');
    await f.rows('UPDATE businesses SET orders_accepted_count = 9');
    await f.rows(`UPDATE items SET name = 'Renamed'`);
    expect(await queued()).toBe(0);
  });

  it('tracks stock, including stock sold only through variants', async () => {
    const l = await f.listing(s.location, sub);
    await f.sync();
    await f.rows('UPDATE business_inventory SET reserved_quantity = 5 WHERE id = $1', [l.id]);
    await f.sync();
    expect(await f.get(l.id)).toMatchObject({ stock_rank: 1, sellable: false });
    const v = await f.insert('item_variants', { item_id: l.item, quantity: 2 });
    await f.listing(s.location, sub, {}, { item_id: l.item, item_variant_id: v.id, quantity: 2 });
    await f.sync();
    expect(await f.get(l.id)).toMatchObject({ stock_rank: 1, sellable: true });
    await f.rows('UPDATE item_variants SET is_active = false WHERE id = $1', [v.id]);
    await f.sync();
    expect((await f.get(l.id)).sellable).toBe(false);
  });

  it('fans out store, address, business and category changes', async () => {
    const other = await f.store();
    const cat = await f.category('Toys');
    const l = await f.listing(other.location, cat);
    await f.sync();
    await f.rows(`UPDATE addresses SET city = 'Yaoundé', state = 'Centre' WHERE id = $1`, [other.address]);
    await f.rows('UPDATE businesses SET lifecycle_status = $2 WHERE id = $1', [other.business, 'draft']);
    await f.rows(`UPDATE item_categories SET name = 'Restaurant & Cooked Food' WHERE name = 'Toys'`);
    await f.sync();
    expect(await f.get(l.id)).toMatchObject({ state: 'Centre', can_accept_orders: false, lane: 'food' });
    expect((await f.rows('SELECT city FROM catalog_locations WHERE location_id = $1', [other.location]))[0].city).toBe('Yaoundé');
    await f.rows('UPDATE businesses SET is_storefront_visible = false WHERE id = $1', [other.business]);
    await f.sync();
    expect(await f.get(l.id)).toBeUndefined();
    await f.rows('UPDATE businesses SET is_storefront_visible = true WHERE id = $1', [other.business]);
    await f.sync();
    expect(await f.get(l.id)).toBeDefined();
    await f.rows('DELETE FROM businesses WHERE id = $1', [other.business]);
    await f.sync();
    expect(await f.get(l.id)).toBeUndefined();
    expect(await f.rows('SELECT 1 FROM catalog_locations WHERE location_id = $1', [other.location])).toHaveLength(0);
  });

  it('splits an oversized fan-out across calls', async () => {
    await f.rows('UPDATE business_locations SET is_active = false WHERE id = $1', [s.location]);
    expect((await f.tick(10)).queue).toBeGreaterThan(10);
    await f.sync();
    expect(await f.rows('SELECT 1 FROM catalog_listings WHERE location_id = $1', [s.location])).toHaveLength(0);
    await f.rows('UPDATE business_locations SET is_active = true WHERE id = $1', [s.location]);
    await f.sync();
  });

  it('scores with windowed views, sales, ratings and reliability', async () => {
    const l = await f.listing(s.location, sub, {}, { created_at: ago(100) });
    await f.views(l.id, 2);
    await f.views(l.id, 4, 45);
    await f.views(l.id, 50, 120);
    const o = await f.insert('orders', { business_location_id: s.location });
    const c = await f.insert('orders', { business_location_id: s.location, current_status: 'cancelled' });
    await f.insert('order_items', { order_id: o.id, item_id: l.item });
    await f.insert('order_items', { order_id: c.id, item_id: l.item });
    await f.insert('rating_aggregates', { entity_id: l.item, total_ratings: 5, average_rating: 5 });
    await f.rows('UPDATE catalog_sync_state SET sales_at = NULL');
    await f.sync();
    const expected = 35 / 3 + (24 * Math.log(5)) / Math.log(31) + 7.5 + 8;
    const row = await f.get(l.id);
    expect(row).toMatchObject({ views: 56, views_30: 2, views_90: 6, orders_30: 1, k_orders30: -1, k_rcount: -5 });
    expect(row.score).toBeCloseTo(expected, 6);
    expect(Number(row.k_score)).toBe(-Math.round(expected * 1e6));
    expect(Number(row.k_score_legacy)).toBe(-Math.round((56 * (24 / 28) + 1 + 1.6 + 1) * 1e6));
    expect(Number(row.k_bayes)).toBe(-5e9);
    await f.rows(`UPDATE businesses SET reliability_tier = 'demote' WHERE id = $1`, [s.business]);
    await f.sync();
    expect((await f.get(l.id)).score).toBeCloseTo(expected / 2, 6);
    await f.rows(`UPDATE businesses SET reliability_tier = 'ok' WHERE id = $1`, [s.business]);
    await f.rows(`UPDATE orders SET current_status = 'cancelled' WHERE id = $1`, [o.id]);
    await f.rows('UPDATE catalog_sync_state SET sales_at = NULL');
    await f.sync();
    expect((await f.get(l.id)).orders_90).toBe(0);
  });

  it('applies deal and promotion windows on their timers', async () => {
    const l = await f.listing(s.location, sub, {}, { promotion: { promoted: true, end: ago(1) } });
    const bad = await f.listing(s.location, sub, {}, { promotion: { promoted: true, end: '2026-99-99' } });
    const d = await f.insert('item_deals', { inventory_item_id: l.id, start_at: ago(-1), end_at: ago(-2) });
    await f.sync();
    let row = await f.get(l.id);
    expect(row).toMatchObject({ has_deal: false, is_promoted: false });
    expect(row.next_change_at).not.toBeNull();
    expect((await f.get(bad.id)).is_promoted).toBe(true);
    await f.rows('UPDATE item_deals SET start_at = $2 WHERE id = $1', [d.id, ago(1)]);
    await f.rows('DELETE FROM catalog_dirty');
    await f.rows('UPDATE catalog_listings SET next_change_at = now() WHERE id = $1', [l.id]);
    await f.tick();
    row = await f.get(l.id);
    expect(row.has_deal).toBe(true);
  });

  it('marks multi-store items and shares the first-listed date', async () => {
    const other = await f.store({ business: s.business });
    const a = await f.listing(s.location, sub, {}, { created_at: ago(10) });
    await f.sync();
    const b = await f.listing(other.location, sub, {}, { item_id: a.item });
    await f.sync();
    const [ra, rb] = [await f.get(a.id), await f.get(b.id)];
    expect(ra.is_multi && rb.is_multi).toBe(true);
    expect(rb.k_listed).toBe(ra.k_listed);
    await f.rows('DELETE FROM business_inventory WHERE id = $1', [b.id]);
    await f.sync();
    expect((await f.get(a.id)).is_multi).toBe(false);
  });

  it('reports drift in the nightly reconcile and skips unchanged rows', async () => {
    const l = await f.listing(s.location, sub, {}, { created_at: ago(100) });
    await f.sync();
    expect((await f.rows('SELECT catalog_refresh_items(ARRAY[$1::uuid]) n', [l.id]))[0].n).toBe(0);
    await f.rows('UPDATE business_inventory SET buyer_price = 5 WHERE id = $1', [l.id]);
    await f.rows('DELETE FROM catalog_dirty');
    await f.rows(`UPDATE catalog_sync_state SET sweep_finished_at = now() - interval '25 hours'`);
    expect((await f.tick()).drift).toBe(1);
    expect(Number((await f.get(l.id)).buyer_price)).toBe(5);
  });

  it('rolls back cleanly', async () => {
    for (const m of [...CATALOG_MIGRATIONS].reverse()) await f.rows(migrationSql(m, 'down'));
    await f.rows('UPDATE business_inventory SET quantity = 1');
    expect((await f.rows(`SELECT to_regclass('catalog_listings') t`))[0].t).toBeNull();
  });
});
