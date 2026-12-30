import { describe, expect, it } from 'vitest';
import type { DraftSuggestionsView } from './draftSuggestions';
import {
  derivePhotoQualityWarnings,
  deriveUnifiedPhotoWarnings,
  hasPendingPhotoQuality,
  swapDraftPhoto,
  type DraftPhotoQuality,
} from './photoQuality';

const photo = (o: Partial<DraftPhotoQuality>): DraftPhotoQuality => ({
  imageId: 'a', imageUrl: 'https://x/a.jpg', isMain: true, status: 'scored', score: 60, issues: [], aiIssues: [], ...o,
});
const view = (photoQuality: DraftPhotoQuality[] | undefined, o: Partial<DraftSuggestionsView> = {}): DraftSuggestionsView => ({
  itemId: 'i', attestationId: null, verdict: null, reason: null, issues: [],
  suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [] },
  suggestionDecisions: {}, confidence: null, expiresAt: null, readyCleanedPhotos: [], openCleanupJobStatus: null,
  photoQuality, ...o,
});

describe('derivePhotoQualityWarnings', () => {
  it('is empty for older servers and clean photos', () => {
    expect(derivePhotoQualityWarnings(null)).toEqual([]);
    expect(derivePhotoQualityWarnings(view(undefined))).toEqual([]);
    expect(derivePhotoQualityWarnings(view([photo({ issues: ['unknown'] })]))).toEqual([]);
  });
  it('shows the most serious issue per photo', () => {
    const out = derivePhotoQualityWarnings(view([
      photo({ issues: ['washed_out', 'blurry'], aiIssues: ['screenshot'] }),
      photo({ imageId: 'b', isMain: false, aiIssues: ['busy_background'] }),
    ]));
    expect(out.map((w) => [w.imageId, w.issue])).toEqual([['a', 'blurry'], ['b', 'busy_background']]);
  });
  it('skips kept photos and photos already covered by the suggestions card', () => {
    const v = view([photo({ issues: ['dark'] }), photo({ imageId: 'b', aiIssues: ['off_center'] })], {
      suggestions: { proposedTitle: null, proposedDescription: null, imageActions: [{ imageId: 'b', action: 'cleanup' }] },
    });
    expect(derivePhotoQualityWarnings(v, ['a'])).toEqual([]);
    expect(derivePhotoQualityWarnings({ ...v, suggestions: { ...v.suggestions, imageActions: [{ imageId: 'a', action: 'replace_required' }] }, openCleanupJobStatus: 'running' })).toEqual([]);
  });
});

describe('swapDraftPhoto', () => {
  const api = (fail?: string) => {
    const calls: string[] = [];
    const rec = (n: string) => async (id: string) => {
      calls.push(n + ':' + id);
      if (fail === n + ':' + id) throw new Error('no');
    };
    return { calls, api: { associate: rec('add'), setAsMain: rec('main'), disassociate: rec('drop') } };
  };
  it('adds the new photo before removing the old one', async () => {
    const a = api();
    await swapDraftPhoto(a.api, 'i', 'old', 'new', true);
    expect(a.calls).toEqual(['add:new', 'main:new', 'drop:old']);
  });
  it('rolls back when removal fails', async () => {
    const a = api('drop:old');
    await expect(swapDraftPhoto(a.api, 'i', 'old', 'new', true)).rejects.toThrow('no');
    expect(a.calls.slice(3)).toEqual(['main:old', 'drop:new']);
  });
});


describe('deriveUnifiedPhotoWarnings', () => {
  it('produces one warning per photo when both replace_required and quality issues exist', () => {
    const view = {
      itemId: 'i1',
      attestationId: 'a1',
      verdict: 'propose' as const,
      reason: null,
      issues: [],
      suggestions: {
        proposedTitle: null,
        proposedDescription: null,
        imageActions: [
          { imageId: 'img-1', action: 'replace_required' as const, note: 'too dark' },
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
          status: 'scored' as const,
          score: 30,
          issues: ['blurry'],
          aiIssues: [],
        },
        {
          imageId: 'img-2',
          imageUrl: 'https://cdn/2.jpg',
          isMain: false,
          status: 'scored' as const,
          score: 40,
          issues: ['dark'],
          aiIssues: [],
        },
      ],
    };
    const warnings = deriveUnifiedPhotoWarnings(view);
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

  it('detects pending photo quality for single follow-up recheck', () => {
    expect(hasPendingPhotoQuality(null)).toBe(false);
    expect(
      hasPendingPhotoQuality({
        photoQuality: [
          { imageId: '1', imageUrl: '', isMain: true, status: 'pending', score: null, issues: [], aiIssues: [] },
        ],
      } as never)
    ).toBe(true);
    expect(
      hasPendingPhotoQuality({
        photoQuality: [
          { imageId: '1', imageUrl: '', isMain: true, status: 'scored', score: 90, issues: [], aiIssues: [] },
        ],
      } as never)
    ).toBe(false);
  });
});
