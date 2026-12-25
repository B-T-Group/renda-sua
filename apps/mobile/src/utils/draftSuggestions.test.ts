import { describe, expect, it } from 'vitest';
import {
  deriveDraftSuggestionItems,
  isPublishApproved,
  type DraftSuggestionsView,
} from './draftSuggestions';

function makeView(
  over: Partial<DraftSuggestionsView> = {}
): DraftSuggestionsView {
  return {
    itemId: 'item-1',
    attestationId: 'att-1',
    verdict: 'propose',
    reason: null,
    issues: [],
    suggestions: {
      proposedTitle: null,
      proposedDescription: null,
      imageActions: [],
    },
    suggestionDecisions: {},
    confidence: null,
    expiresAt: null,
    readyCleanedPhotos: [],
    openCleanupJobStatus: null,
    ...over,
  };
}

describe('deriveDraftSuggestionItems', () => {
  it('returns empty state with hasAnyContent=false when view is null or has no actionable items', () => {
    expect(deriveDraftSuggestionItems(null).hasAnyContent).toBe(false);
    expect(deriveDraftSuggestionItems(makeView()).hasAnyContent).toBe(false);
  });

  it('surfaces pending title and description suggestions until applied or dismissed', () => {
    const pending = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: 'Samsung Galaxy A15 128GB',
          proposedDescription: 'Unlocked smartphone in good condition.',
          imageActions: [],
        },
      })
    );
    expect(pending.hasAnyContent).toBe(true);
    expect(pending.pendingTitle).toBe('Samsung Galaxy A15 128GB');
    expect(pending.pendingDescription).toBe(
      'Unlocked smartphone in good condition.'
    );

    const resolved = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: 'Samsung Galaxy A15 128GB',
          proposedDescription: 'Unlocked smartphone in good condition.',
          imageActions: [],
        },
        suggestionDecisions: {
          title: {
            status: 'applied',
            value: 'Samsung Galaxy A15 128GB',
            decidedAt: '2026-12-25T10:00:00Z',
          },
          description: {
            status: 'dismissed',
            decidedAt: '2026-12-25T10:01:00Z',
          },
        },
      })
    );
    expect(resolved.pendingTitle).toBeNull();
    expect(resolved.pendingDescription).toBeNull();
    expect(resolved.hasAnyContent).toBe(false);
  });

  it('handles cleanup and replace_required image actions properly', () => {
    const d = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [
            { imageId: 'img-1', action: 'keep' },
            { imageId: 'img-2', action: 'cleanup', note: 'Cluttered background' },
            { imageId: 'img-3', action: 'replace_required', note: 'Too blurry' },
          ],
        },
      })
    );
    expect(d.pendingCleanupActions).toHaveLength(1);
    expect(d.pendingCleanupActions[0]?.imageId).toBe('img-2');
    expect(d.replaceRequiredActions).toHaveLength(1);
    expect(d.replaceRequiredActions[0]?.imageId).toBe('img-3');
    expect(d.hasAnyContent).toBe(true);
  });

  it('hides cleanup suggestion when dismissed, ready, or cleanup job is already open', () => {
    const dismissed = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [{ imageId: 'img-2', action: 'cleanup' }],
        },
        suggestionDecisions: {
          'image:img-2': {
            status: 'dismissed',
            decidedAt: '2026-12-25T10:00:00Z',
          },
        },
      })
    );
    expect(dismissed.pendingCleanupActions).toHaveLength(0);
    expect(dismissed.hasAnyContent).toBe(false);

    const withReady = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [{ imageId: 'img-2', action: 'cleanup' }],
        },
        readyCleanedPhotos: [
          {
            jobId: 'job-1',
            resultId: 'res-1',
            itemImageId: 'img-2',
            originalImageUrl: 'https://img/orig.jpg',
            cleanedImageUrl: 'https://img/clean.jpg',
            confidenceTier: 'high',
            status: 'completed',
          },
        ],
      })
    );
    expect(withReady.pendingCleanupActions).toHaveLength(0);
    expect(withReady.readyCleanedPhotos).toHaveLength(1);
    expect(withReady.hasAnyContent).toBe(true);

    const withOpenJob = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [{ imageId: 'img-2', action: 'cleanup' }],
        },
        openCleanupJobStatus: 'processing',
      })
    );
    expect(withOpenJob.pendingCleanupActions).toHaveLength(0);
    expect(withOpenJob.openCleanupJobStatus).toBe('processing');
    expect(withOpenJob.hasAnyContent).toBe(true);
  });
});

describe('isPublishApproved', () => {
  it('returns true only when moderation_status is approved', () => {
    expect(isPublishApproved('approved')).toBe(true);
    expect(isPublishApproved('pending')).toBe(false);
    expect(isPublishApproved(null)).toBe(false);
    expect(isPublishApproved(undefined)).toBe(false);
  });
});

describe('deriveDraftSuggestionItems hides suggestions identical to the current draft copy', () => {
  const view = () =>
    makeView({
      suggestions: {
        proposedTitle: 'visine  sterile red eye relief eye drops',
        proposedDescription: 'New description',
        imageActions: [],
      },
    });

  it('drops a title suggestion identical to the current title but keeps a different description', () => {
    const d = deriveDraftSuggestionItems(view(), {
      title: 'Visine Sterile Red Eye Relief Eye Drops',
      description: 'Old description',
    });
    expect(d.pendingTitle).toBeNull();
    expect(d.pendingDescription).toBe('New description');
    expect(d.hasAnyContent).toBe(true);
  });

  it('reports no content when every suggestion is identical to the current copy', () => {
    const d = deriveDraftSuggestionItems(view(), {
      title: 'Visine Sterile Red Eye Relief Eye Drops',
      description: 'New description',
    });
    expect(d.pendingTitle).toBeNull();
    expect(d.pendingDescription).toBeNull();
    expect(d.hasAnyContent).toBe(false);
  });

  it('keeps suggestions when no current copy is passed', () => {
    expect(deriveDraftSuggestionItems(view()).pendingTitle).toBe(
      'visine  sterile red eye relief eye drops'
    );
  });
});
