import { useEffect, useState } from 'react';
import {
  useAiImageCleanup,
  type AiImageCleanupPendingData,
  type AiImageCleanupPendingParams,
} from './useAiImageCleanup';

type PendingLoader = (
  params?: AiImageCleanupPendingParams
) => Promise<AiImageCleanupPendingData>;

/** Pending is paged now: read it in pages of 50, at most 6 pages (300 jobs). */
export const RENTAL_REVIEW_PAGE_SIZE = 50;
export const RENTAL_REVIEW_MAX_PAGES = 6;

type OpenJob = { status: string | null; jobId: string | null };

export function usePhotoReviewJobId(options: {
  enabled: boolean;
  itemId?: string | null;
  rentalImageIds?: string[];
}): string | null {
  const { getOpenForItem, getPending } = useAiImageCleanup();
  const rentalKey = (options.rentalImageIds ?? []).join(',');
  return useResolvedPhotoReviewJob(
    options.enabled,
    options.itemId,
    rentalKey,
    getOpenForItem,
    getPending
  );
}

function useResolvedPhotoReviewJob(
  enabled: boolean,
  itemId: string | null | undefined,
  rentalKey: string,
  getOpenForItem: (id: string) => Promise<OpenJob>,
  getPending: PendingLoader
): string | null {
  const [jobId, setJobId] = useState<string | null>(null);
  useEffect(() => {
    return watchPhotoReviewJob(enabled, () =>
      resolvePhotoReviewJob({ itemId, rentalKey, getOpenForItem, getPending })
    , setJobId);
  }, [enabled, itemId, rentalKey, getOpenForItem, getPending]);
  return jobId;
}

function watchPhotoReviewJob(
  enabled: boolean,
  load: () => Promise<string | null>,
  setJobId: (id: string | null) => void
): () => void {
  if (!enabled) {
    setJobId(null);
    return () => undefined;
  }
  let cancelled = false;
  void load().then((id) => {
    if (!cancelled) setJobId(id);
  });
  return () => {
    cancelled = true;
  };
}

async function resolvePhotoReviewJob(input: {
  itemId?: string | null;
  rentalKey: string;
  getOpenForItem: (itemId: string) => Promise<OpenJob>;
  getPending: PendingLoader;
}): Promise<string | null> {
  if (input.itemId) return itemPhotoReviewJob(input.getOpenForItem, input.itemId);
  if (!input.rentalKey) return null;
  return rentalPhotoReviewJob(input.getPending, input.rentalKey.split(','));
}

async function itemPhotoReviewJob(
  getOpenForItem: (itemId: string) => Promise<OpenJob>,
  itemId: string
): Promise<string | null> {
  try {
    const open = await getOpenForItem(itemId);
    return open.status === 'ready_for_review' ? open.jobId : null;
  } catch {
    return null;
  }
}

/** Walk the paged pending list until the rental's job turns up. */
export async function rentalPhotoReviewJob(
  getPending: PendingLoader,
  imageIds: string[]
): Promise<string | null> {
  const wanted = new Set(imageIds);
  try {
    for (let page = 0; page < RENTAL_REVIEW_MAX_PAGES; page += 1) {
      const pending = await getPending({
        limit: RENTAL_REVIEW_PAGE_SIZE,
        offset: page * RENTAL_REVIEW_PAGE_SIZE,
      });
      const found = matchRentalPhotoJob(pending, wanted);
      if (found) return found;
      if (!pending.hasMore) return null;
    }
    return null;
  } catch {
    return null;
  }
}

function matchRentalPhotoJob(
  pending: AiImageCleanupPendingData,
  imageIds: Set<string>
): string | null {
  const job = pending.jobs.find(
    (row) =>
      row.status === 'ready_for_review' &&
      (row.results ?? []).some(
        (result) =>
          !!result.rental_item_image_id && imageIds.has(result.rental_item_image_id)
      )
  );
  return job?.id ?? null;
}
