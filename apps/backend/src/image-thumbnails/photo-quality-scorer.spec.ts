import sharp from 'sharp';
import { photoQualitySignal, scoreRecommended } from '../catalog-experience/photo-quality';
import { DiscoverySignalsService } from '../inventory-items/discovery/discovery-signals.service';
import { PHOTO_SCORER_VERSION, photoQueue, backfillPhotos, measurePhoto, ownPhotoUrl, rankPhotoScore, scorePhoto, type PhotoJob } from './photo-quality-scorer';
import { PhotoQualityWorkerService } from './photo-quality-worker.service';

const flat = (v: number, n = 900) => sharp({ create: { width: n, height: n, channels: 3, background: { r: v, g: v, b: v } } }).png().toBuffer();
async function checker(n = 900) {
  const px = Buffer.alloc(n * n);
  for (let i = 0; i < px.length; i++) px[i] = (Math.floor((i % n) / 16) + Math.floor(i / n / 16)) % 2 ? 200 : 60;
  return sharp(px, { raw: { width: n, height: n, channels: 1 } }).png().toBuffer();
}
const URL_OK = 'https://rendasua-uploads.s3.ca-central-1.amazonaws.com/a.png';

it('maps scores to the documented curve and weights', () => {
  expect([null, 100, 90, 80, 70, 60, 50, 0].map((q) => 8 * photoQualitySignal(q))).toEqual([8, 8, 8, 5, 2, 1, 0, 0]);
  expect(scoreRecommended({ popularity: 28 }, 0)).toBeCloseTo(24, 9);
  expect(scoreRecommended({ freshness: 1, promotion: 1, rating: 1, local: 1 }, 100)).toBeCloseTo(8 / 12 + 5 + 1 + 2 + 1.6, 9);
});

it('deducts for blur, darkness and low resolution only', () => {
  const m = { width: 1000, height: 1000, blurVariance: 500, brightness: 128 };
  expect(rankPhotoScore(m)).toBe(100);
  expect(rankPhotoScore({ ...m, brightness: 250 })).toBe(100);
  expect(rankPhotoScore({ ...m, blurVariance: 20 })).toBe(60);
  expect(rankPhotoScore({ ...m, brightness: 20 })).toBe(60);
  expect(rankPhotoScore({ ...m, width: 550 })).toBe(100);
  expect(rankPhotoScore({ ...m, width: 400 })).toBe(100);
  expect(rankPhotoScore({ ...m, width: 312 })).toBe(90);
  expect(rankPhotoScore({ ...m, height: 224 })).toBe(80);
  expect(rankPhotoScore({ ...m, height: 100 })).toBe(80);
  expect(rankPhotoScore({ ...m, height: 100, blurVariance: 20 })).toBe(40);
});

it('measures real pixels', async () => {
  expect(rankPhotoScore(await measurePhoto(await checker()))).toBe(100);
  expect(rankPhotoScore(await measurePhoto(await flat(128)))).toBe(60);
  expect(rankPhotoScore(await measurePhoto(await flat(10)))).toBe(20);
});

it('fetches only from our bucket', async () => {
  expect(ownPhotoUrl(URL_OK, 'rendasua-uploads')).toBe(URL_OK);
  for (const u of ['http://rendasua-uploads.s3.amazonaws.com/a', 'https://rendasua-uploads.s3.evil.com/a', 'https://rendasua-uploads.s3.a.b.amazonaws.com/a', 'https://169.254.169.254/', 'nope'])
    expect(ownPhotoUrl(u, 'rendasua-uploads')).toBeNull();
  const img = await checker();
  expect(await scorePhoto({ id: '1', url: URL_OK }, 'rendasua-uploads', (async () => new Response(new Uint8Array(img))) as any)).toMatchObject({ status: 'scored', score: 100 });
  expect((await scorePhoto({ id: '1', url: URL_OK }, 'rendasua-uploads', (async () => new Response('x', { status: 404 })) as any)).status).toBe('failed');
  expect((await scorePhoto({ id: '1', url: 'https://example.com/a' }, 'rendasua-uploads')).status).toBe('skipped');
});

it('backfills in throttled batches and resumes', async () => {
  const todo = new Set(['1', '2', '3', '4', '5']);
  const queue = async (a: any) => {
    if (a.op === 'backfill') return { rows: [...todo].filter((id) => id > (a.after ?? '')).slice(0, a.limit).map((id) => ({ id, url: id })) };
    a.rows.forEach((r: any) => todo.delete(r.id));
    return { recorded: a.rows.length };
  };
  const score = async (j: PhotoJob) => ({ ...j, status: 'scored' as const, score: 90 });
  const sleep = jest.fn(async () => undefined);
  const o = { batch: 2, concurrency: 2, delayMs: 5, max: 100, sleep };
  expect(await backfillPhotos(queue, score, { ...o, dryRun: true, max: 2 })).toMatchObject({ seen: 2, recorded: 0 });
  expect(await backfillPhotos(queue, score, { ...o, max: 3 })).toMatchObject({ seen: 3, recorded: 3, cursor: '3' });
  expect(sleep).toHaveBeenCalledTimes(1);
  expect(await backfillPhotos(queue, score, o)).toMatchObject({ seen: 2, recorded: 2 });
  expect(await backfillPhotos(queue, score, o)).toMatchObject({ seen: 0 });
});

it('sends the scorer version with every queue call', async () => {
  const mutate = jest.fn(async () => ({ catalog_photo_queue: [{ result: { rows: [] } }] }));
  await photoQueue(mutate)({ op: 'backfill' });
  expect(mutate).toHaveBeenCalledWith(expect.any(String), { args: { version: PHOTO_SCORER_VERSION, op: 'backfill' } });
});

it('stops the backfill when a whole batch fails', async () => {
  const queue = jest.fn(async () => ({ rows: Array.from({ length: 10 }, (_, i) => ({ id: String(i), url: '' })) }));
  await expect(backfillPhotos(queue, async (j) => ({ ...j, status: 'failed' }), { batch: 10, concurrency: 2, delayMs: 0, max: 10 })).rejects.toThrow('every image');
  expect(queue).toHaveBeenCalledTimes(1);
});

it('worker records claimed images and backs off on errors', async () => {
  const wrap = (result: any) => ({ catalog_photo_queue: [{ result }] });
  const executeMutation = jest.fn(async (_q: string, v: any) => wrap(v.args.op === 'claim' ? { rows: [{ id: '1', url: 'u' }] } : { recorded: 1 }));
  const w = new PhotoQualityWorkerService({ executeMutation } as any, { getDefaultBucketName: () => 'b' } as any);
  expect(await w.tick(0, async (j) => ({ ...j, status: 'skipped' }))).toBe(1);
  executeMutation.mockRejectedValueOnce(new Error('down'));
  expect(await w.tick(0)).toBe(0);
  const calls = executeMutation.mock.calls.length;
  await w.tick(1000);
  expect(executeMutation).toHaveBeenCalledTimes(calls);
});

it('caches photo scores and keeps the last ones on failure', async () => {
  const executeQuery = jest.fn(async () => ({ catalog_photo_scores_map: [{ result: { scores: { a: 60 } } }] }));
  const s = new DiscoverySignalsService({ executeQuery } as any);
  expect((await s.getPhotoQuality(0)).get('a')).toBe(60);
  await s.getPhotoQuality(1000);
  expect(executeQuery).toHaveBeenCalledTimes(1);
  executeQuery.mockRejectedValueOnce(new Error('down'));
  expect((await s.getPhotoQuality(400_000)).get('a')).toBe(60);
  await new Promise((r) => setImmediate(r));
  expect((await s.getPhotoQuality(401_000)).get('a')).toBe(60);
  expect(executeQuery).toHaveBeenCalledTimes(2);
});
