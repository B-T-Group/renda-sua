import type { TFunction } from 'i18next';
import type { ReviewPhoto, ReviewQueueEntry } from '../types/reviewQueue';

/**
 * Product title limit shared with the backend.
 * TODO(title-cap #1144): switch to the shared PRODUCT_TITLE_MAX_LENGTH and the
 * title counter once the title-cap PRs land on main.
 */
export const REVIEW_TITLE_MAX_LENGTH = 80;
/** The counter shows from here and turns gold from REVIEW_TITLE_WARN_AT. */
export const REVIEW_TITLE_COUNTER_FROM = 60;
export const REVIEW_TITLE_WARN_AT = 70;

/** Items the pager walks through: everything with something to decide. */
export function reviewablePagerIds(items: ReviewQueueEntry[]): string[] {
  return items
    .filter((i) => (i.photos?.ready.length ?? 0) > 0 || !!i.proposal)
    .map((i) => i.item_id);
}

/** Index after `current`, or null when the queue is done. */
export function nextPagerIndex(current: number, total: number): number | null {
  return current + 1 < total ? current + 1 : null;
}

/**
 * Photo decisions: every ready photo starts as "use cleaned"; the business
 * taps one to keep its original.
 */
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

/** Low-confidence photos first, so the ones worth a look are seen. */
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

/**
 * The failed photo a "Try again" tap can act on. A failed background-removal
 * photo can't be retried while that option is off; an AI one always can.
 */
export function pickRetryableFailure<T extends { kind?: 'ai' | 'rembg' | null }>(
  failed: readonly T[],
  backgroundRemovalEnabled: boolean
): T | undefined {
  return failed.find((photo) => backgroundRemovalEnabled || photo.kind !== 'rembg');
}

/** Retry cost line: say the token before the tap. */
export function retryCostKey(cost: number): 'free' | 'oneToken' | 'tokens' {
  if (cost <= 0) return 'free';
  return cost === 1 ? 'oneToken' : 'tokens';
}

/**
 * The inbox's last response, shared with the pager so opening an item does
 * not fetch the queue again.
 */
let lastQueue: ReviewQueueEntry[] = [];
export function setReviewQueueCache(items: ReviewQueueEntry[]): void {
  lastQueue = items;
}
export function getReviewQueueEntry(
  itemId: string
): ReviewQueueEntry | undefined {
  return lastQueue.find((i) => i.item_id === itemId);
}

/**
 * Pager target for the item a cleanup job belongs to, from the inbox's
 * response. Null when the job is not waiting for review (already applied,
 * auto-applied, or not loaded), so the caller stays on the inbox.
 */
export function reviewPagerTargetForJob(
  items: ReviewQueueEntry[],
  jobId: string
): { itemIds: string[]; index: number } | null {
  const entry = items.find(
    (i) =>
      i.photos?.job_id === jobId ||
      !!i.photos?.ready.some((p) => p.job_id === jobId) ||
      !!i.photos?.failed.some((p) => p.job_id === jobId)
  );
  if (!entry) return null;
  const itemIds = reviewablePagerIds(items);
  const index = itemIds.indexOf(entry.item_id);
  return index < 0 ? null : { itemIds, index };
}

/** Singular/plural copy without relying on i18n plural rules: keys end in One / Many. */
export function tCount(
  t: TFunction,
  key: string,
  vars: { count: number } & Record<string, unknown>
): string {
  return t(`${key}${vars.count === 1 ? 'One' : 'Many'}`, vars) as string;
}
