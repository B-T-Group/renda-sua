import { CLEANUP_TOKEN_COST } from '../business-tokens/business-tokens.packs';

/** One cleaned photo waiting for the business, as the review list needs it. */
export type ReviewListResult = {
  id: string;
  job_id: string;
  business_image_id?: string | null;
  item_variant_image_id?: string | null;
  rental_item_image_id?: string | null;
  kind?: 'ai' | 'rembg' | null;
  original_image_url: string;
  cleaned_image_url: string | null;
  status: string;
  error_message?: string | null;
  retry_of_result_id?: string | null;
  confidence_tier?: 'high' | 'medium' | 'low' | null;
  changes?: string[] | null;
  applied_at?: string | null;
  reverted_at?: string | null;
  created_at?: string;
  completed_at?: string | null;
  business_image?: { thumbnail?: string | null; thumbnail_status?: string | null } | null;
};

export type ReviewListResultView = Omit<ReviewListResult, 'business_image'> & {
  /** Small WebP of the original while the result waits (null when not ready). */
  original_thumbnail_url: string | null;
  /** High or medium confidence: the photos "Use the N that look right" accepts. */
  looks_right: boolean;
  /** Tokens a retry of this result will use (AI: 1, background removal: 0). */
  retry_token_cost: number;
};

export function toReviewListResult(r: ReviewListResult): ReviewListResultView {
  const { business_image, ...rest } = r;
  const thumb =
    business_image?.thumbnail_status === 'ready' && business_image.thumbnail
      ? business_image.thumbnail
      : null;
  return {
    ...rest,
    original_thumbnail_url: thumb,
    looks_right:
      r.status === 'ready' &&
      (r.confidence_tier === 'high' || r.confidence_tier === 'medium'),
    retry_token_cost: (r.kind ?? 'ai') === 'ai' ? CLEANUP_TOKEN_COST : 0,
  };
}

export type ReviewQueueJob = {
  id: string;
  item_id: string;
  status: string;
  updated_at: string;
  results: ReviewListResult[];
};

export type ReviewQueueItemRow = {
  id: string;
  name: string;
  business_id: string;
  moderation_status: string;
  updated_at: string;
  item_images?: Array<{
    image_url: string;
    thumbnail?: string | null;
    thumbnail_status?: string | null;
  }>;
  ai_reviews?: Array<{
    suggestion_resolution?: string | null;
    proposed_title?: string | null;
    proposed_description?: string | null;
    rubric?: Record<string, unknown> | null;
  }>;
};

export type ReviewQueueSection = 'ready' | 'in_progress' | 'needs_attention';

export type ReviewQueueEntry = {
  item_id: string;
  name: string;
  moderation_status: string;
  thumbnail_url: string | null;
  section: ReviewQueueSection;
  /**
   * The item's AI review is on hold until the business reviews its cleaned
   * photos (moderation pending / AI reviewing while photos are ready).
   */
  waiting_on_photo_review: boolean;
  photos: {
    job_id: string;
    job_status: string;
    ready: ReviewListResultView[];
    failed: ReviewListResultView[];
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
  /** Ready photos across the whole queue that look right (high/medium). */
  looks_right_result_ids: string[];
  ready_photo_count: number;
  has_more: boolean;
};

const SECTION_ORDER: Record<ReviewQueueSection, number> = {
  ready: 0,
  needs_attention: 1,
  in_progress: 2,
};

/** True when photo review is what holds the item's AI review. */
export function isWaitingOnPhotoReview(
  moderationStatus: string | null | undefined,
  jobStatus: string | null | undefined
): boolean {
  return (
    jobStatus === 'ready_for_review' &&
    (moderationStatus === 'pending' || moderationStatus === 'ai_reviewing')
  );
}

function proposalSummary(
  row: ReviewQueueItemRow
): ReviewQueueEntry['proposal'] {
  const review = row.ai_reviews?.[0];
  const hasPendingApprovedSuggestions =
    row.moderation_status === 'approved' &&
    review?.suggestion_resolution === 'pending';
  if (row.moderation_status !== 'proposal_pending' && !hasPendingApprovedSuggestions) {
    return null;
  }
  return {
    has_title: !!review?.proposed_title?.trim(),
    has_description: !!review?.proposed_description?.trim(),
    has_price: (review?.rubric as { priceOk?: unknown } | null)?.priceOk === false,
  };
}

function coverThumb(row: ReviewQueueItemRow): string | null {
  const img = row.item_images?.[0];
  if (!img) return null;
  if (img.thumbnail_status === 'ready' && img.thumbnail) return img.thumbnail;
  return img.image_url ?? null;
}

/**
 * Merge open cleanup jobs and pending proposals into one list per item:
 * ready (photos and/or suggestions to review) first, then failures, then
 * work still running; newest first inside a section.
 */
export function buildReviewQueue(input: {
  jobs: ReviewQueueJob[];
  items: ReviewQueueItemRow[];
  limit: number;
  offset: number;
}): ReviewQueueResponse {
  const jobByItem = new Map<string, ReviewQueueJob>();
  for (const job of input.jobs) {
    // Newest job wins (jobs arrive ordered by updated_at desc).
    if (!jobByItem.has(job.item_id)) jobByItem.set(job.item_id, job);
  }
  const entries: ReviewQueueEntry[] = [];
  for (const row of input.items) {
    const job = jobByItem.get(row.id);
    const results = (job?.results ?? []).map(toReviewListResult);
    const ready = results.filter((r) => r.status === 'ready');
    const failed = results.filter((r) => r.status === 'failed');
    const inProgress = results.filter(
      (r) => r.status === 'queued' || r.status === 'processing'
    ).length;
    const proposal = proposalSummary(row);
    let section: ReviewQueueSection | null = null;
    if (ready.length || proposal) section = 'ready';
    else if (failed.length) section = 'needs_attention';
    else if (inProgress) section = 'in_progress';
    if (!section) continue;
    entries.push({
      item_id: row.id,
      name: row.name,
      moderation_status: row.moderation_status,
      thumbnail_url: coverThumb(row),
      section,
      waiting_on_photo_review: isWaitingOnPhotoReview(
        row.moderation_status,
        job?.status
      ),
      photos: job
        ? {
            job_id: job.id,
            job_status: job.status,
            ready,
            failed,
            in_progress_count: inProgress,
            total_count: ready.length + failed.length + inProgress,
          }
        : null,
      proposal,
      updated_at:
        job && job.updated_at > row.updated_at ? job.updated_at : row.updated_at,
    });
  }
  entries.sort(
    (a, b) =>
      SECTION_ORDER[a.section] - SECTION_ORDER[b.section] ||
      b.updated_at.localeCompare(a.updated_at)
  );
  const counts = {
    total: entries.length,
    ready: entries.filter((e) => e.section === 'ready').length,
    in_progress: entries.filter((e) => e.section === 'in_progress').length,
    needs_attention: entries.filter((e) => e.section === 'needs_attention')
      .length,
  };
  const allReady = entries.flatMap((e) => e.photos?.ready ?? []);
  return {
    items: entries.slice(input.offset, input.offset + input.limit),
    counts,
    looks_right_result_ids: allReady.filter((r) => r.looks_right).map((r) => r.id),
    ready_photo_count: allReady.length,
    has_more: input.offset + input.limit < entries.length,
  };
}

/** Clamp list paging params from the query string. */
export function parsePaging(
  rawLimit: unknown,
  rawOffset: unknown,
  defaults = { limit: 20, max: 50 }
): { limit: number; offset: number } {
  const l = Number.parseInt(String(rawLimit ?? ''), 10);
  const o = Number.parseInt(String(rawOffset ?? ''), 10);
  return {
    limit: Number.isFinite(l) && l > 0 ? Math.min(l, defaults.max) : defaults.limit,
    offset: Number.isFinite(o) && o > 0 ? o : 0,
  };
}
