import type { AiImageCleanupPendingJob } from '../hooks/useAiImageCleanup';
import {
  AI_READY_MAX_CARDS,
  buildAiReadyCleanupCards,
  countNonCardPending,
} from './aiReadyCleanup';

const job = (over: Partial<AiImageCleanupPendingJob> = {}): AiImageCleanupPendingJob => ({
  id: 'job-1',
  item_id: 'item-1',
  status: 'ready_for_review',
  item: { id: 'item-1', name: 'Red sneakers' },
  results: [
    {
      id: 'r1',
      status: 'ready',
      original_image_url: 'https://img/o1.jpg',
      cleaned_image_url: 'https://img/c1.jpg',
      completed_at: '2026-12-02T19:05:00Z',
    },
  ],
  ...over,
});

describe('buildAiReadyCleanupCards', () => {
  it('makes one card per ready result with names and both images', () => {
    expect(buildAiReadyCleanupCards([job()])).toEqual([
      {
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
    const cards = buildAiReadyCleanupCards([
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
  });

  it('shows newest first and caps the list', () => {
    const results = Array.from({ length: 9 }, (_, i) => ({
      id: `r${i}`,
      status: 'ready',
      cleaned_image_url: 'u',
      created_at: new Date(Date.UTC(2026, 11, 2, 10, i)).toISOString(),
    }));
    const cards = buildAiReadyCleanupCards([job({ results })]);
    expect(cards).toHaveLength(AI_READY_MAX_CARDS);
    expect(cards[0].id).toBe('r8');
  });
});

describe('countNonCardPending', () => {
  it('counts the results that stay in the older banner (failed)', () => {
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
