import type { AiImageCleanupPendingJob } from '../hooks/useAiImageCleanup';

/** One finished AI photo cleanup waiting for Accept / Keep original. */
export interface AiReadyCleanupCard {
  /** Result id: the card key and the id sent to accept / reject. */
  id: string;
  jobId: string;
  itemName: string;
  cleanedUrl: string;
  originalUrl: string | null;
  at: number;
}

/** Most cards shown at once on the dashboard. */
export const AI_READY_MAX_CARDS = 6;

function toMs(value?: string | null): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

/** Ready cleaned photos from the pending-jobs payload, one card per result, newest first. */
export function buildAiReadyCleanupCards(
  jobs: AiImageCleanupPendingJob[],
  max: number = AI_READY_MAX_CARDS
): AiReadyCleanupCard[] {
  const cards: AiReadyCleanupCard[] = [];
  for (const job of jobs) {
    const itemName = job.item_variant?.name ?? job.item?.name ?? '';
    for (const result of job.results ?? []) {
      if (result.status !== 'ready' || !result.cleaned_image_url) continue;
      cards.push({
        id: result.id,
        jobId: job.id,
        itemName,
        cleanedUrl: result.cleaned_image_url,
        originalUrl: result.original_image_url ?? null,
        at: toMs(result.completed_at) || toMs(result.created_at),
      });
    }
  }
  return cards.sort((a, b) => b.at - a.at).slice(0, max);
}

/** Pending results with no card (failed ones): they keep the older "review" banner. */
export function countNonCardPending(jobs: AiImageCleanupPendingJob[]): number {
  let n = 0;
  for (const job of jobs) {
    for (const result of job.results ?? []) {
      if (result.status === 'ready' && result.cleaned_image_url) continue;
      n += 1;
    }
  }
  return n;
}
