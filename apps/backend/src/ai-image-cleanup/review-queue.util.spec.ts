import {
  buildReviewQueue,
  isWaitingOnPhotoReview,
  parsePaging,
  toReviewListResult,
  type ReviewListResult,
  type ReviewQueueItemRow,
} from './review-queue.util';

function res(id: string, over: Partial<ReviewListResult> = {}): ReviewListResult {
  return {
    id,
    job_id: 'job',
    kind: 'ai',
    original_image_url: 'https://x/o.jpg',
    cleaned_image_url: 'https://x/c.jpg',
    status: 'ready',
    confidence_tier: 'high',
    ...over,
  };
}

function item(id: string, over: Partial<ReviewQueueItemRow> = {}): ReviewQueueItemRow {
  return {
    id,
    name: `Item ${id}`,
    business_id: 'b1',
    moderation_status: 'pending',
    updated_at: '2026-12-10T10:00:00.000Z',
    item_images: [{ image_url: 'https://x/full.jpg', thumbnail: 'https://x/t.webp', thumbnail_status: 'ready' }],
    ...over,
  };
}

describe('toReviewListResult', () => {
  it('uses the ready thumbnail and drops the nested image', () => {
    const v = toReviewListResult(
      res('r1', { business_image: { thumbnail: 'https://x/t.webp', thumbnail_status: 'ready' } })
    );
    expect(v.original_thumbnail_url).toBe('https://x/t.webp');
    expect((v as any).business_image).toBeUndefined();
    expect((v as any).confidence_signals).toBeUndefined();
  });

  it('ignores a thumbnail that is not ready', () => {
    const v = toReviewListResult(
      res('r1', { business_image: { thumbnail: 'https://x/t.webp', thumbnail_status: 'pending' } })
    );
    expect(v.original_thumbnail_url).toBeNull();
  });

  it('marks high and medium as looking right, low as not', () => {
    expect(toReviewListResult(res('a', { confidence_tier: 'medium' })).looks_right).toBe(true);
    expect(toReviewListResult(res('b', { confidence_tier: 'low' })).looks_right).toBe(false);
    expect(toReviewListResult(res('c', { status: 'failed' })).looks_right).toBe(false);
  });

  it('says a retry costs a token for AI and nothing for background removal', () => {
    expect(toReviewListResult(res('a')).retry_token_cost).toBe(1);
    expect(toReviewListResult(res('b', { kind: 'rembg' })).retry_token_cost).toBe(0);
  });
});

describe('isWaitingOnPhotoReview', () => {
  it('is true only while photos wait and moderation is on hold', () => {
    expect(isWaitingOnPhotoReview('pending', 'ready_for_review')).toBe(true);
    expect(isWaitingOnPhotoReview('ai_reviewing', 'ready_for_review')).toBe(true);
    expect(isWaitingOnPhotoReview('pending', 'failed')).toBe(false);
    expect(isWaitingOnPhotoReview('approved', 'ready_for_review')).toBe(false);
    expect(isWaitingOnPhotoReview('pending', null)).toBe(false);
  });
});

describe('buildReviewQueue', () => {
  const jobs = [
    { id: 'j1', item_id: 'i1', status: 'ready_for_review', updated_at: '2026-12-11T10:00:00.000Z',
      results: [res('r1'), res('r2', { confidence_tier: 'low' }), res('r3', { status: 'failed', cleaned_image_url: null })] },
    { id: 'j2', item_id: 'i2', status: 'processing', updated_at: '2026-12-11T11:00:00.000Z',
      results: [res('r4', { status: 'processing', cleaned_image_url: null })] },
    { id: 'j3', item_id: 'i3', status: 'failed', updated_at: '2026-12-11T09:00:00.000Z',
      results: [res('r5', { status: 'failed', cleaned_image_url: null })] },
  ];
  const items = [
    item('i1'),
    item('i2'),
    item('i3'),
    item('i4', {
      moderation_status: 'proposal_pending',
      ai_reviews: [{ proposed_title: 'Better', proposed_description: null, rubric: { priceOk: false } }],
    }),
  ];

  it('groups by item, orders ready > needs attention > in progress, and counts', () => {
    const q = buildReviewQueue({ jobs, items, limit: 20, offset: 0 });
    expect(q.items.map((e) => [e.item_id, e.section])).toEqual([
      ['i1', 'ready'],
      ['i4', 'ready'],
      ['i3', 'needs_attention'],
      ['i2', 'in_progress'],
    ]);
    expect(q.counts).toEqual({ total: 4, ready: 2, in_progress: 1, needs_attention: 1 });
    expect(q.ready_photo_count).toBe(2);
    expect(q.looks_right_result_ids).toEqual(['r1']);
    expect(q.has_more).toBe(false);
  });

  it('flags the item whose AI review waits on photo review', () => {
    const q = buildReviewQueue({ jobs, items, limit: 20, offset: 0 });
    const i1 = q.items.find((e) => e.item_id === 'i1')!;
    expect(i1.waiting_on_photo_review).toBe(true);
    expect(i1.photos).toMatchObject({ job_id: 'j1', in_progress_count: 0, total_count: 3 });
    expect(i1.photos!.failed.map((r) => r.id)).toEqual(['r3']);
    expect(q.items.find((e) => e.item_id === 'i3')!.waiting_on_photo_review).toBe(false);
  });

  it('summarises a pending proposal', () => {
    const q = buildReviewQueue({ jobs, items, limit: 20, offset: 0 });
    expect(q.items.find((e) => e.item_id === 'i4')!.proposal).toEqual({
      has_title: true,
      has_description: false,
      has_price: true,
    });
  });

  it('pages without changing the counts', () => {
    const q = buildReviewQueue({ jobs, items, limit: 2, offset: 2 });
    expect(q.items.map((e) => e.item_id)).toEqual(['i3', 'i2']);
    expect(q.counts.total).toBe(4);
    expect(buildReviewQueue({ jobs, items, limit: 2, offset: 0 }).has_more).toBe(true);
  });

  it('drops items with nothing to show', () => {
    const q = buildReviewQueue({ jobs: [], items: [item('x')], limit: 20, offset: 0 });
    expect(q.items).toEqual([]);
  });

  it('keeps the first job for an item when an older one is listed after it', () => {
    const older = {
      id: 'old',
      item_id: 'i1',
      status: 'failed',
      updated_at: '2026-12-12T12:00:00.000Z',
      results: [res('old-fail', { status: 'failed', cleaned_image_url: null })],
    };
    const q = buildReviewQueue({
      jobs: [jobs[0], older, ...jobs.slice(1)],
      items,
      limit: 20,
      offset: 0,
    });
    const i1 = q.items.find((e) => e.item_id === 'i1')!;
    expect(i1.section).toBe('ready');
    expect(i1.photos?.job_id).toBe('j1');
    expect(i1.photos?.failed.map((r) => r.id)).toEqual(['r3']);
  });

  it('still lists a proposal that has no usable title, and does not flag a price that is ok', () => {
    const blank = item('i5', {
      moderation_status: 'proposal_pending',
      updated_at: '2026-12-09T10:00:00.000Z',
      ai_reviews: [{
        proposed_title: '   ',
        proposed_description: '  A real description  ',
        rubric: { priceOk: true },
      }],
    });
    const empty = item('i6', {
      moderation_status: 'proposal_pending',
      updated_at: '2026-12-08T10:00:00.000Z',
    });
    const q = buildReviewQueue({ jobs: [], items: [blank, empty], limit: 20, offset: 0 });
    expect(q.items.map((e) => e.item_id)).toEqual(['i5', 'i6']);
    expect(q.items[0].section).toBe('ready');
    expect(q.items[0].proposal).toEqual({
      has_title: false,
      has_description: true,
      has_price: false,
    });
    expect(q.items[1].proposal).toEqual({
      has_title: false,
      has_description: false,
      has_price: false,
    });
    expect(q.counts.ready).toBe(2);
  });
});

describe('parsePaging', () => {
  it('clamps limit and offset', () => {
    expect(parsePaging(undefined, undefined)).toEqual({ limit: 20, offset: 0 });
    expect(parsePaging('500', '-3')).toEqual({ limit: 50, offset: 0 });
    expect(parsePaging('5', '10')).toEqual({ limit: 5, offset: 10 });
  });
  it('surfaces proposal summary for an approved item with pending non-blocking suggestions', () => {
    const out = buildReviewQueue({
      jobs: [],
      items: [
        {
          id: 'item-approved-sugg',
          name: 'Nivea Lotion',
          business_id: 'biz-1',
          moderation_status: 'approved',
          updated_at: '2026-12-28T10:00:00Z',
          item_images: [],
          ai_reviews: [
            {
              suggestion_resolution: 'pending',
              proposed_title: 'Nivea Body Lotion 400ml',
              proposed_description: null,
              rubric: { priceOk: true },
            },
          ],
        },
      ],
      limit: 10,
      offset: 0,
    });
    expect(out.items).toHaveLength(1);
    expect(out.items[0].proposal).toEqual({
      has_title: true,
      has_description: false,
      has_price: false,
    });
  });
});
