import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  MAX_URL_IMPORT_PRODUCTS,
  type UrlImportCandidate,
  type UrlImportErrorCode,
} from '../types/business/urlImport';
import {
  areAllItemImagesUrlImported,
  extractHostname,
  getDefaultSelectedCandidateIds,
  isCandidateSelectable,
  isImageUrlImported,
  isValidHttpUrl,
  localizeUrlImportError,
  normalizeUrlInput,
  toggleCandidateSelection,
  toggleSelectAllCandidates,
} from './urlImport';

const readJson = (p: string) =>
  JSON.parse(readFileSync(join(__dirname, '..', p), 'utf8')) as Record<string, unknown>;

function makeCandidate(overrides: Partial<UrlImportCandidate> = {}): UrlImportCandidate {
  return {
    candidateId: 'cand-1',
    name: 'Leather tote bag',
    description: 'Everyday leather tote',
    brand: 'Maison Akwa',
    categoryName: 'Bags',
    subCategoryName: 'Totes',
    categoryHint: null,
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
  it('normalizes and validates HTTP(S) URLs', () => {
    expect(normalizeUrlInput('  akwastyle.com/new-arrivals ')).toBe(
      'https://akwastyle.com/new-arrivals'
    );
    expect(normalizeUrlInput('http://shop.example.com/item')).toBe(
      'http://shop.example.com/item'
    );
    expect(isValidHttpUrl('akwastyle.com/new-arrivals')).toBe(true);
    expect(isValidHttpUrl('https://shop.example.com/products/bag')).toBe(true);
    expect(isValidHttpUrl('ftp://example.com/file')).toBe(false);
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpUrl('not-a-url')).toBe(false);
    expect(isValidHttpUrl('')).toBe(false);
  });

  it('extracts clean hostnames without www.', () => {
    expect(extractHostname('https://www.akwastyle.com/collections/all')).toBe(
      'akwastyle.com'
    );
    expect(extractHostname('shop.example.org/item')).toBe('shop.example.org');
    expect(extractHostname(null)).toBe('');
  });

  it('keeps exact duplicates unchecked and unselectable while allowing similar items', () => {
    const candidates = [
      makeCandidate({ candidateId: 'c1', duplicateStatus: 'none', selectedByDefault: true }),
      makeCandidate({
        candidateId: 'c2',
        duplicateStatus: 'exact',
        selectedByDefault: true,
        existingItemId: 'item-9',
        existingItemName: 'Natural shea butter',
      }),
      makeCandidate({
        candidateId: 'c3',
        duplicateStatus: 'similar',
        selectedByDefault: false,
        existingItemId: 'item-10',
        existingItemName: 'Ankara dress',
      }),
    ];

    expect(isCandidateSelectable(candidates[0])).toBe(true);
    expect(isCandidateSelectable(candidates[1])).toBe(false);
    expect(isCandidateSelectable(candidates[2])).toBe(true);

    expect(getDefaultSelectedCandidateIds(candidates)).toEqual(['c1']);

    // Attempting to select exact duplicate is a no-op
    expect(toggleCandidateSelection(candidates, ['c1'], 'c2')).toEqual(['c1']);
    // Selecting similar candidate works
    expect(toggleCandidateSelection(candidates, ['c1'], 'c3')).toEqual(['c1', 'c3']);
    // Select all only selects selectable (non-exact) candidates
    expect(toggleSelectAllCandidates(candidates, ['c1'])).toEqual(['c1', 'c3']);
    expect(toggleSelectAllCandidates(candidates, ['c1', 'c3'])).toEqual([]);
  });

  it('detects URL-imported images for AI cleanup suppression', () => {
    expect(isImageUrlImported({ is_url_imported: true })).toBe(true);
    expect(isImageUrlImported({ is_url_imported: false })).toBe(false);
    expect(isImageUrlImported(null)).toBe(false);
    expect(
      areAllItemImagesUrlImported([{ is_url_imported: true }, { is_url_imported: true }])
    ).toBe(true);
    expect(
      areAllItemImagesUrlImported([{ is_url_imported: true }, { is_url_imported: false }])
    ).toBe(false);
    expect(areAllItemImagesUrlImported([])).toBe(false);
  });

  it('localizes all 14 backend error codes and has complete EN/FR keys with FR typographic apostrophes', () => {
    const allCodes: UrlImportErrorCode[] = [
      'INVALID_URL',
      'BLOCKED_URL',
      'SITE_BLOCKED_FETCH',
      'FETCH_TIMEOUT',
      'FETCH_FAILED',
      'RESPONSE_TOO_LARGE',
      'UNSUPPORTED_CONTENT_TYPE',
      'NO_PRODUCTS_FOUND',
      'RATE_LIMITED',
      'SESSION_NOT_FOUND',
      'SESSION_NOT_READY',
      'IMAGE_DOWNLOAD_FAILED',
      'IMAGE_INVALID_FORMAT',
      'CREATE_FAILED',
    ];

    const en = readJson('i18n/locales/en.json') as {
      business: { urlImport: { errors: Record<string, string> } };
    };
    const fr = readJson('i18n/locales/fr.json') as {
      business: { urlImport: { errors: Record<string, string> } };
    };

    for (const code of allCodes) {
      const calls: string[] = [];
      const text = localizeUrlImportError(code, 'raw', (k, d) => {
        calls.push(k);
        return d;
      });
      expect(calls).toEqual([`business.urlImport.errors.${code}`]);
      expect(text.length).toBeGreaterThan(5);
      expect(en.business.urlImport.errors[code]).toBeTruthy();
      expect(fr.business.urlImport.errors[code]).toBeTruthy();
      expect(fr.business.urlImport.errors[code]).not.toContain("'");
    }
  });
  it('supports selecting all 40 products imported from a URL', () => {
    expect(MAX_URL_IMPORT_PRODUCTS).toBe(40);
    const candidates = Array.from({ length: 40 }, (_, i) =>
      makeCandidate({ candidateId: 'cand-' + i })
    );
    const ids = candidates.map((c) => c.candidateId);
    expect(getDefaultSelectedCandidateIds(candidates)).toEqual(ids);
    expect(toggleSelectAllCandidates(candidates, [])).toEqual(ids);
    for (const language of ['en', 'fr']) {
      const locale = readJson('i18n/locales/' + language + '.json') as { business: { urlImport: { paste: { capTitle: string }; select: { truncatedNotice: string } } } };
      expect(locale.business.urlImport.paste.capTitle).toContain('{{max}}');
      expect(locale.business.urlImport.select.truncatedNotice).toContain('{{max}}');
    }
  });
});
