import { describe, expect, it, vi } from 'vitest';
import {
  IGNORE_EDITS,
  acceptButtonMode,
  acceptEditsFor,
  expectedFieldKeys,
  planCarouselSync,
  restoreAt,
  runOptimistic,
  suggestionEntries,
  suggestionFields,
  type SuggestionFieldKey,
} from './aiReviewCards';
import type { BusinessItemAiProposalPayload } from '../../types/adminItems';
import type { ReviewQueueEntry } from '../../types/reviewQueue';

const payload = (
  over: Partial<NonNullable<BusinessItemAiProposalPayload['proposal']>> = {},
  item: Partial<NonNullable<BusinessItemAiProposalPayload['item']>> = {}
): BusinessItemAiProposalPayload => ({
  item: {
    id: 'i1',
    name: 'red shoes',
    description: 'nice',
    price: 5000,
    currency: 'XAF',
    moderation_status: 'proposal_pending',
    item_images: [],
    ...item,
  },
  proposal: {
    id: 'p1',
    decision_reason: null,
    proposed_title: 'Red leather sneakers',
    proposed_description: 'Soft red leather sneakers, sizes 38 to 44.',
    price_review: { flagged: true, message: null, suggested_price: 4500 },
    ...over,
  },
});

const set = (...keys: SuggestionFieldKey[]) => new Set<SuggestionFieldKey>(keys);

describe('suggestionFields', () => {
  it('lists only fields with a real suggestion, title then price then description', () => {
    expect(suggestionFields(payload()).map((f) => f.key)).toEqual(['title', 'price', 'description']);
  });

  it('drops a suggestion equal to the current value, an empty one and an unflagged price', () => {
    const fields = suggestionFields(
      payload(
        {
          proposed_title: ' red shoes ',
          proposed_description: '',
          price_review: { flagged: false, message: null, suggested_price: 4500 },
        },
        {}
      )
    );
    expect(fields).toEqual([]);
  });

  it('drops a flagged price without a suggested amount', () => {
    const fields = suggestionFields(
      payload({ price_review: { flagged: true, message: 'Looks high', suggested_price: null } })
    );
    expect(fields.map((f) => f.key)).toEqual(['title', 'description']);
  });

  it('returns nothing when the proposal is gone', () => {
    expect(suggestionFields({ item: null, proposal: null })).toEqual([]);
    expect(suggestionFields(null)).toEqual([]);
  });

  it('reads a string price from the item', () => {
    const price = suggestionFields(payload({}, { price: '5000.00' })).find((f) => f.key === 'price');
    expect(price).toEqual({ key: 'price', current: 5000, suggested: 4500 });
  });
});

describe('partial accept', () => {
  const fields = suggestionFields(payload());

  it('sends every checked field', () => {
    expect(acceptEditsFor(fields, set('title', 'description', 'price'))).toEqual({
      applyTitle: true,
      applyDescription: true,
      applyPrice: true,
      price: 4500,
    });
  });

  it('keeps unchecked fields as they are', () => {
    expect(acceptEditsFor(fields, set('title'))).toEqual({ applyTitle: true, applyDescription: false });
    expect(acceptEditsFor(fields, set('price'))).toEqual({
      applyTitle: false,
      applyDescription: false,
      applyPrice: true,
      price: 4500,
    });
  });

  it('never applies a field the card does not show', () => {
    const titleOnly = suggestionFields(payload({ proposed_description: null, price_review: undefined }));
    expect(acceptEditsFor(titleOnly, set('title', 'description', 'price'))).toEqual({
      applyTitle: true,
      applyDescription: false,
    });
  });

  it('nothing checked is the same request as Ignore', () => {
    expect(acceptEditsFor(fields, set())).toEqual(IGNORE_EDITS);
  });

  it('labels the button by what is checked', () => {
    expect(acceptButtonMode(fields, set('title', 'description', 'price'))).toBe('all');
    expect(acceptButtonMode(fields, set('title'))).toBe('selected');
    expect(acceptButtonMode(fields, set())).toBe('none');
  });
});

describe('queue entries', () => {
  const entry = (id: string, proposal: ReviewQueueEntry['proposal']): ReviewQueueEntry => ({
    item_id: id,
    name: id,
    moderation_status: 'proposal_pending',
    thumbnail_url: null,
    section: 'ready',
    waiting_on_photo_review: false,
    photos: null,
    proposal,
    updated_at: '2026-12-13T00:00:00Z',
  });

  it('keeps items with a proposal and says which fields to expect', () => {
    const items = [
      entry('a', { has_title: true, has_description: false, has_price: true }),
      entry('b', null),
    ];
    expect(suggestionEntries(items).map((i) => i.item_id)).toEqual(['a']);
    expect(expectedFieldKeys(items[0])).toEqual(['title', 'price']);
    expect(expectedFieldKeys(items[1])).toEqual([]);
  });
});

describe('planCarouselSync', () => {
  it('slides to the next card when the visible one is removed', () => {
    expect(planCarouselSync(['a', 'b', 'c'], ['b', 'c'], 0)).toEqual({ kind: 'slide', slideTo: 1, index: 0 });
    expect(planCarouselSync(['a', 'b', 'c'], ['a', 'c'], 1)).toEqual({ kind: 'slide', slideTo: 2, index: 1 });
  });

  it('slides back when the last card is removed', () => {
    expect(planCarouselSync(['a', 'b', 'c'], ['a', 'b'], 2)).toEqual({ kind: 'slide', slideTo: 1, index: 1 });
  });

  it('keeps the visible card when another one changes', () => {
    expect(planCarouselSync(['a', 'b', 'c'], ['b', 'c'], 2)).toEqual({ kind: 'sync', index: 1 });
    // Rollback: a card comes back before the visible one.
    expect(planCarouselSync(['b', 'c'], ['a', 'b', 'c'], 0)).toEqual({ kind: 'sync', index: 1 });
  });

  it('empties cleanly', () => {
    expect(planCarouselSync(['a'], [], 0)).toEqual({ kind: 'sync', index: 0 });
  });
});

describe('runOptimistic (rollback)', () => {
  it('hides first, then keeps it hidden on success', async () => {
    const calls: string[] = [];
    const ok = await runOptimistic({
      hide: () => calls.push('hide'),
      request: async () => {
        calls.push('request');
        return { success: true };
      },
      restore: () => calls.push('restore'),
      onError: () => calls.push('error'),
      onSuccess: () => calls.push('success'),
    });
    expect(ok).toBe(true);
    expect(calls).toEqual(['hide', 'request', 'success']);
  });

  it('restores the card and reports the error when the request throws', async () => {
    const onError = vi.fn();
    const restore = vi.fn();
    const ok = await runOptimistic({
      hide: () => undefined,
      request: () => Promise.reject(new Error('Network')),
      restore,
      onError,
    });
    expect(ok).toBe(false);
    expect(restore).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0][0] as Error).message).toBe('Network');
  });

  it('treats a false result as a failure', async () => {
    const restore = vi.fn();
    expect(
      await runOptimistic({ hide: () => undefined, request: async () => false, restore, onError: () => undefined })
    ).toBe(false);
    expect(restore).toHaveBeenCalled();
  });

  it('restoreAt puts the card back in its old place, once', () => {
    const key = (s: string) => s;
    expect(restoreAt(['a', 'c'], 'b', 1, key)).toEqual(['a', 'b', 'c']);
    expect(restoreAt(['a', 'b'], 'b', 0, key)).toEqual(['a', 'b']);
    expect(restoreAt(['a'], 'z', 9, key)).toEqual(['a', 'z']);
  });
});

describe('approved items with non-blocking suggestions', () => {
  it('extracts suggestionFields and keeps suggestionEntries when moderation_status is approved', () => {
    const approvedPayload = payload({}, { moderation_status: 'approved' });
    expect(suggestionFields(approvedPayload).map((f) => f.key)).toEqual([
      'title',
      'price',
      'description',
    ]);
    const approvedEntry: ReviewQueueEntry = {
      item_id: 'i-approved',
      name: 'red shoes',
      moderation_status: 'approved',
      thumbnail_url: null,
      section: 'ready',
      waiting_on_photo_review: false,
      photos: null,
      proposal: { has_title: true, has_description: false, has_price: false },
      updated_at: '2026-12-28T10:00:00Z',
    };
    expect(suggestionEntries([approvedEntry])).toHaveLength(1);
  });
});
