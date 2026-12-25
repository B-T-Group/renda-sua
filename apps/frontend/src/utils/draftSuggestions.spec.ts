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

describe('deriveDraftSuggestionItems (web)', () => {
  it('returns hasAnyContent=false when empty', () => {
    expect(deriveDraftSuggestionItems(null).hasAnyContent).toBe(false);
    expect(deriveDraftSuggestionItems(makeView()).hasAnyContent).toBe(false);
  });

  it('filters out applied/dismissed text and cleanup suggestions while keeping replace_required', () => {
    const derived = deriveDraftSuggestionItems(
      makeView({
        suggestions: {
          proposedTitle: 'Refined title',
          proposedDescription: 'Refined description',
          imageActions: [
            { imageId: 'img-1', action: 'cleanup' },
            { imageId: 'img-2', action: 'replace_required', note: 'Blurry' },
          ],
        },
        suggestionDecisions: {
          title: {
            status: 'applied',
            value: 'Refined title',
            decidedAt: '2026-12-25T10:00:00Z',
          },
          'image:img-1': {
            status: 'dismissed',
            decidedAt: '2026-12-25T10:01:00Z',
          },
        },
      })
    );
    expect(derived.pendingTitle).toBeNull();
    expect(derived.pendingDescription).toBe('Refined description');
    expect(derived.pendingCleanupActions).toHaveLength(0);
    expect(derived.replaceRequiredActions).toHaveLength(1);
    expect(derived.hasAnyContent).toBe(true);
  });

  it('detects approved moderation status', () => {
    expect(isPublishApproved('approved')).toBe(true);
    expect(isPublishApproved('pending')).toBe(false);
    expect(isPublishApproved(undefined)).toBe(false);
  });
});
