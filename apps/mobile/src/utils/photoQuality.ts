/**
 * Server photo-quality result shown to sellers before publishing. It arrives inside the existing
 * draft-suggestions response. Warnings never block publishing.
 */
import type { DraftSuggestionsView } from './draftSuggestions';

/** Most serious first. Technical issues come before AI content tips. */
export const PHOTO_QUALITY_ISSUES = [
  'blurry',
  'dark',
  'low_resolution',
  'washed_out',
  'screenshot',
  'text_overlay',
  'collage',
  'product_small',
  'busy_background',
  'product_cropped',
  'off_center',
] as const;
export type PhotoQualityIssue = (typeof PHOTO_QUALITY_ISSUES)[number];

/** English fallbacks for the photoQuality.* translation keys. */
export const PHOTO_QUALITY_COPY: Record<PhotoQualityIssue, string> = {
  blurry: 'This photo looks blurry. Retake it?',
  dark: 'This photo looks dark. Retake it in better light?',
  low_resolution: 'This photo is small and may look pixelated. Use a larger photo?',
  washed_out: 'The product looks too bright and washed out. Retake it with less glare?',
  screenshot: 'This looks like a screenshot. Use a real photo of the product.',
  text_overlay: 'Use a photo of the product without added text.',
  collage: 'Use one photo per image instead of a collage.',
  product_small: 'Move closer so the product fills the photo.',
  busy_background: 'The background is busy. A plain background shows the product better.',
  product_cropped: 'Part of the product is cut off. Keep the whole product in the photo.',
  off_center: 'Center the product in the photo.',
};

export interface DraftPhotoQuality {
  imageId: string;
  imageUrl: string;
  isMain: boolean;
  status: 'pending' | 'scored' | 'unavailable';
  score: number | null;
  issues: string[];
  aiIssues: string[];
}

export interface PhotoQualityWarning {
  imageId: string;
  imageUrl: string;
  isMain: boolean;
  issue: PhotoQualityIssue;
}

export type UnifiedPhotoWarning =
  | {
      kind: 'replace_required';
      imageId: string;
      imageUrl: string;
      isMain: boolean;
    }
  | {
      kind: 'quality';
      imageId: string;
      imageUrl: string;
      isMain: boolean;
      issue: PhotoQualityIssue;
    };

/** True when any photo in the draft suggestions response is still awaiting quality scoring. */
export function hasPendingPhotoQuality(
  view: DraftSuggestionsView | null | undefined
): boolean {
  return Boolean(
    view?.photoQuality?.some((row) => row?.status === 'pending')
  );
}

const MAX_WARNINGS = 3;

/** One warning per photo, main photo first. */
export function derivePhotoQualityWarnings(
  view: DraftSuggestionsView | null | undefined,
  keptIds: readonly string[] = []
): PhotoQualityWarning[] {
  const rows = view?.photoQuality;
  if (!view || !Array.isArray(rows)) return [];
  const actions = Array.isArray(view.suggestions?.imageActions)
    ? view.suggestions.imageActions
    : [];
  // Photos the card already asks to replace, or that have a cleaned version waiting.
  const covered = new Set<string>([
    ...keptIds,
    ...actions.filter((a) => a?.action === 'replace_required').map((a) => a.imageId),
    ...(view.readyCleanedPhotos ?? []).map((p) => p.itemImageId),
  ]);
  const cleanupOffered = new Set(
    actions.filter((a) => a?.action === 'cleanup').map((a) => a.imageId)
  );
  const cleanupRunning = !!view.openCleanupJobStatus?.trim();

  const out: PhotoQualityWarning[] = [];
  for (const row of rows) {
    if (!row?.imageId || covered.has(row.imageId)) continue;
    const technical = Array.isArray(row.issues) ? row.issues : [];
    const ai =
      cleanupRunning || cleanupOffered.has(row.imageId) || !Array.isArray(row.aiIssues)
        ? []
        : row.aiIssues;
    const issue = PHOTO_QUALITY_ISSUES.find((i) => technical.includes(i) || ai.includes(i));
    if (!issue) continue;
    out.push({ imageId: row.imageId, imageUrl: row.imageUrl, isMain: !!row.isMain, issue });
    if (out.length === MAX_WARNINGS) break;
  }
  return out;
}

/**
 * Merges AI replace-photo suggestions and photo-quality checks into a single
 * warning per photo (main photo first, at most 3 warnings).
 */
export function deriveUnifiedPhotoWarnings(
  view: DraftSuggestionsView | null | undefined,
  keptIds: readonly string[] = []
): UnifiedPhotoWarning[] {
  if (!view) return [];
  const kept = new Set(keptIds);
  const readyCleaned = new Set(
    (view.readyCleanedPhotos ?? []).map((p) => p.itemImageId)
  );
  const rows = Array.isArray(view.photoQuality) ? view.photoQuality : [];
  const rowById = new Map(rows.map((r) => [r.imageId, r]));
  const actions = Array.isArray(view.suggestions?.imageActions)
    ? view.suggestions.imageActions
    : [];

  const out: UnifiedPhotoWarning[] = [];
  const seen = new Set<string>();

  for (const act of actions) {
    if (act?.action !== 'replace_required' || !act.imageId) continue;
    if (kept.has(act.imageId) || readyCleaned.has(act.imageId) || seen.has(act.imageId)) {
      continue;
    }
    const row = rowById.get(act.imageId);
    seen.add(act.imageId);
    out.push({
      kind: 'replace_required',
      imageId: act.imageId,
      imageUrl: row?.imageUrl ?? '',
      isMain: row?.isMain ?? true,
    });
    if (out.length === MAX_WARNINGS) return out;
  }

  for (const w of derivePhotoQualityWarnings(view, keptIds)) {
    if (seen.has(w.imageId)) continue;
    seen.add(w.imageId);
    out.push({
      kind: 'quality',
      imageId: w.imageId,
      imageUrl: w.imageUrl,
      isMain: w.isMain,
      issue: w.issue,
    });
    if (out.length === MAX_WARNINGS) break;
  }

  // Main photo first.
  return out.sort((a, b) => Number(b.isMain) - Number(a.isMain));
}

export interface SwapDraftPhotoApi {
  associate: (imageId: string, itemId: string) => Promise<unknown>;
  setAsMain: (imageId: string) => Promise<unknown>;
  disassociate: (imageId: string) => Promise<unknown>;
}

/** Puts a newly uploaded photo on the draft in place of another. The old one leaves last. */
export async function swapDraftPhoto(
  api: SwapDraftPhotoApi,
  itemId: string,
  oldId: string,
  newId: string,
  isMain: boolean
): Promise<void> {
  await api.associate(newId, itemId);
  try {
    if (isMain) await api.setAsMain(newId);
    await api.disassociate(oldId);
  } catch (e) {
    // Roll back so the draft keeps the photo the seller still sees.
    if (isMain) await api.setAsMain(oldId).catch(() => undefined);
    await api.disassociate(newId).catch(() => undefined);
    throw e;
  }
}
