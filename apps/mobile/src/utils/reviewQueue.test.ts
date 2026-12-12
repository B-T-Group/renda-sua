import { describe, expect, it } from 'vitest';
import type { ReviewPhoto, ReviewQueueEntry } from '../types/reviewQueue';
import {
  nextPagerIndex,
  orderPhotosForReview,
  pickRetryableFailure,
  proposalChangeCount,
  retryCostKey,
  reviewPagerTargetForJob,
  reviewablePagerIds,
  splitPhotoDecisions,
  titleCounter,
} from './reviewQueue';

const photo = (id: string, over: Partial<ReviewPhoto> = {}): ReviewPhoto => ({
  id,
  job_id: 'j',
  original_image_url: 'o',
  original_thumbnail_url: null,
  cleaned_image_url: 'c',
  status: 'ready',
  looks_right: true,
  retry_token_cost: 1,
  ...over,
});

const entry = (
  id: string,
  over: Partial<ReviewQueueEntry> = {}
): ReviewQueueEntry => ({
  item_id: id,
  name: id,
  moderation_status: 'pending',
  thumbnail_url: null,
  section: 'ready',
  waiting_on_photo_review: false,
  photos: null,
  proposal: null,
  updated_at: '',
  ...over,
});

describe('reviewQueue helpers', () => {
  it('pages only items with something to decide', () => {
    const ids = reviewablePagerIds([
      entry('a', {
        photos: {
          job_id: 'j',
          job_status: 'ready_for_review',
          ready: [photo('p')],
          failed: [],
          in_progress_count: 0,
          total_count: 1,
        },
      }),
      entry('b', {
        section: 'in_progress',
        photos: {
          job_id: 'j',
          job_status: 'processing',
          ready: [],
          failed: [],
          in_progress_count: 2,
          total_count: 2,
        },
      }),
      entry('c', {
        proposal: { has_title: true, has_description: false, has_price: false },
      }),
    ]);
    expect(ids).toEqual(['a', 'c']);
  });

  it('advances and stops at the end', () => {
    expect(nextPagerIndex(0, 3)).toBe(1);
    expect(nextPagerIndex(2, 3)).toBeNull();
  });

  it('accepts every ready photo except the ones kept original', () => {
    const out = splitPhotoDecisions(
      [photo('a'), photo('b'), photo('c', { status: 'failed' })],
      new Set(['b'])
    );
    expect(out).toEqual({ accept: ['a'], reject: ['b'] });
  });

  it('shows low-confidence photos first', () => {
    const ordered = orderPhotosForReview([
      photo('a'),
      photo('b', { looks_right: false }),
    ]);
    expect(ordered.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('shows the title counter from 60, warns from 70, flags over 80', () => {
    expect(titleCounter(59)).toEqual({
      visible: false,
      warn: false,
      over: false,
    });
    expect(titleCounter(72)).toEqual({
      visible: true,
      warn: true,
      over: false,
    });
    expect(titleCounter(81).over).toBe(true);
  });

  it('counts the changes to publish', () => {
    expect(
      proposalChangeCount({
        applyTitle: true,
        hasTitle: true,
        applyDescription: false,
        hasDescription: true,
        priceChanged: true,
      })
    ).toBe(2);
  });

  it('names the retry cost', () => {
    expect(retryCostKey(0)).toBe('free');
    expect(retryCostKey(1)).toBe('oneToken');
    expect(retryCostKey(2)).toBe('tokens');
  });
});

describe('pickRetryableFailure', () => {
  const rembg = photo('r', { kind: 'rembg', retry_token_cost: 0 });
  const ai = photo('a', { kind: 'ai', retry_token_cost: 1 });
  const unknown = photo('u', { retry_token_cost: 1 });

  it('retries the first failed photo when background removal is on', () => {
    expect(pickRetryableFailure([rembg, ai], true)?.id).toBe('r');
  });

  it('skips a failed background-removal photo while the option is off', () => {
    expect(pickRetryableFailure([rembg, ai], false)?.id).toBe('a');
    expect(pickRetryableFailure([rembg, unknown], false)?.id).toBe('u');
  });

  it('has nothing to retry when only background removal failed and it is off', () => {
    expect(pickRetryableFailure([rembg], false)).toBeUndefined();
    expect(pickRetryableFailure([], false)).toBeUndefined();
  });
});

describe('reviewPagerTargetForJob', () => {
  const job = (jobId: string, ready: number) => ({
    job_id: jobId,
    job_status: 'ready_for_review',
    ready: Array.from({ length: ready }, (_, i) => photo(jobId + '-r' + i)),
    failed: [],
    in_progress_count: 0,
    total_count: ready,
  });
  const items = [
    entry('a', { photos: job('job-a', 1) }),
    entry('b', {
      proposal: { has_title: true, has_description: false, has_price: false },
    }),
    entry('c', { photos: job('job-c', 2) }),
    entry('d', {
      section: 'in_progress',
      photos: { ...job('job-d', 0), job_status: 'processing', in_progress_count: 1 },
    }),
  ];

  it("opens the pager on the job's item", () => {
    expect(reviewPagerTargetForJob(items, 'job-c')).toEqual({
      itemIds: ['a', 'b', 'c'],
      index: 2,
    });
  });

  it('stays on the inbox for a job that is not waiting (applied or auto-applied)', () => {
    expect(reviewPagerTargetForJob(items, 'job-applied')).toBeNull();
  });

  it('stays on the inbox when the item has nothing to decide yet', () => {
    expect(reviewPagerTargetForJob(items, 'job-d')).toBeNull();
  });
});
