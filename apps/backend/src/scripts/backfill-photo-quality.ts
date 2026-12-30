/**
 * Scores existing item photos for the Recommended ranking. Throttled, resumable and idempotent:
 * rerunning skips everything already recorded by this scorer version and rescores older scores. Writes only catalog_photo_scores.
 * Covers only active items with an active listing at an active, unpaused location.
 *
 *   npm run catalog:photo-backfill -- [--dry-run] [--max 1000] [--batch 50] [--concurrency 4]
 *                                     [--delay-ms 1000] [--after <image id>] [--retry-failed]
 *   npm run catalog:photo-backfill -- --requeue-failed [--dry-run] [--max 500]
 *
 * --requeue-failed only hands previously failed images back to the backend worker, which converts
 * HEIC to JPEG (rewriting item_images) and scores them, 20 every 30 seconds.
 * The normal backfill leaves HEIC files alone for that reason.
 *
 * Needs HASURA_GRAPHQL_ENDPOINT and HASURA_GRAPHQL_ADMIN_SECRET.
 */
import { parseArgs } from 'util';
import { GraphQLClient } from 'graphql-request';
import { backfillPhotos, photoQueue, scorePhoto } from '../image-thumbnails/photo-quality-scorer';
import { convertHeicToJpeg, isHeicBuffer } from '../image-thumbnails/heic-convert.util';

const { values: o } = parseArgs({ options: {
  'dry-run': { type: 'boolean', default: false }, 'retry-failed': { type: 'boolean', default: false },
  'requeue-failed': { type: 'boolean', default: false },
  max: { type: 'string', default: '100000' }, batch: { type: 'string', default: '50' },
  concurrency: { type: 'string', default: '4' }, 'delay-ms': { type: 'string', default: '1000' },
  after: { type: 'string' },
} });
const num = (v: string, lo: number, hi: number) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) { console.error(`Invalid value ${v} (expected ${lo}-${hi})`); process.exit(2); }
  return n;
};
const endpoint = process.env.HASURA_GRAPHQL_ENDPOINT;
const secret = process.env.HASURA_GRAPHQL_ADMIN_SECRET;
if (!endpoint || !secret) { console.error('Set HASURA_GRAPHQL_ENDPOINT and HASURA_GRAPHQL_ADMIN_SECRET.'); process.exit(2); }
const gql = new GraphQLClient(endpoint, { headers: { 'x-hasura-admin-secret': secret } });
const bucket = process.env.S3_BUCKET_NAME || 'rendasua-uploads';

const queue = photoQueue((q, v) => gql.request(q, v));
const fail = (e: any) => { console.error(String(e?.response?.errors?.[0]?.message ?? e?.message ?? e).slice(0, 300)); process.exit(1); };
// A dry run measures HEIC in memory. A real run must not mark HEIC scored without converting it.
const normalize = async (_j: unknown, bytes: Buffer) => {
  if (!isHeicBuffer(bytes)) return null;
  if (!o['dry-run']) throw new Error('HEIC left for --requeue-failed');
  const jpeg = await convertHeicToJpeg(bytes);
  return jpeg ? { bytes: jpeg } : null;
};

if (o['requeue-failed']) {
  queue({ op: 'requeue_failed', limit: Math.min(500, num(o.max!, 1, 1_000_000)), dry_run: o['dry-run'] })
    .then((r) => console.log(JSON.stringify({ ...r, dryRun: o['dry-run'] }))).catch(fail);
} else backfillPhotos(queue, (j) => scorePhoto(j, bucket, fetch, normalize), {
  max: num(o.max!, 1, 1_000_000), batch: num(o.batch!, 1, 200), concurrency: num(o.concurrency!, 1, 8),
  delayMs: num(o['delay-ms']!, 0, 60_000), after: o.after, retryFailed: o['retry-failed'], dryRun: o['dry-run'],
  onBatch: (s) => console.log(`seen=${s.seen} scored=${s.scored} skipped=${s.skipped} failed=${s.failed} cursor=${s.cursor}`),
}).then(({ scores, ...s }) => {
  const sorted = [...scores].sort((a, b) => a - b);
  console.log(JSON.stringify({ ...s, dryRun: o['dry-run'],
    avg: sorted.length ? Math.round((10 * sorted.reduce((a, b) => a + b, 0)) / sorted.length) / 10 : null,
    median: sorted[sorted.length >> 1] ?? null,
    atLeast90: sorted.filter((x) => x >= 90).length, below70: sorted.filter((x) => x < 70).length }));
}).catch(fail);
