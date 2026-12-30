import {
  deriveUnifiedPhotoWarnings,
  hasPendingPhotoQuality,
} from '../../../../utils/photoQuality';

describe('web photo-first add-item alignment helpers', () => {
  it('merges replace_required and quality issues into one warning per photo', () => {
    const warnings = deriveUnifiedPhotoWarnings({
      itemId: 'item-1',
      attestationId: 'att-1',
      verdict: 'propose',
      reason: null,
      issues: [],
      suggestions: {
        proposedTitle: 'Better Title',
        proposedDescription: null,
        imageActions: [
          { imageId: 'img-1', action: 'replace_required', note: 'dark' },
        ],
      },
      suggestionDecisions: {},
      confidence: null,
      expiresAt: null,
      readyCleanedPhotos: [],
      openCleanupJobStatus: null,
      photoQuality: [
        {
          imageId: 'img-1',
          imageUrl: 'https://cdn/1.jpg',
          isMain: true,
          status: 'scored',
          score: 30,
          issues: ['blurry'],
          aiIssues: [],
        },
        {
          imageId: 'img-2',
          imageUrl: 'https://cdn/2.jpg',
          isMain: false,
          status: 'scored',
          score: 40,
          issues: ['dark'],
          aiIssues: [],
        },
      ],
    });
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toEqual({
      kind: 'replace_required',
      imageId: 'img-1',
      imageUrl: 'https://cdn/1.jpg',
      isMain: true,
    });
    expect(warnings[1]).toEqual({
      kind: 'quality',
      imageId: 'img-2',
      imageUrl: 'https://cdn/2.jpg',
      isMain: false,
      issue: 'dark',
    });
  });

  it('detects pending photo quality for single client-side follow-up recheck', () => {
    expect(hasPendingPhotoQuality(null)).toBe(false);
    expect(
      hasPendingPhotoQuality({
        photoQuality: [
          { imageId: 'img-1', imageUrl: '', isMain: true, status: 'pending', score: null, issues: [], aiIssues: [] },
        ],
      } as never)
    ).toBe(true);
  });
});
