import type { MerchantReel } from '../../services/merchantReelsApi';

/** One finished AI photo cleanup waiting for Accept / Keep original. */
export type CleanupReadyCard = {
  type: 'cleanup';
  /** Result id: the card key and the id sent to accept / reject. */
  id: string;
  jobId: string;
  itemName: string;
  cleanedUrl: string;
  originalUrl: string | null;
  at: number;
};

/** One AI reel that just went live. */
export type ReelReadyCard = {
  type: 'reel';
  id: string;
  title: string;
  thumbnailUrl: string | null;
  at: number;
};

export type AiReadyCard = CleanupReadyCard | ReelReadyCard;

export type PendingCleanupResult = {
  id: string;
  status: string;
  kind?: string | null;
  original_image_url?: string | null;
  cleaned_image_url?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
};

export type PendingCleanupJob = {
  id: string;
  status?: string;
  item?: { id: string; name: string } | null;
  item_variant?: { id: string; name: string } | null;
  results?: PendingCleanupResult[];
};

/** Most cards shown at once on the dashboard. */
export const AI_READY_MAX_CARDS = 6;
/** A live reel stops being "new" after this long. */
export const REEL_NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function toMs(value?: string | null): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

/** Ready (not failed) cleaned photos from the pending-jobs payload, one card per result. */
export function buildCleanupCards(jobs: PendingCleanupJob[]): CleanupReadyCard[] {
  const cards: CleanupReadyCard[] = [];
  for (const job of jobs) {
    const itemName = job.item_variant?.name ?? job.item?.name ?? '';
    for (const result of job.results ?? []) {
      if (result.status !== 'ready' || !result.cleaned_image_url) continue;
      cards.push({
        type: 'cleanup',
        id: result.id,
        jobId: job.id,
        itemName,
        cleanedUrl: result.cleaned_image_url,
        originalUrl: result.original_image_url ?? null,
        at: toMs(result.completed_at) || toMs(result.created_at),
      });
    }
  }
  return cards;
}

/** Pending results that are not shown as a card (failed ones): they stay in the Needs you list. */
export function countNonCardPending(jobs: PendingCleanupJob[]): number {
  let n = 0;
  for (const job of jobs) {
    for (const result of job.results ?? []) {
      if (result.status === 'ready' && result.cleaned_image_url) continue;
      n += 1;
    }
  }
  return n;
}

export function isFreshLiveAiReel(reel: MerchantReel, nowMs: number): boolean {
  if (reel.generation_source !== 'ai') return false;
  if (reel.processing_status !== 'ready') return false;
  if (reel.moderation_status !== 'approved') return false;
  if (reel.is_active === false) return false;
  const at = toMs(reel.published_at) || toMs(reel.updated_at);
  return at > 0 && nowMs - at <= REEL_NEW_WINDOW_MS;
}

export function buildReelCards(
  reels: MerchantReel[],
  dismissedIds: ReadonlySet<string>,
  nowMs: number
): ReelReadyCard[] {
  return reels
    .filter((reel) => !dismissedIds.has(reel.id) && isFreshLiveAiReel(reel, nowMs))
    .map((reel) => ({
      type: 'reel' as const,
      id: reel.id,
      title: reel.subject_title ?? '',
      thumbnailUrl: reel.thumbnail_url,
      at: toMs(reel.published_at) || toMs(reel.updated_at),
    }));
}

/** Newest first, capped. */
export function mergeAiReadyCards(
  cleanup: CleanupReadyCard[],
  reels: ReelReadyCard[],
  max: number = AI_READY_MAX_CARDS
): AiReadyCard[] {
  return [...cleanup, ...reels].sort((a, b) => b.at - a.at).slice(0, max);
}
