import { photoQualitySignal } from '../../catalog-experience/photo-quality';
import { CatalogFixture, catalogPgEnabled } from './catalog-index.test-util';
import { buildPhotoReport, orderByKey } from './catalog-photo-report';

(catalogPgEnabled() ? describe : describe.skip)('photo quality on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  let sub: number, loc: string;
  const rpc = async (fn: string, args: object = {}) => (await f.rows(`SELECT result FROM ${fn}($1)`, [args]))[0].result;
  const queue = (args: object) => rpc('catalog_photo_queue', args);
  const record = (img: any, score: number | null, status = 'scored') => queue({ op: 'record', rows: [{ id: img.id, url: img.image_url, status, score }] });
  const old = { created_at: new Date(Date.now() - 100 * 86_400_000).toISOString() };
  const quality = async (id: string) => { await f.sync(); return (await f.get(id)).photo_quality; };

  beforeAll(async () => {
    await f.start();
    await f.sync();
    sub = await f.category();
    loc = (await f.store()).location;
  });
  afterAll(() => f.stop());

  it('matches the TypeScript curve', async () => {
    const rows = await f.rows('SELECT q, catalog_photo_signal(q) s FROM generate_series(0, 100) q');
    for (const r of rows) expect(r.s).toBeCloseTo(photoQualitySignal(r.q), 12);
    expect((await f.rows('SELECT catalog_photo_signal(NULL) s'))[0].s).toBe(1);
  });

  it('follows the primary photo and its score', async () => {
    const l = await f.listing(loc, sub, {}, old);
    await f.sync();
    expect((await f.get(l.id)).score).toBe(8);
    const a = await f.insert('item_images', { item_id: l.item, display_order: 1 });
    const b = await f.insert('item_images', { item_id: l.item, display_order: 2, image_url: 'https://x/b.jpg' });
    await record(a, 70);
    await record(b, 95);
    expect(await quality(l.id)).toBe(70);
    expect((await f.get(l.id)).score).toBe(2);
    expect((await rpc('catalog_photo_scores_map')).scores).toEqual({ [l.item]: 70 });

    await f.rows(`UPDATE item_images SET image_type = 'main' WHERE id = $1`, [b.id]);
    expect(await quality(l.id)).toBe(95);
    await f.rows(`UPDATE item_images SET alt_text = 'x' WHERE id = $1`, [b.id]);
    expect(await f.rows('SELECT 1 FROM catalog_dirty')).toHaveLength(0);
    await f.rows('DELETE FROM item_images WHERE id = $1', [b.id]);
    expect(await quality(l.id)).toBe(70);

    await f.rows(`UPDATE item_images SET image_url = 'https://x/new.jpg' WHERE id = $1`, [a.id]);
    expect(await quality(l.id)).toBeNull();
    expect((await record(a, 60)).recorded).toBe(0); // measured on the replaced file
    await record({ ...a, image_url: 'https://x/new.jpg' }, 80);
    expect(await quality(l.id)).toBe(80);
    expect((await record({ ...a, image_url: 'https://x/new.jpg' }, 10)).recorded).toBe(0); // idempotent
  });

  it('leases queued images, retries failures and lists only unscored ones for backfill', async () => {
    const l = await f.listing(loc, sub, {}, old);
    const img = await f.insert('item_images', { item_id: l.item });
    const claimed = (await queue({ op: 'claim', limit: 10 })).rows;
    expect(claimed).toEqual([{ id: img.id, url: img.image_url }]);
    expect((await queue({ op: 'claim' })).rows).toEqual([]);
    await record(img, null, 'failed');
    const state = async () => (await f.rows('SELECT status, attempts FROM catalog_photo_scores WHERE image_id = $1', [img.id]))[0];
    expect(await state()).toEqual({ status: 'pending', attempts: 1 });
    for (let i = 0; i < 2; i++) {
      await f.rows('UPDATE catalog_photo_scores SET due_at = now() WHERE image_id = $1', [img.id]);
      await queue({ op: 'claim' });
      await record(img, null, 'failed');
    }
    expect(await state()).toEqual({ status: 'failed', attempts: 3 });

    const pre = await f.insert('item_images', { item_id: l.item });
    await f.rows('DELETE FROM catalog_photo_scores WHERE image_id = $1', [pre.id]);
    expect((await queue({ op: 'backfill' })).rows).toEqual([{ id: pre.id, url: pre.image_url }]);
    expect((await queue({ op: 'backfill', after: pre.id })).rows).toEqual([]);
    expect((await queue({ op: 'backfill', retry_failed: true })).rows).toHaveLength(2);
    await record(pre, null, 'skipped');
    expect((await queue({ op: 'backfill' })).rows).toEqual([]);
  });

  it('backfills only active listings at active, unpaused locations', async () => {
    const mk = async () => {
      const s = await f.store();
      const l = await f.listing(s.location, sub, {}, old);
      const img = await f.insert('item_images', { item_id: l.item });
      await f.rows('DELETE FROM catalog_photo_scores WHERE image_id = $1', [img.id]);
      return { ...s, ...l, img: img.id as string };
    };
    const listed = async () => (await queue({ op: 'backfill' })).rows.map((r: any) => r.id);
    const ok = await mk();
    const resumed = await mk();
    await f.rows(`UPDATE business_locations SET accepting_orders = false, paused_until = now() - interval '1 hour' WHERE id = $1`, [resumed.location]);
    const off: Array<[string, (x: any) => string]> = [
      ['UPDATE business_inventory SET is_active = false WHERE id = $1', (x) => x.id],
      ['UPDATE items SET is_active = false WHERE id = $1', (x) => x.item],
      [`UPDATE items SET status = 'deleted' WHERE id = $1`, (x) => x.item],
      ['UPDATE business_locations SET is_active = false WHERE id = $1', (x) => x.location],
      ['UPDATE business_locations SET accepting_orders = false WHERE id = $1', (x) => x.location],
      [`UPDATE businesses SET accepting_orders = false, paused_until = now() + interval '1 day' WHERE id = $1`, (x) => x.business],
    ];
    for (const [q, id] of off) await f.rows(q, [id(await mk())]);
    const loose = await f.insert('item_images', {});
    expect((await queue({ op: 'claim' })).rows).toEqual([{ id: loose.id, url: loose.image_url }]); // new uploads are unfiltered
    await f.rows('DELETE FROM catalog_photo_scores WHERE image_id = $1', [loose.id]);
    expect((await listed()).sort()).toEqual([ok.img, resumed.img].sort());
  });

  it('rescores images measured by an older scorer, once', async () => {
    const l = await f.listing(loc, sub, {}, old);
    const img = await f.insert('item_images', { item_id: l.item });
    await record(img, 60);
    const row = (status: string, score?: number) => [{ id: img.id, url: img.image_url, status, score }];
    const listed = async (version: number) => (await queue({ op: 'backfill', version, limit: 500 })).rows.some((r: any) => r.id === img.id);
    expect(await listed(1)).toBe(false);
    expect(await listed(2)).toBe(true);
    expect((await queue({ op: 'record', version: 2, rows: row('failed') })).recorded).toBe(0);
    expect(await quality(l.id)).toBe(60);
    expect((await queue({ op: 'record', version: 2, rows: row('scored', 85) })).recorded).toBe(1);
    expect(await quality(l.id)).toBe(85);
    expect(await listed(2)).toBe(false);
    expect((await queue({ op: 'record', version: 2, rows: row('scored', 10) })).recorded).toBe(0);
    expect((await record(img, 10)).recorded).toBe(0);
  });

  it('reports movement caused by photo quality', async () => {
    const s = await f.store({ country: 'GA' });
    const a = await f.listing(s.location, sub, {}, old);
    const b = await f.listing(s.location, sub, {}, old);
    await f.views(a.id, 1, 40);
    await f.views(a.id, 1, 100);
    await f.views(b.id, 1, 100);
    await record(await f.insert('item_images', { item_id: a.item }), 50);
    await f.sync();
    const page = async (sort: string) => (await rpc('catalog_page', { country: 'GA', sort, diversify: false })).rows;
    const rows = await page('recommended');
    const { rows: inputs } = await rpc('catalog_parity_inputs', { country: 'GA', ids: [a.id, b.id], photo: true });
    expect(orderByKey(rows, inputs, (x) => x[14]![0])).toEqual(rows);
    expect(orderByKey(rows, inputs, (x) => x[8])).toEqual(await page('recommended_legacy'));
    const cands: any[] = [a, b].map((l) => ({ id: l.id, item_id: l.item, business_location_id: s.location, computed_available_quantity: 1 }));
    const r = buildPhotoReport(rows, inputs, cands);
    expect(r).toMatchObject({ total: 2, scored: 1, penalised: 1 });
    expect(r.retuned).toMatchObject({ gained: 1, lost: 1, down: [{ id: a.id, photo: 50, was: 1, now: 2 }] });
    expect(r.legacy).toMatchObject({ gained: 1, lost: 1 });
  });
});

(catalogPgEnabled() ? describe : describe.skip)('AI content verdict folded into the photo score on Postgres', () => {
  jest.setTimeout(60_000);
  const f = new CatalogFixture();
  let sub: number, loc: string;
  const rpc = async (fn: string, args: object = {}) => (await f.rows(`SELECT result FROM ${fn}($1)`, [args]))[0].result;
  const queue = (args: object) => rpc('catalog_photo_queue', args);
  const old = { created_at: new Date(Date.now() - 100 * 86_400_000).toISOString() };
  const quality = async (id: string) => { await f.sync(); return (await f.get(id)).photo_quality; };
  beforeAll(async () => { await f.start(); await f.sync(); sub = await f.category(); loc = (await f.store()).location; });
  afterAll(() => f.stop());

  it('uses the lower of technical and AI scores, AI alone when unscored, neutral without AI', async () => {
    const l = await f.listing(loc, sub, {}, old);
    const img = await f.insert('item_images', { item_id: l.item, image_type: 'main' });
    await queue({ op: 'ai_record', rows: [{ id: img.id, url: img.image_url, score: 45, issues: { issues: ['busy_background'] } }] });
    expect(await quality(l.id)).toBe(45); // technical not measured yet: AI alone
    await queue({ op: 'record', rows: [{ id: img.id, url: img.image_url, status: 'scored', score: 100, blur_variance: 500, brightness: 120, width: 900, height: 900, washed_out: true }] });
    expect(await quality(l.id)).toBe(45); // lower of 100 and 45; washed-out has no ranking effect
    expect((await rpc('catalog_photo_scores_map')).scores[l.item]).toBe(45);
    await queue({ op: 'ai_record', rows: [{ id: img.id, url: img.image_url, score: 95, issues: {} }] });
    expect(await quality(l.id)).toBe(95);
    const view = (await queue({ op: 'seller_view', item_id: l.item })).rows;
    expect(view[0]).toMatchObject({ id: img.id, status: 'scored', score: 100, washed_out: true, ai_content_score: 95 });
    await f.rows(`UPDATE item_images SET image_url = 'https://x/replaced.jpg' WHERE id = $1`, [img.id]);
    expect(await quality(l.id)).toBeNull(); // replaced file drops both scores
    expect((await queue({ op: 'ai_record', rows: [{ id: img.id, url: img.image_url, score: 10 }] })).recorded).toBe(0);
  });

  it('requeues failed rows for the worker', async () => {
    const l = await f.listing(loc, sub, {}, old);
    const img = await f.insert('item_images', { item_id: l.item, image_type: 'main' });
    await f.rows(`UPDATE catalog_photo_scores SET status = 'failed', attempts = 3, due_at = NULL WHERE image_id = $1`, [img.id]);
    expect((await queue({ op: 'requeue_failed', dry_run: true })).requeued).toBe(1);
    expect((await queue({ op: 'requeue_failed' })).requeued).toBe(1);
    expect((await queue({ op: 'claim', limit: 50 })).rows.map((r: any) => r.id)).toContain(img.id);
  });

  it('down and up apply cleanly', async () => {
    const { migrationSql } = await import('./catalog-index.test-util');
    await f.rows(migrationSql('20261230030000_photo_quality_upload_checks', 'down'));
    await f.rows(migrationSql('20261230030000_photo_quality_upload_checks', 'up'));
  });
});
