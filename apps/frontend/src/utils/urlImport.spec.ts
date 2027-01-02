import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';
import {
  buildCreateOverrides,
  buildInitialSelection,
  MAX_URL_IMPORT_PRODUCTS,
  countDuplicateCandidates,
  extractUrlImportErrorCode,
  formatSourceUrlLabel,
  isCandidateSelectable,
  normalizeAndValidateImportUrl,
  resolveCandidatePrice,
  type UrlImportCandidate,
} from './urlImport';

function makeCandidate(
  overrides: Partial<UrlImportCandidate> = {}
): UrlImportCandidate {
  return {
    candidateId: 'cand-1',
    name: 'Leather tote bag',
    description: 'Everyday leather tote',
    brand: 'Maison Akwa',
    categoryName: 'Fashion',
    subCategoryName: 'Bags',
    categoryHint: 'Bags',
    sku: 'SKU-1',
    productUrl: 'https://akwastyle.com/products/leather-tote',
    sourceImageUrl: 'https://akwastyle.com/img/tote.jpg',
    previewPath: '/business-items/url-import/sessions/s1/preview/cand-1',
    extractedPrice: 25000,
    extractedCurrency: 'XAF',
    businessCurrency: 'XAF',
    currencyMatch: true,
    prefillPrice: 25000,
    fingerprint: 'fp-1',
    duplicateStatus: 'none',
    existingItemId: null,
    existingItemName: null,
    duplicateReason: null,
    variantCount: 1,
    selectedByDefault: true,
    ...overrides,
  };
}

describe('urlImport utils', () => {
  describe('normalizeAndValidateImportUrl', () => {
    it('accepts valid https and http URLs', () => {
      const res = normalizeAndValidateImportUrl(
        'https://www.akwastyle.com/collections/new-arrivals'
      );
      expect(res).toEqual({
        ok: true,
        url: 'https://www.akwastyle.com/collections/new-arrivals',
        displayHost: 'akwastyle.com',
      });
    });

    it('auto-prepends https:// for scheme-less domains', () => {
      const res = normalizeAndValidateImportUrl('akwastyle.com/new-arrivals');
      expect(res).toEqual({
        ok: true,
        url: 'https://akwastyle.com/new-arrivals',
        displayHost: 'akwastyle.com',
      });
    });

    it('rejects non-http(s) schemes and malformed URLs', () => {
      expect(normalizeAndValidateImportUrl('')).toEqual({
        ok: false,
        errorCode: 'INVALID_URL',
      });
      expect(normalizeAndValidateImportUrl('javascript:alert(1)')).toEqual({
        ok: false,
        errorCode: 'INVALID_URL',
      });
      expect(normalizeAndValidateImportUrl('ftp://files.example.com/a')).toEqual({
        ok: false,
        errorCode: 'INVALID_URL',
      });
      expect(normalizeAndValidateImportUrl('localhost/test')).toEqual({
        ok: false,
        errorCode: 'INVALID_URL',
      });
      expect(
        normalizeAndValidateImportUrl('https://akwastyle.com/has space')
      ).toEqual({
        ok: false,
        errorCode: 'INVALID_URL',
      });
    });
  });

  describe('extractUrlImportErrorCode', () => {
    it('reads errorCode from axios response data or HTTP 429', () => {
      expect(
        extractUrlImportErrorCode({
          response: { status: 422, data: { errorCode: 'SITE_BLOCKED_FETCH' } },
        })
      ).toBe('SITE_BLOCKED_FETCH');

      expect(
        extractUrlImportErrorCode({
          response: {
            status: 400,
            data: { message: { errorCode: 'BLOCKED_URL' } },
          },
        })
      ).toBe('BLOCKED_URL');

      expect(
        extractUrlImportErrorCode({ response: { status: 429, data: {} } })
      ).toBe('RATE_LIMITED');

      expect(extractUrlImportErrorCode(new Error('network'))).toBeNull();
    });
  });

  describe('candidate selection & duplicate helpers', () => {
    it('excludes exact duplicates from selection while keeping similar and new items', () => {
      const candidates = [
        makeCandidate({ candidateId: 'c1', duplicateStatus: 'none', selectedByDefault: true }),
        makeCandidate({ candidateId: 'c2', duplicateStatus: 'similar', selectedByDefault: true }),
        makeCandidate({ candidateId: 'c3', duplicateStatus: 'exact', selectedByDefault: false }),
      ];

      expect(isCandidateSelectable(candidates[0])).toBe(true);
      expect(isCandidateSelectable(candidates[1])).toBe(true);
      expect(isCandidateSelectable(candidates[2])).toBe(false);
      expect(buildInitialSelection(candidates)).toEqual(['c1', 'c2']);
      expect(countDuplicateCandidates(candidates)).toBe(1);
    });
  });

  describe('price resolution & overrides', () => {
    it('uses prefillPrice only when currency matches, and prefers user override', () => {
      const matching = makeCandidate({
        candidateId: 'c1',
        currencyMatch: true,
        prefillPrice: 25000,
      });
      const mismatched = makeCandidate({
        candidateId: 'c2',
        currencyMatch: false,
        extractedPrice: 49.99,
        extractedCurrency: 'USD',
        prefillPrice: null,
      });

      expect(resolveCandidatePrice(matching, {})).toBe(25000);
      expect(resolveCandidatePrice(mismatched, {})).toBeNull();
      expect(resolveCandidatePrice(mismatched, { c2: '30000' })).toBe(30000);

      expect(
        buildCreateOverrides(['c1', 'c2'], [matching, mismatched], {
          c2: '30000',
        })
      ).toEqual({ c2: { price: 30000 } });
    });
  });

  it('formats source URL label cleanly', () => {
    expect(
      formatSourceUrlLabel('https://www.akwastyle.com/collections/new-arrivals')
    ).toBe('akwastyle.com/collections/new-arrivals');
  });
  it('supports selecting all 40 products imported from a URL', () => {
    expect(MAX_URL_IMPORT_PRODUCTS).toBe(40);
    const candidates = Array.from({ length: 40 }, (_, i) =>
      makeCandidate({ candidateId: 'cand-' + i })
    );
    expect(buildInitialSelection(candidates)).toEqual(
      candidates.map((c) => c.candidateId)
    );
    for (const locale of [en, fr]) {
      expect(locale.business.urlImport.pasteStep.limitNote).toContain('{{max}}');
      expect(locale.business.urlImport.selectStep.truncatedNotice).toContain(
        '{{max}}'
      );
    }
  });
});
