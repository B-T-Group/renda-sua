/**
 * AI photo content verdict returned by the existing listing moderation calls (unified listing AI and
 * post-save review). No extra model call. Approved 2026-12-29: it is folded into the photo score.
 */
import { CATALOG_PHOTO_QUEUE } from '../inventory-items/catalog-index/catalog-index.queries';

export const AI_PHOTO_FRAMING = ['good', 'small', 'off_center', 'cropped'] as const;
export const AI_PHOTO_BACKGROUND = ['clean', 'busy', 'distracting'] as const;
export const AI_PHOTO_KIND = ['real_photo', 'screenshot', 'text_overlay', 'collage', 'illustration'] as const;
/** Most serious first: the seller sees the first one. */
export const AI_PHOTO_ISSUES = [
  'screenshot', 'text_overlay', 'collage', 'product_small', 'busy_background', 'product_cropped', 'off_center',
] as const;
export type AiPhotoIssue = (typeof AI_PHOTO_ISSUES)[number];

/** Only the first images are judged, which bounds output tokens. Ranking reads the main photo. */
export const AI_PHOTO_MAX_IMAGES = 3;

/**
 * Ceiling on the 0-100 photo score for each issue. The combined score is the lower of this and the
 * technical score, so the verdict stays inside the existing 8 ranking points. 80 keeps 5 points,
 * 70 keeps 2 and 60 keeps 1 (the same cost as a blurry photo). No issue means no penalty.
 */
export const AI_PHOTO_ISSUE_SCORE: Record<AiPhotoIssue, number> = {
  screenshot: 60, text_overlay: 60, collage: 60,
  product_small: 70, busy_background: 70,
  product_cropped: 80, off_center: 80,
};

export interface AiPhotoQualityVerdict {
  imageId: string;
  /** The model's own 0-100 rating. Stored for analysis; ranking uses the issues. */
  contentScore: number | null;
  productFraming?: (typeof AI_PHOTO_FRAMING)[number];
  background?: (typeof AI_PHOTO_BACKGROUND)[number];
  imageKind?: (typeof AI_PHOTO_KIND)[number];
  issues: AiPhotoIssue[];
  reason?: string;
}

/** Prompt text appended to the shared moderation rubric. Descriptive: it must not change the decision. */
export const AI_PHOTO_QUALITY_PROMPT_RULES = [
  `Separately, return "photoQuality" with one entry for each of the first ${AI_PHOTO_MAX_IMAGES} images listed with an id (empty array when no image ids are listed), copying that exact id into imageId.`,
  'Judge only how the photo presents the product. productFraming: good (default), small (product fills well under a quarter of the frame), off_center (clearly pushed to one edge), cropped (an important part of the product is cut off).',
  'background: clean (default, including ordinary tables, walls, floors and outdoor scenes), busy (cluttered but the product is still easy to see), distracting (clutter competes with the product).',
  'imageKind: real_photo (default, including studio shots and manufacturer renders), screenshot (phone or computer interface visible), text_overlay (promotional text or stickers added on top of the photo; text printed on the product or its packaging is NOT an overlay), collage (several separate photos combined), illustration (drawing or diagram).',
  'contentScore is an integer 0-100: 90-100 for a normal usable listing photo, 60-89 for framing or background problems, below 60 for screenshots, collages or heavy overlays. reason is at most 10 English words, empty when there is no problem.',
  'photoQuality is descriptive only: it MUST NOT change decision, issues, rubric or imageActions.',
].join(' ');

export const AI_PHOTO_QUALITY_EXAMPLE = {
  imageId: 'uuid', contentScore: 'integer 0-100',
  productFraming: AI_PHOTO_FRAMING.join('|'), background: AI_PHOTO_BACKGROUND.join('|'),
  imageKind: AI_PHOTO_KIND.join('|'), reason: 'string',
};
const oneOf = (l: readonly string[]) => l.map((v) => `"${v}"`).join(' | ');
export const AI_PHOTO_QUALITY_JSON_SHAPE =
  `{ "imageId": string, "contentScore": number (0 to 100), "productFraming": ${oneOf(AI_PHOTO_FRAMING)}, "background": ${oneOf(AI_PHOTO_BACKGROUND)}, "imageKind": ${oneOf(AI_PHOTO_KIND)}, "reason": string }`;

const pick = <T extends readonly string[]>(list: T, v: unknown): T[number] | undefined => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return (list as readonly string[]).includes(s) ? (s as T[number]) : undefined;
};

function deriveIssues(v: Omit<AiPhotoQualityVerdict, 'issues' | 'imageId' | 'contentScore'>): AiPhotoIssue[] {
  const found = new Set<AiPhotoIssue>();
  if (v.imageKind === 'screenshot' || v.imageKind === 'text_overlay' || v.imageKind === 'collage') found.add(v.imageKind);
  if (v.productFraming === 'small') found.add('product_small');
  if (v.productFraming === 'off_center') found.add('off_center');
  if (v.productFraming === 'cropped') found.add('product_cropped');
  if (v.background === 'distracting') found.add('busy_background');
  return AI_PHOTO_ISSUES.filter((i) => found.has(i));
}

/** Score on the technical photo scale. 100 (no penalty) when the model named no concrete issue. */
export function aiPhotoRankScore(v: Pick<AiPhotoQualityVerdict, 'issues'>): number {
  return Math.min(100, ...v.issues.map((i) => AI_PHOTO_ISSUE_SCORE[i] ?? 100));
}

/** Validates model output. Only ids of images that were actually shown to the model are kept. */
export function parseAiPhotoQuality(raw: unknown, shownImageIds: readonly string[]): AiPhotoQualityVerdict[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(shownImageIds.slice(0, AI_PHOTO_MAX_IMAGES));
  const seen = new Set<string>();
  const out: AiPhotoQualityVerdict[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const imageId = typeof e.imageId === 'string' ? e.imageId.trim() : '';
    if (!known.has(imageId) || seen.has(imageId)) continue;
    const fields = {
      productFraming: pick(AI_PHOTO_FRAMING, e.productFraming),
      background: pick(AI_PHOTO_BACKGROUND, e.background),
      imageKind: pick(AI_PHOTO_KIND, e.imageKind),
    };
    if (!fields.productFraming && !fields.background && !fields.imageKind) continue;
    seen.add(imageId);
    const score = typeof e.contentScore === 'string' && e.contentScore.trim() ? Number(e.contentScore) : e.contentScore;
    out.push({
      imageId,
      contentScore: typeof score === 'number' && Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null,
      ...fields,
      issues: deriveIssues(fields),
      ...(typeof e.reason === 'string' && e.reason.trim() ? { reason: e.reason.trim().slice(0, 160) } : {}),
    });
  }
  return out;
}

/** Stores verdicts against the file that was judged. Never throws: ranking simply stays neutral. */
export async function recordAiPhotoQuality(
  mutate: (q: string, v: any) => Promise<any>,
  verdicts: AiPhotoQualityVerdict[] | undefined,
  urlsById: Map<string, string>
): Promise<number> {
  const rows = (verdicts ?? []).filter((v) => !!urlsById.get(v.imageId)).map((v) => ({
    id: v.imageId,
    url: urlsById.get(v.imageId),
    score: aiPhotoRankScore(v),
    issues: { issues: v.issues, contentScore: v.contentScore, productFraming: v.productFraming ?? null,
      background: v.background ?? null, imageKind: v.imageKind ?? null, reason: v.reason ?? null },
  }));
  if (!rows.length) return 0;
  try {
    const out = (await mutate(CATALOG_PHOTO_QUEUE, { args: { op: 'ai_record', rows } }))?.catalog_photo_queue?.[0]?.result;
    return out?.recorded ?? 0;
  } catch {
    return 0;
  }
}
