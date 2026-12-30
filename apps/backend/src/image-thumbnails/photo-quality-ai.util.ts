/**
 * AI photo content verdict returned by the existing listing moderation calls (unified listing AI and
 * post-save review). No extra model call. Approved 2026-12-29: it is folded into the photo score.
 */
import { CATALOG_PHOTO_QUEUE } from '../inventory-items/catalog-index/catalog-index.queries';

export const AI_PHOTO_FRAMING = ['good', 'small', 'off_center', 'cropped'] as const;
export const AI_PHOTO_BACKGROUND = ['clean', 'busy', 'distracting'] as const;
export const AI_PHOTO_KIND = ['real_photo', 'screenshot', 'text_overlay', 'collage', 'illustration'] as const;
export const AI_PHOTO_ISSUES = [
  'product_small', 'off_center', 'product_cropped', 'busy_background', 'screenshot', 'text_overlay', 'collage',
] as const;
export type AiPhotoIssue = (typeof AI_PHOTO_ISSUES)[number];

export interface AiPhotoQualityVerdict {
  imageId: string;
  contentScore: number;
  productFraming?: (typeof AI_PHOTO_FRAMING)[number];
  background?: (typeof AI_PHOTO_BACKGROUND)[number];
  imageKind?: (typeof AI_PHOTO_KIND)[number];
  issues: AiPhotoIssue[];
  reason?: string;
}

/** Prompt text appended to the shared moderation rubric. Descriptive: it must not change the decision. */
export const AI_PHOTO_QUALITY_PROMPT_RULES = [
  'Also return "photoQuality": one entry per attached image, using the image id given in the image lines.',
  'contentScore is an integer 0-100 for how well the photo presents the product as a listing photo, judging content rather than pixels: 90-100 = product centered and filling most of the frame, clean background, real photo of the product; 70-89 = minor framing or background issues; 40-69 = product small, off-center or cropped, or a busy/distracting background; below 40 = screenshot, collage, illustration, or promotional text overlay covering the product.',
  'issues lists zero or more of: product_small, off_center, product_cropped, busy_background, screenshot, text_overlay, collage.',
  'photoQuality is descriptive: it MUST NOT change decision, issues, or imageActions by itself.',
].join(' ');

export const AI_PHOTO_QUALITY_JSON_SHAPE =
  '{ "imageId": "uuid", "contentScore": 0, "productFraming": "good|small|off_center|cropped", "background": "clean|busy|distracting", "imageKind": "real_photo|screenshot|text_overlay|collage|illustration", "issues": ["product_small|off_center|product_cropped|busy_background|screenshot|text_overlay|collage"], "reason": "short reason" }';

const pick = <T extends readonly string[]>(list: T, v: unknown): T[number] | undefined =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T[number]) : undefined;

/** Validates model output. Unknown image ids are dropped when known ids are given. */
export function parseAiPhotoQuality(raw: unknown, knownImageIds?: Iterable<string>): AiPhotoQualityVerdict[] {
  if (!Array.isArray(raw)) return [];
  const known = knownImageIds ? new Set(knownImageIds) : null;
  const seen = new Set<string>();
  const out: AiPhotoQualityVerdict[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const imageId = typeof e.imageId === 'string' ? e.imageId : '';
    const score = typeof e.contentScore === 'string' ? Number(e.contentScore) : e.contentScore;
    if (!imageId || typeof score !== 'number' || !Number.isFinite(score)) continue;
    if (known && known.size > 0 && !known.has(imageId)) continue;
    if (seen.has(imageId)) continue;
    seen.add(imageId);
    const issues = Array.isArray(e.issues)
      ? [...new Set(e.issues.map((i) => pick(AI_PHOTO_ISSUES, i)).filter((i): i is AiPhotoIssue => !!i))]
      : [];
    out.push({
      imageId,
      contentScore: Math.max(0, Math.min(100, Math.round(score))),
      productFraming: pick(AI_PHOTO_FRAMING, e.productFraming),
      background: pick(AI_PHOTO_BACKGROUND, e.background),
      imageKind: pick(AI_PHOTO_KIND, e.imageKind),
      issues,
      reason: typeof e.reason === 'string' ? e.reason.trim().slice(0, 240) : undefined,
    });
  }
  return out;
}

/** Stores verdicts against the image's current file. Never throws: ranking simply stays neutral. */
export async function recordAiPhotoQuality(
  mutate: (q: string, v: any) => Promise<any>,
  verdicts: AiPhotoQualityVerdict[],
  urlsById?: Map<string, string>
): Promise<number> {
  if (!verdicts.length) return 0;
  try {
    const rows = verdicts.map((v) => ({
      id: v.imageId,
      url: urlsById?.get(v.imageId) ?? null,
      score: v.contentScore,
      issues: { issues: v.issues, productFraming: v.productFraming ?? null, background: v.background ?? null,
        imageKind: v.imageKind ?? null, reason: v.reason ?? null },
    }));
    const out = (await mutate(CATALOG_PHOTO_QUEUE, { args: { op: 'ai_record', rows } }))?.catalog_photo_queue?.[0]?.result;
    return out?.recorded ?? 0;
  } catch {
    return 0;
  }
}
