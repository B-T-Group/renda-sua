/**
 * Seller-facing photo quality for a draft item, returned inside the existing draft-suggestions
 * response (no new request). Warning only: nothing here blocks publishing.
 */
import { AI_PHOTO_ISSUES, type AiPhotoIssue } from './photo-quality-ai.util';
import { isHeicBuffer } from './heic-convert.util';
import {
  photoIssues, photoQueue, photoRecordRow, scoreBatch, scorePhoto,
  type PhotoIssue, type PhotoQueue, type PhotoResult,
} from './photo-quality-scorer';

export interface SellerPhotoQualityRow {
  id: string;
  url: string;
  status: 'pending' | 'scored' | 'skipped' | 'failed' | null;
  score: number | null;
  blur_variance: number | null;
  brightness: number | null;
  width: number | null;
  height: number | null;
  washed_out: boolean | null;
  ai_content_score: number | null;
  ai_issues: { issues?: unknown } | null;
}

export interface SellerPhotoQuality {
  imageId: string;
  imageUrl: string;
  isMain: boolean;
  /** pending when the server has not finished measuring the photo. */
  status: 'pending' | 'scored' | 'unavailable';
  score: number | null;
  issues: PhotoIssue[];
  aiIssues: AiPhotoIssue[];
}

const INLINE_MAX = 6;
const INLINE_BUDGET_MS = 3000;

export function sellerPhotoIssues(r: SellerPhotoQualityRow): PhotoIssue[] {
  if (r.status !== 'scored' || r.blur_variance == null || r.brightness == null || r.width == null || r.height == null) return [];
  return photoIssues({ blurVariance: r.blur_variance, brightness: r.brightness, width: r.width, height: r.height, washedOut: r.washed_out });
}

/** Rows arrive in ranking order (main photo first). */
export function toSellerPhotoQuality(rows: SellerPhotoQualityRow[]): SellerPhotoQuality[] {
  return rows.map((r, i) => {
    const ai = Array.isArray(r.ai_issues?.issues) ? (r.ai_issues!.issues as unknown[]) : [];
    return {
      imageId: r.id,
      imageUrl: r.url,
      isMain: i === 0,
      status: r.status === 'scored' ? 'scored' : r.status === 'pending' ? 'pending' : 'unavailable',
      score: r.status === 'scored' ? r.score : null,
      issues: sellerPhotoIssues(r),
      aiIssues: AI_PHOTO_ISSUES.filter((x) => ai.includes(x)),
    };
  });
}

async function fillPending(queue: PhotoQueue, rows: SellerPhotoQualityRow[], score: typeof scorePhoto): Promise<void> {
  const pending = rows.filter((r) => r.status === 'pending').slice(0, INLINE_MAX);
  if (!pending.length) return;
  const bucket = process.env.S3_BUCKET_NAME || 'rendasua-uploads';
  const results: PhotoResult[] = await scoreBatch(pending, (r) => score({ id: r.id, url: r.url }, bucket, fetch,
    // HEIC conversion belongs to the worker.
    async (_j, bytes) => { if (isHeicBuffer(bytes)) throw new Error('heic'); return null; }), 3);
  const done = results.filter((r) => r.status === 'scored').map(photoRecordRow);
  if (!done.length) return;
  for (const d of done) Object.assign(rows.find((r) => r.id === d.id)!, d);
  await queue({ op: 'record', rows: done });
}

/** Photo quality for an item's images. Never throws: the review card stays usable. */
export async function loadSellerPhotoQuality(
  mutate: (q: string, v: any) => Promise<any>,
  itemId: string,
  score: typeof scorePhoto = scorePhoto,
  budgetMs = INLINE_BUDGET_MS
): Promise<SellerPhotoQuality[]> {
  try {
    const queue = photoQueue(mutate);
    const rows: SellerPhotoQualityRow[] = (await queue({ op: 'seller_view', item_id: itemId })).rows ?? [];
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      fillPending(queue, rows, score).catch(() => undefined),
      new Promise<void>((r) => { timer = setTimeout(r, budgetMs); }),
    ]);
    clearTimeout(timer);
    return toSellerPhotoQuality(rows);
  } catch {
    return [];
  }
}
