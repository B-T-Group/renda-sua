/**
 * Seller-facing photo quality for a draft item, returned inside the existing draft-suggestions
 * response (no new request). Warning only: nothing here blocks publishing.
 */
import { BLUR_VARIANCE_THRESHOLD, BRIGHTNESS_DARK } from '../image-validation/services/image-quality-analyzer.service';
import { PHOTO_FULL_SIDE, type PhotoIssue } from './photo-quality-scorer';
import { AI_PHOTO_ISSUES, type AiPhotoIssue } from './photo-quality-ai.util';

export interface SellerPhotoQualityRow {
  id: string;
  url: string;
  item_id: string | null;
  image_type: string | null;
  display_order: number | null;
  status: 'pending' | 'scored' | 'skipped' | 'failed' | null;
  score: number | null;
  blur_variance: number | null;
  brightness: number | null;
  width: number | null;
  height: number | null;
  washed_out: boolean | null;
  ai_content_score: number | null;
  ai_issues: { issues?: unknown } | null;
  converted_from: string | null;
}

export interface SellerPhotoQuality {
  imageId: string;
  imageUrl: string;
  isMain: boolean;
  /** pending until the server has measured the photo (usually within 30 seconds of upload). */
  status: 'pending' | 'scored' | 'unavailable';
  score: number | null;
  issues: PhotoIssue[];
  aiContentScore: number | null;
  aiIssues: AiPhotoIssue[];
  convertedFromHeic: boolean;
}

export function sellerPhotoIssues(r: SellerPhotoQualityRow): PhotoIssue[] {
  if (r.status !== 'scored') return [];
  const out: PhotoIssue[] = [];
  if (r.blur_variance != null && r.blur_variance < BLUR_VARIANCE_THRESHOLD) out.push('blurry');
  if (r.brightness != null && r.brightness < BRIGHTNESS_DARK) out.push('dark');
  if (r.width != null && r.height != null && Math.min(r.width, r.height) < PHOTO_FULL_SIDE) out.push('low_resolution');
  if (r.washed_out) out.push('washed_out');
  return out;
}

export function toSellerPhotoQuality(rows: SellerPhotoQualityRow[]): SellerPhotoQuality[] {
  const sorted = [...rows].sort((a, b) => {
    const am = a.image_type === 'main' ? 0 : 1;
    const bm = b.image_type === 'main' ? 0 : 1;
    return am - bm || (a.display_order ?? 0) - (b.display_order ?? 0) || a.id.localeCompare(b.id);
  });
  return sorted.map((r, i) => {
    const ai = Array.isArray(r.ai_issues?.issues)
      ? (r.ai_issues!.issues as unknown[]).filter((x): x is AiPhotoIssue => (AI_PHOTO_ISSUES as readonly unknown[]).includes(x))
      : [];
    return {
      imageId: r.id,
      imageUrl: r.url,
      isMain: i === 0,
      status: r.status === 'scored' ? 'scored' : r.status === 'failed' || r.status === 'skipped' ? 'unavailable' : 'pending',
      score: r.status === 'scored' ? r.score : null,
      issues: sellerPhotoIssues(r),
      aiContentScore: r.ai_content_score,
      aiIssues: ai,
      convertedFromHeic: !!r.converted_from,
    };
  });
}
