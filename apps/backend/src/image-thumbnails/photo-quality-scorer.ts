/**
 * Free, local photo measurement for ranking. Reuses the image-validation measurements
 * (Laplacian variance, mean brightness, dimensions) and calls no AI or paid service.
 */
import sharp from 'sharp';
import { BLUR_VARIANCE_THRESHOLD, BRIGHTNESS_DARK } from '../image-validation/services/image-quality-analyzer.service';
import { computeLaplacianVariance } from '../image-validation/utils/blur-variance.util';
import { CATALOG_PHOTO_QUEUE } from '../inventory-items/catalog-index/catalog-index.queries';
import { THUMBNAIL_MAX_SOURCE_BYTES, THUMBNAIL_MAX_SOURCE_PIXELS } from './image-thumbnails.types';

export const PHOTO_DEFECT_DEDUCTION = 40;
/** Bump whenever scoring changes, so the backfill rescores older results. v3 applies EXIF rotation and records measurements. */
export const PHOTO_SCORER_VERSION = 3;
export const PHOTO_RESOLUTION_DEDUCTION = 20;
/** Shorter side, in pixels: no deduction from FULL_SIDE up, the full one from MIN_SIDE down. */
export const PHOTO_FULL_SIDE = 400;
export const PHOTO_MIN_SIDE = 224;
const FETCH_TIMEOUT_MS = 15_000;

export interface PhotoMetrics { width: number; height: number; blurVariance: number; brightness: number; washedOut?: boolean }

/**
 * Washed-out product (seller warning only, never ranking): clipped highlights in the central
 * subject region that fade in from near-white, while the border is not a white background.
 */
export const WASHED_OUT_CLIP_LEVEL = 250;
export const WASHED_OUT_CENTER_CLIPPED = 0.2;
export const WASHED_OUT_BORDER_WHITE = 0.5;
export const WASHED_OUT_CENTER_MEAN = 200;
/** Share of the unclipped center that must be near-white. Rejects flat white shapes in graphics. */
export const WASHED_OUT_FADE = 0.18;

export function detectWashedOut(gray: Uint8Array, width: number, height: number): boolean {
  if (width < 8 || height < 8) return false;
  const bx = Math.max(1, Math.round(width * 0.12));
  const by = Math.max(1, Math.round(height * 0.12));
  const cx0 = Math.floor(width * 0.25), cx1 = Math.ceil(width * 0.75);
  const cy0 = Math.floor(height * 0.25), cy1 = Math.ceil(height * 0.75);
  let border = 0, borderWhite = 0, center = 0, centerClipped = 0, centerNear = 0, centerSum = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = gray[y * width + x];
      if (x < bx || x >= width - bx || y < by || y >= height - by) {
        border++;
        if (v >= 245) borderWhite++;
      }
      if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) {
        center++;
        centerSum += v;
        if (v >= WASHED_OUT_CLIP_LEVEL) centerClipped++;
        else if (v >= 220) centerNear++;
      }
    }
  }
  if (!border || !center) return false;
  const unclipped = center - centerClipped;
  return centerClipped / center >= WASHED_OUT_CENTER_CLIPPED
    && centerSum / center >= WASHED_OUT_CENTER_MEAN
    && borderWhite / border < WASHED_OUT_BORDER_WHITE
    && (unclipped === 0 || centerNear / unclipped >= WASHED_OUT_FADE);
}

/** Seller-facing technical issues. Washed-out is a warning only and never changes the score. */
export type PhotoIssue = 'blurry' | 'dark' | 'low_resolution' | 'washed_out';
export function photoIssues(m: Pick<PhotoMetrics, 'width' | 'height' | 'blurVariance' | 'brightness'> & { washedOut?: boolean | null }): PhotoIssue[] {
  const out: PhotoIssue[] = [];
  if (m.blurVariance < BLUR_VARIANCE_THRESHOLD) out.push('blurry');
  if (m.brightness < BRIGHTNESS_DARK) out.push('dark');
  if (Math.min(m.width, m.height) < PHOTO_FULL_SIDE) out.push('low_resolution');
  if (m.washedOut) out.push('washed_out');
  return out;
}
export interface PhotoJob { id: string; url: string }
export interface PhotoResult extends PhotoJob { status: 'scored' | 'skipped' | 'failed'; score?: number; metrics?: PhotoMetrics; convertedFrom?: string }

/** Called with the fetched bytes. Returns replacement bytes (and url) to measure, or null to measure as is. */
export type PhotoNormalizer = (job: PhotoJob, bytes: Buffer) => Promise<{ bytes: Buffer; url?: string } | null>;
export type PhotoQueue = (args: object) => Promise<any>;

/**
 * 100 minus deductions. Blur and darkness cost 40 each, which puts either below 70.
 * Resolution ramps from 0 at 400 px to 20 at 224 px. Bright images are not penalised,
 * because white studio backgrounds read as overexposed.
 */
export function rankPhotoScore(m: PhotoMetrics): number {
  const side = Math.min(m.width, m.height);
  const low = Math.max(0, Math.min(1, (PHOTO_FULL_SIDE - side) / (PHOTO_FULL_SIDE - PHOTO_MIN_SIDE)));
  const score = 100 - PHOTO_RESOLUTION_DEDUCTION * low
    - (m.blurVariance < BLUR_VARIANCE_THRESHOLD ? PHOTO_DEFECT_DEDUCTION : 0)
    - (m.brightness < BRIGHTNESS_DARK ? PHOTO_DEFECT_DEDUCTION : 0);
  return Math.max(0, Math.round(score));
}

export async function measurePhoto(buffer: Buffer): Promise<PhotoMetrics> {
  // EXIF orientation is applied first (version 3), so phone photos are measured as displayed.
  const meta = await sharp(buffer, { limitInputPixels: THUMBNAIL_MAX_SOURCE_PIXELS }).metadata();
  const swapped = (meta.orientation ?? 1) >= 5;
  const { data, info } = await sharp(buffer, { limitInputPixels: THUMBNAIL_MAX_SOURCE_PIXELS }).rotate().flatten({ background: '#ffffff' })
    .resize(512, 512, { fit: 'inside' }).grayscale().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i];
  return {
    width: (swapped ? meta.height : meta.width) ?? 0,
    height: (swapped ? meta.width : meta.height) ?? 0,
    blurVariance: computeLaplacianVariance(data, info.width, info.height),
    brightness: data.length ? sum / data.length : 128,
    washedOut: detectWashedOut(data, info.width, info.height),
  };
}

/** Only our own upload bucket is fetched, as for thumbnails. */
export function ownPhotoUrl(raw: string, bucket: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
    const host = u.hostname;
    const prefix = `${bucket}.s3.`;
    if (!host.startsWith(prefix)) return null;
    return /^([a-z0-9-]+\.)?amazonaws\.com$/.test(host.slice(prefix.length)) ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function fetchPhotoBytes(url: string, get: typeof fetch = fetch): Promise<Buffer | 'skipped' | 'failed'> {
  const res = await get(url, { redirect: 'error', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    return 'failed';
  }
  if (Number(res.headers.get('content-length') ?? 0) > THUMBNAIL_MAX_SOURCE_BYTES) {
    await res.body.cancel();
    return 'skipped';
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of res.body as any) {
    size += c.length;
    if (size > THUMBNAIL_MAX_SOURCE_BYTES) return 'skipped';
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

export async function scorePhoto(
  job: PhotoJob,
  bucket: string,
  get: typeof fetch = fetch,
  normalize?: PhotoNormalizer
): Promise<PhotoResult> {
  const url = ownPhotoUrl(job.url, bucket) ?? ownPhotoUrl(job.url, 'rendasua-uploads');
  if (!url) return { ...job, status: 'skipped' };
  try {
    const bytes = await fetchPhotoBytes(url, get);
    if (typeof bytes === 'string') return { ...job, status: bytes };
    const swapped = normalize ? await normalize(job, bytes) : null;
    const metrics = await measurePhoto(swapped?.bytes ?? bytes);
    const moved = swapped?.url && swapped.url !== job.url ? { url: swapped.url, convertedFrom: job.url } : {};
    return { ...job, ...moved, status: 'scored', score: rankPhotoScore(metrics), metrics };
  } catch {
    return { ...job, status: 'failed' };
  }
}

/** Row shape recorded by catalog_photo_queue record, including the measurements. */
export function photoRecordRow(r: PhotoResult): Record<string, unknown> {
  const m = r.metrics;
  return {
    id: r.id,
    url: r.url,
    status: r.status,
    ...(r.score != null ? { score: r.score } : {}),
    ...(m ? {
      blur_variance: Math.round(m.blurVariance * 100) / 100,
      brightness: Math.round(m.brightness * 100) / 100,
      width: m.width,
      height: m.height,
      washed_out: m.washedOut,
    } : {}),
    ...(r.convertedFrom ? { converted_from: r.convertedFrom } : {}),
  };
}

export const photoQueue = (mutate: (q: string, v: any) => Promise<any>): PhotoQueue => async (args) => {
  const out = (await mutate(CATALOG_PHOTO_QUEUE, { args: { version: PHOTO_SCORER_VERSION, ...args } }))?.catalog_photo_queue?.[0]?.result;
  if (!out) throw new Error('catalog_photo_queue returned nothing');
  return out;
};

export async function scoreBatch(jobs: PhotoJob[], score: (j: PhotoJob) => Promise<PhotoResult>, concurrency: number): Promise<PhotoResult[]> {
  const out: PhotoResult[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await score(jobs[i]);
    }
  }));
  return out;
}

export interface BackfillOptions {
  batch: number; concurrency: number; delayMs: number; max: number; after?: string;
  retryFailed?: boolean; dryRun?: boolean;
  sleep?: (ms: number) => Promise<void>;
  onBatch?: (s: BackfillSummary) => void;
}
export interface BackfillSummary { seen: number; scored: number; skipped: number; failed: number; recorded: number; cursor?: string; scores: number[] }

/** Walks unscored images by id. Each batch is saved, so a rerun resumes where this stopped. */
export async function backfillPhotos(queue: PhotoQueue, score: (j: PhotoJob) => Promise<PhotoResult>, o: BackfillOptions): Promise<BackfillSummary> {
  const s: BackfillSummary = { seen: 0, scored: 0, skipped: 0, failed: 0, recorded: 0, cursor: o.after, scores: [] };
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  while (s.seen < o.max) {
    const limit = Math.min(o.batch, o.max - s.seen);
    const jobs: PhotoJob[] = (await queue({ op: 'backfill', after: s.cursor, limit, retry_failed: !!o.retryFailed })).rows;
    if (!jobs.length) break;
    const results = await scoreBatch(jobs, score, o.concurrency);
    // A whole batch failing points at an outage, not bad images: stop without recording it.
    if (results.length >= 10 && results.every((r) => r.status === 'failed')) throw new Error(`every image in the batch failed; stopped at cursor ${s.cursor ?? 'start'}`);
    if (!o.dryRun) s.recorded += (await queue({ op: 'record', rows: results.map(photoRecordRow) })).recorded;
    for (const r of results) {
      s[r.status]++;
      if (r.score != null) s.scores.push(r.score);
    }
    s.seen += results.length;
    s.cursor = jobs[jobs.length - 1].id;
    o.onBatch?.(s);
    if (jobs.length < limit || s.seen >= o.max) break;
    await sleep(o.delayMs);
  }
  return s;
}
