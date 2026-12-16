import {
  AI_READY_MAX_CARDS,
  REEL_NEW_WINDOW_MS,
  buildCleanupCards,
  buildReelCards,
  countNonCardPending,
  isFreshLiveAiReel,
  mergeAiReadyCards,
  type PendingCleanupJob,
} from './aiReadyCards';
import type { MerchantReel } from '../../services/merchantReelsApi';

const NOW = Date.parse('2026-12-02T20:00:00Z');

const job = (over: Partial<PendingCleanupJob> = {}): PendingCleanupJob => ({
  id: 'job-1',
  item: { id: 'item-1', name: 'Red sneakers' },
  results: [
    {
      id: 'r1',
      status: 'ready',
      original_image_url: 'https://img/o1.jpg',
      cleaned_image_url: 'https://img/c1.jpg',
      created_at: '2026-12-02T19:00:00Z',
      completed_at: '2026-12-02T19:05:00Z',
    },
  ],
  ...over,
});

const reel = (over: Partial<MerchantReel> = {}): MerchantReel => ({
  id: 'reel-1',
  business_id: 'b1',
  subject_type: 'item',
  subject_id: 'i1',
  subject_title: 'Red sneakers',
  caption: null,
  generation_source: 'ai',
  moderation_status: 'approved',
  processing_status: 'ready',
  is_active: true,
  video_url: 'https://v/1.mp4',
  thumbnail_url: 'https://v/1.jpg',
  published_at: '2026-12-02T18:00:00Z',
  updated_at: '2026-12-02T18:00:00Z',
  ...over,
});

describe('buildCleanupCards', () => {
  it('makes one card per ready result with the item name and both images', () => {
    expect(buildCleanupCards([job()])).toEqual([
      {
        type: 'cleanup',
        id: 'r1',
        jobId: 'job-1',
        itemName: 'Red sneakers',
        cleanedUrl: 'https://img/c1.jpg',
        originalUrl: 'https://img/o1.jpg',
        at: Date.parse('2026-12-02T19:05:00Z'),
      },
    ]);
  });

  it('prefers the variant name and skips failed or image-less results', () => {
    const cards = buildCleanupCards([
      job({
        item_variant: { id: 'v1', name: 'Size 42' },
        results: [
          { id: 'ok', status: 'ready', cleaned_image_url: 'https://img/c.jpg' },
          { id: 'bad', status: 'failed', cleaned_image_url: null },
          { id: 'none', status: 'ready', cleaned_image_url: null },
        ],
      }),
    ]);
    expect(cards.map((c) => c.id)).toEqual(['ok']);
    expect(cards[0].itemName).toBe('Size 42');
    expect(cards[0].originalUrl).toBeNull();
  });
});

describe('countNonCardPending', () => {
  it('counts results that stay in the Needs you list (failed)', () => {
    expect(
      countNonCardPending([
        job({
          results: [
            { id: 'a', status: 'ready', cleaned_image_url: 'x' },
            { id: 'b', status: 'failed' },
          ],
        }),
      ])
    ).toBe(1);
    expect(countNonCardPending([job()])).toBe(0);
  });
});

describe('isFreshLiveAiReel', () => {
  it('accepts a recent approved ready AI reel that is visible', () => {
    expect(isFreshLiveAiReel(reel(), NOW)).toBe(true);
  });

  it('rejects uploads, hidden, unfinished, unapproved and old reels', () => {
    expect(isFreshLiveAiReel(reel({ generation_source: 'merchant' }), NOW)).toBe(false);
    expect(isFreshLiveAiReel(reel({ is_active: false }), NOW)).toBe(false);
    expect(isFreshLiveAiReel(reel({ processing_status: 'processing' }), NOW)).toBe(false);
    expect(isFreshLiveAiReel(reel({ moderation_status: 'pending' }), NOW)).toBe(false);
    const old = new Date(NOW - REEL_NEW_WINDOW_MS - 60_000).toISOString();
    expect(isFreshLiveAiReel(reel({ published_at: old, updated_at: old }), NOW)).toBe(false);
  });
});

describe('buildReelCards', () => {
  it('skips reels the seller already dealt with', () => {
    const cards = buildReelCards([reel(), reel({ id: 'reel-2' })], new Set(['reel-1']), NOW);
    expect(cards.map((c) => c.id)).toEqual(['reel-2']);
    expect(cards[0]).toMatchObject({ type: 'reel', title: 'Red sneakers' });
  });
});

describe('mergeAiReadyCards', () => {
  it('orders newest first and caps the list', () => {
    const cleanup = Array.from({ length: 8 }, (_, i) => ({
      type: 'cleanup' as const,
      id: `c${i}`,
      jobId: 'j',
      itemName: '',
      cleanedUrl: 'u',
      originalUrl: null,
      at: 1000 + i,
    }));
    const reels = [
      { type: 'reel' as const, id: 'r', title: '', thumbnailUrl: null, at: 1004.5 },
    ];
    const merged = mergeAiReadyCards(cleanup, reels);
    expect(merged).toHaveLength(AI_READY_MAX_CARDS);
    expect(merged.map((c) => c.id)).toEqual(['c7', 'c6', 'c5', 'r', 'c4', 'c3']);
  });
});
