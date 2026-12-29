import {
  hasActionableAiSuggestions,
  hasBlockingAiReviewIssues,
} from './ai-review-blocking.util';

const clean = {
  decision: 'approve' as const,
  proposedTitle: null,
  proposedDescription: null,
  imageActions: [{ imageId: 'img-1', action: 'keep' }],
  rubric: { appropriate: true },
};

describe('hasBlockingAiReviewIssues', () => {
  it('holds approval for reject, policy failure, replace_required, or image-quality prefilter', () => {
    expect(hasBlockingAiReviewIssues({ ...clean, decision: 'reject' }, { imageQualityBlocksApproval: false })).toBe(true);
    expect(
      hasBlockingAiReviewIssues(
        { ...clean, rubric: { appropriate: false } },
        { imageQualityBlocksApproval: false }
      )
    ).toBe(true);
    expect(
      hasBlockingAiReviewIssues(
        { ...clean, imageActions: [{ imageId: 'img-1', action: 'replace_required' }] },
        { imageQualityBlocksApproval: false }
      )
    ).toBe(true);
    expect(hasBlockingAiReviewIssues(clean, { imageQualityBlocksApproval: true })).toBe(true);
  });

  it('does not block optional title, description, price, or cleanup suggestions', () => {
    expect(
      hasBlockingAiReviewIssues(
        {
          decision: 'propose',
          proposedTitle: 'Nivea Body Lotion 400ml',
          proposedDescription: 'Clearer copy',
          proposedPrice: 2800,
          imageActions: [{ imageId: 'img-1', action: 'cleanup' }],
          rubric: { appropriate: true },
        },
        { imageQualityBlocksApproval: false }
      )
    ).toBe(false);
  });
});

describe('hasActionableAiSuggestions', () => {
  it('ignores blank copy and keep-only image actions', () => {
    expect(hasActionableAiSuggestions({ ...clean, proposedTitle: '   ', proposedDescription: '' })).toBe(false);
  });

  it('treats trimmed title, description, price, or non-keep image actions as actionable', () => {
    expect(hasActionableAiSuggestions({ ...clean, proposedTitle: 'Better title' })).toBe(true);
    expect(hasActionableAiSuggestions({ ...clean, proposedDescription: 'Better description' })).toBe(true);
    expect(hasActionableAiSuggestions({ ...clean, proposedPrice: 2500 })).toBe(true);
    expect(
      hasActionableAiSuggestions({
        ...clean,
        imageActions: [{ imageId: 'img-1', action: 'cleanup' }],
      })
    ).toBe(true);
  });
});
