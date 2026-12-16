import type { TFunction } from 'i18next';

export type ReviewPhoto = {
  id: string;
  job_id: string;
  kind?: 'ai' | 'rembg' | null;
  original_image_url: string;
  original_thumbnail_url: string | null;
  cleaned_image_url: string | null;
  status: string;
  confidence_tier?: 'high' | 'medium' | 'low' | null;
  changes?: string[] | null;
  looks_right: boolean;
  retry_token_cost: number;
};

export type ReviewQueueSection = 'ready' | 'in_progress' | 'needs_attention';

export type ReviewQueueEntry = {
  item_id: string;
  name: string;
  moderation_status: string;
  thumbnail_url: string | null;
  section: ReviewQueueSection;
  waiting_on_photo_review: boolean;
  photos: {
    job_id: string;
    job_status: string;
    ready: ReviewPhoto[];
    failed: ReviewPhoto[];
    in_progress_count: number;
    total_count: number;
  } | null;
  proposal: {
    has_title: boolean;
    has_description: boolean;
    has_price: boolean;
  } | null;
  updated_at: string;
};

export type ReviewQueueResponse = {
  items: ReviewQueueEntry[];
  counts: {
    total: number;
    ready: number;
    in_progress: number;
    needs_attention: number;
  };
  looks_right_result_ids: string[];
  ready_photo_count: number;
  has_more: boolean;
};

/**
 * Product title limit shared with the backend.
 * TODO(title-cap #1145): switch to the shared constant and counter once the
 * title-cap web PR lands on main.
 */
export const REVIEW_TITLE_MAX_LENGTH = 80;
/** The counter shows from here and turns gold from REVIEW_TITLE_WARN_AT. */
export const REVIEW_TITLE_COUNTER_FROM = 60;
export const REVIEW_TITLE_WARN_AT = 70;

/**
 * The failed photo a "Try again" click can act on. A failed background-removal
 * photo can't be retried while that option is off; an AI one always can.
 */
export function pickRetryableFailure<T extends { kind?: 'ai' | 'rembg' | null }>(
  failed: readonly T[],
  backgroundRemovalEnabled: boolean
): T | undefined {
  return failed.find((photo) => backgroundRemovalEnabled || photo.kind !== 'rembg');
}

/** Items the photo review walks through: everything with something to decide. */
export function reviewablePagerIds(items: ReviewQueueEntry[]): string[] {
  return items
    .filter((i) => (i.photos?.ready.length ?? 0) > 0 || !!i.proposal)
    .map((i) => i.item_id);
}

/** The id after `current`, or null when the queue is done. */
export function nextReviewItemId(
  ids: string[],
  current: string
): string | null {
  const i = ids.indexOf(current);
  return i >= 0 && i + 1 < ids.length ? ids[i + 1] : null;
}

/** Every ready photo starts as "use cleaned"; the seller taps one to keep its original. */
export function splitPhotoDecisions(
  photos: ReviewPhoto[],
  keepOriginal: ReadonlySet<string>
): { accept: string[]; reject: string[] } {
  const accept: string[] = [];
  const reject: string[] = [];
  for (const p of photos) {
    if (p.status !== 'ready') continue;
    (keepOriginal.has(p.id) ? reject : accept).push(p.id);
  }
  return { accept, reject };
}

/** Photos worth a look first. */
export function orderPhotosForReview(photos: ReviewPhoto[]): ReviewPhoto[] {
  return [...photos].sort(
    (a, b) => Number(a.looks_right) - Number(b.looks_right)
  );
}

export function titleCounter(length: number): {
  visible: boolean;
  warn: boolean;
  over: boolean;
} {
  return {
    visible: length >= REVIEW_TITLE_COUNTER_FROM,
    warn: length >= REVIEW_TITLE_WARN_AT,
    over: length > REVIEW_TITLE_MAX_LENGTH,
  };
}

/** Number of changes "Publish with N changes" will apply. */
export function proposalChangeCount(input: {
  applyTitle: boolean;
  hasTitle: boolean;
  applyDescription: boolean;
  hasDescription: boolean;
  priceChanged: boolean;
}): number {
  return (
    (input.applyTitle && input.hasTitle ? 1 : 0) +
    (input.applyDescription && input.hasDescription ? 1 : 0) +
    (input.priceChanged ? 1 : 0)
  );
}

/** Singular/plural copy without relying on i18n plural rules: keys end in One / Many. */
export function tCount(
  t: TFunction,
  key: string,
  vars: { count: number } & Record<string, unknown>
): string {
  return t(`${key}${vars.count === 1 ? 'One' : 'Many'}`, vars) as string;
}

/** Typed edits kept in the browser until the seller publishes or asks again. */
export type ProposalDraft = {
  title?: string;
  description?: string;
  price?: string;
};

export function proposalDraftKey(itemId: string): string {
  return `rendasua:proposal-draft:${itemId}`;
}

export function parseProposalDraft(raw: string | null): ProposalDraft | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? (v as ProposalDraft) : null;
  } catch {
    return null;
  }
}

/** Last inbox response, shared with the photo review so opening an item does not refetch. */
let lastQueue: ReviewQueueEntry[] = [];
export function setReviewQueueCache(items: ReviewQueueEntry[]): void {
  lastQueue = items;
}
export function getReviewQueueCache(): ReviewQueueEntry[] {
  return lastQueue;
}
export function getReviewQueueEntry(
  itemId: string
): ReviewQueueEntry | undefined {
  return lastQueue.find((i) => i.item_id === itemId);
}
