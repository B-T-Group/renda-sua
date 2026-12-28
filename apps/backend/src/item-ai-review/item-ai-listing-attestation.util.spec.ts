import {
  buildSortedPhotoLineage,
  computeListingAttestationFingerprint,
  fingerprintsMatch,
  hasHighKeyFieldConfidence,
  extractUnresolvedNonBlockingSuggestions,
  isAttestationVerdictEligibleForFastPath,
  normalizeAttestationText,
  photoLineageKey,
} from './item-ai-listing-attestation.util';

describe('item-ai-listing-attestation.util', () => {
  describe('normalizeAttestationText (Decision 2)', () => {
    it('trims, collapses whitespace, and ignores case', () => {
      expect(normalizeAttestationText('  Nike   Air   Max 90  ')).toBe(
        'nike air max 90'
      );
      expect(normalizeAttestationText('nike air max 90')).toBe(
        'nike air max 90'
      );
      expect(normalizeAttestationText(null)).toBe('');
    });

    it('produces identical fingerprints for spacing and casing tweaks', () => {
      const base = {
        title: 'Nivea Body Lotion 400ml',
        description: 'Rich moisturizing body lotion for dry skin.',
        categoryName: 'Beauty',
        subCategoryName: 'Skincare',
        brandName: 'Nivea',
        isUsed: false,
        dimensions: '400ml',
        photoLineage: ['img-1:uploads/orig-1.jpg'],
      };
      const tweaked = {
        ...base,
        title: '  nivea   body lotion   400ML ',
        description: 'RICH moisturizing   body lotion for dry skin.  ',
        dimensions: ' 400ML ',
      };
      const fp1 = computeListingAttestationFingerprint(base);
      const fp2 = computeListingAttestationFingerprint(tweaked);
      expect(fingerprintsMatch(fp1, fp2)).toBe(true);
    });

    it('produces different fingerprints when any word changes', () => {
      const base = {
        title: 'Nivea Body Lotion 400ml',
        description: 'Rich moisturizing body lotion.',
        categoryName: 'Beauty',
        subCategoryName: 'Skincare',
        brandName: 'Nivea',
        isUsed: false,
        dimensions: '400ml',
        photoLineage: ['img-1:uploads/orig-1.jpg'],
      };
      const edited = { ...base, title: 'Nivea Body Cream 400ml' };
      expect(
        fingerprintsMatch(
          computeListingAttestationFingerprint(base),
          computeListingAttestationFingerprint(edited)
        )
      ).toBe(false);
    });
  });

  describe('photo lineage fingerprinting (Decision 6)', () => {
    it('keeps the same lineage key across upload, cleanup accept, revert, reapply, and content-hash reuse', () => {
      const uploaded = {
        id: 'img-1',
        original_s3_key: null,
        s3_key: 'uploads/orig-1.jpg',
        content_hash: 'hash-abc',
      };
      const cleanupAccepted = {
        id: 'img-1',
        original_s3_key: 'uploads/orig-1.jpg',
        s3_key: 'cleaned/enhanced-1.jpg',
        content_hash: 'hash-abc',
      };
      const reverted = {
        id: 'img-1',
        original_s3_key: 'uploads/orig-1.jpg',
        s3_key: 'uploads/orig-1.jpg',
        content_hash: 'hash-abc',
      };
      const reusedPreviouslyCleaned = {
        id: 'img-1',
        original_s3_key: 'uploads/orig-1.jpg',
        s3_key: 'cleaned/prev-reused.jpg',
        content_hash: 'hash-abc',
      };

      const expected = photoLineageKey(uploaded);
      expect(photoLineageKey(cleanupAccepted)).toBe(expected);
      expect(photoLineageKey(reverted)).toBe(expected);
      expect(photoLineageKey(reusedPreviouslyCleaned)).toBe(expected);
    });

    it('changes fingerprint when a photo is replaced, added, or removed', () => {
      const orig = buildSortedPhotoLineage([
        { id: 'img-1', original_s3_key: null, s3_key: 'uploads/orig-1.jpg' },
      ]);
      const swapped = buildSortedPhotoLineage([
        { id: 'img-2', original_s3_key: null, s3_key: 'uploads/orig-2.jpg' },
      ]);
      const added = buildSortedPhotoLineage([
        { id: 'img-1', original_s3_key: null, s3_key: 'uploads/orig-1.jpg' },
        { id: 'img-2', original_s3_key: null, s3_key: 'uploads/orig-2.jpg' },
      ]);

      expect(swapped).not.toEqual(orig);
      expect(added).not.toEqual(orig);
    });
  });

  describe('verdict & suggestion decisions (Decision 5)', () => {
    it('approves immediately when verdict is approve', () => {
      expect(
        isAttestationVerdictEligibleForFastPath(
          'approve',
          { proposedTitle: null, proposedDescription: null, imageActions: [] },
          {}
        )
      ).toEqual({ eligible: true });
    });

    it('never approves when verdict is reject', () => {
      expect(
        isAttestationVerdictEligibleForFastPath(
          'reject',
          { proposedTitle: null, proposedDescription: null, imageActions: [] },
          {}
        ).eligible
      ).toBe(false);
    });

    it('allows fast-path approval for propose when suggestions are non-blocking', () => {
      const suggestions = {
        proposedTitle: 'Better Title',
        proposedDescription: 'Better Desc',
        imageActions: [
          { imageId: 'img-1', action: 'cleanup' as const, note: 'clutter' },
        ],
      };

      expect(
        isAttestationVerdictEligibleForFastPath('propose', suggestions, {})
      ).toEqual({ eligible: true });

      const unresolved = extractUnresolvedNonBlockingSuggestions(suggestions, {
        title: { status: 'applied', value: 'Better Title', decidedAt: 'now' },
      });
      expect(unresolved.proposedTitle).toBeNull();
      expect(unresolved.proposedDescription).toBe('Better Desc');
      expect(unresolved.imageActions).toHaveLength(1);
      expect(unresolved.hasPending).toBe(true);
    });

    it('blocks fast-path when rubric.appropriate is false', () => {
      expect(
        isAttestationVerdictEligibleForFastPath(
          'propose',
          { proposedTitle: 'Safer Title', proposedDescription: null, imageActions: [] },
          {},
          { appropriate: false }
        )
      ).toEqual({ eligible: false, reason: 'inappropriate' });
    });

    it('never fast-paths a replace_required image action even if dismissed', () => {
      const res = isAttestationVerdictEligibleForFastPath(
        'propose',
        {
          proposedTitle: null,
          proposedDescription: null,
          imageActions: [
            { imageId: 'img-1', action: 'replace_required', note: 'too blurry' },
          ],
        },
        { 'image:img-1': { status: 'dismissed', decidedAt: 'now' } }
      );
      expect(res).toEqual({ eligible: false, reason: 'image_replace_required' });
    });
  });

  describe('hasHighKeyFieldConfidence', () => {
    it('requires high confidence on name, description, and categoryName', () => {
      expect(
        hasHighKeyFieldConfidence({
          name: 'high',
          description: 'high',
          categoryName: 'high',
          price: 'low',
        })
      ).toBe(true);
      expect(
        hasHighKeyFieldConfidence({
          name: 'medium',
          description: 'high',
          categoryName: 'high',
        })
      ).toBe(false);
    });
  });
});
