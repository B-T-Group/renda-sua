import {
  nextReviewItemId,
  orderPhotosForReview,
  parseProposalDraft,
  proposalChangeCount,
  reviewablePagerIds,
  splitPhotoDecisions,
  tCount,
  titleCounter,
  type ReviewPhoto,
  type ReviewQueueEntry,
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
  it('walks only items with something to decide', () => {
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

  it('finds the next item and stops at the end', () => {
    expect(nextReviewItemId(['a', 'b'], 'a')).toBe('b');
    expect(nextReviewItemId(['a', 'b'], 'b')).toBeNull();
    expect(nextReviewItemId(['a', 'b'], 'zzz')).toBeNull();
  });

  it('accepts every ready photo except those kept original', () => {
    expect(
      splitPhotoDecisions(
        [photo('a'), photo('b'), photo('c', { status: 'failed' })],
        new Set(['b'])
      )
    ).toEqual({ accept: ['a'], reject: ['b'] });
  });

  it('shows low-confidence photos first', () => {
    expect(
      orderPhotosForReview([photo('a'), photo('b', { looks_right: false })]).map(
        (p) => p.id
      )
    ).toEqual(['b', 'a']);
  });

  it('title counter shows from 60, warns from 70, flags over 80', () => {
    expect(titleCounter(59)).toEqual({ visible: false, warn: false, over: false });
    expect(titleCounter(72)).toEqual({ visible: true, warn: true, over: false });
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

  it('parses saved drafts safely', () => {
    expect(parseProposalDraft(null)).toBeNull();
    expect(parseProposalDraft('{oops')).toBeNull();
    expect(parseProposalDraft('{"title":"x"}')).toEqual({ title: 'x' });
  });

  it('picks the One or Many key by count', () => {
    const t = jest.fn((k: string) => k);
    tCount(t as never, 'a.b', { count: 1 });
    tCount(t as never, 'a.b', { count: 3 });
    expect(t.mock.calls.map((c) => c[0])).toEqual(['a.bOne', 'a.bMany']);
  });
});
