import {
  classifyCatalogDuplicate,
  computeProductFingerprint,
  deduplicateIntraPageProducts,
  mapCategoryHint,
  resolveCurrencyAndPrice,
} from './dedupe-and-normalize.util';
import { MAX_URL_IMPORT_PRODUCTS } from './url-import.constants';
import type { ExtractedRawProduct } from './url-import.types';

describe('dedupe-and-normalize.util', () => {
  it('deduplicates repeated products and variants BEFORE applying the 20-product cap', () => {
    const raw: ExtractedRawProduct[] = [];
    // 25 unique products, plus 3 intra-page duplicates/variants
    for (let i = 1; i <= 25; i++) {
      raw.push({
        name: 'Product Item ' + i,
        productUrl: 'https://shop.example.com/products/item-' + i,
        price: 1000 * i,
        currency: 'XAF',
        source: 'json_ld',
      });
    }
    raw.push({
      name: 'Product Item 1',
      productUrl: 'https://shop.example.com/products/item-1?utm_source=ig&variant=123',
      source: 'json_ld',
    });
    raw.push({
      name: 'Product Item 2 - Size M',
      source: 'json_ld',
    });
    raw.push({
      name: 'Product Item 2 - Size L',
      source: 'json_ld',
    });

    const res = deduplicateIntraPageProducts(raw, 'https://shop.example.com/collections/all');
    expect(res.products).toHaveLength(MAX_URL_IMPORT_PRODUCTS);
    expect(res.totalFoundBeforeCap).toBe(25);
    expect(res.removedIntraPageDuplicates).toBe(3);
    expect(res.truncatedByCap).toBe(true);
    expect(res.products[1].variantCount).toBe(3);
  });

  it('classifies exact duplicates (provenance, SKU, normalized name) and similar names', () => {
    const fp = computeProductFingerprint({
      productUrl: 'https://shop.example.com/p/iphone-15',
      name: 'Apple iPhone 15 Pro',
      sourceUrl: 'https://shop.example.com/p/iphone-15',
    });
    const catalog = [
      { id: 'item-1', name: 'Samsung Galaxy S24 Ultra', normalized_name: 'samsung galaxy s24 ultra', sku: 'SAM-S24' },
      { id: 'item-2', name: 'Nike Air Max 90', normalized_name: 'nike air max 90', sku: 'NIKE-90' },
    ];
    const provenance = [
      { fingerprint: fp, item_id: 'item-prov', extracted_name: 'Apple iPhone 15 Pro' },
    ];

    expect(
      classifyCatalogDuplicate({
        fingerprint: fp,
        name: 'Apple iPhone 15 Pro',
        provenanceRows: provenance,
        catalogItems: catalog,
      })
    ).toMatchObject({ duplicateStatus: 'exact', existingItemId: 'item-prov', duplicateReason: 'provenance' });

    expect(
      classifyCatalogDuplicate({
        fingerprint: 'other-fp',
        name: 'Galaxy S24',
        sku: 'sam-s24',
        provenanceRows: [],
        catalogItems: catalog,
      })
    ).toMatchObject({ duplicateStatus: 'exact', existingItemId: 'item-1', duplicateReason: 'sku' });

    expect(
      classifyCatalogDuplicate({
        fingerprint: 'other-fp-2',
        name: '  NIKE AIR MAX 90 ',
        provenanceRows: [],
        catalogItems: catalog,
      })
    ).toMatchObject({ duplicateStatus: 'exact', existingItemId: 'item-2', duplicateReason: 'exact_name' });

    expect(
      classifyCatalogDuplicate({
        fingerprint: 'other-fp-3',
        name: 'Samsung Galaxy S24 Ultra 256GB',
        provenanceRows: [],
        catalogItems: catalog,
      })
    ).toMatchObject({ duplicateStatus: 'similar', existingItemId: 'item-1', duplicateReason: 'similar_name' });
  });

  it('prefills price ONLY when extracted currency matches business currency', () => {
    expect(
      resolveCurrencyAndPrice({ extractedPrice: 15000, extractedCurrency: 'FCFA', businessCurrency: 'XAF' })
    ).toEqual({
      extractedPrice: 15000,
      extractedCurrency: 'XAF',
      businessCurrency: 'XAF',
      currencyMatch: true,
      prefillPrice: 15000,
    });

    expect(
      resolveCurrencyAndPrice({ extractedPrice: 49.99, extractedCurrency: 'USD', businessCurrency: 'XAF' })
    ).toEqual({
      extractedPrice: 49.99,
      extractedCurrency: 'USD',
      businessCurrency: 'XAF',
      currencyMatch: false,
      prefillPrice: null,
    });

    expect(
      resolveCurrencyAndPrice({ extractedPrice: 20, extractedCurrency: '$', businessCurrency: 'CAD' })
    ).toMatchObject({ currencyMatch: false, prefillPrice: null });
  });

  it('maps category hints only to existing categories and falls back to Other', () => {
    const tree = [
      {
        id: 1,
        name: 'Electronics',
        item_sub_categories: [
          { id: 11, name: 'Headphones', item_category_id: 1 },
          { id: 12, name: 'Smartphones', item_category_id: 1 },
        ],
      },
    ];
    expect(mapCategoryHint('Wireless Headphones', tree)).toEqual({
      categoryName: 'Electronics',
      subCategoryName: 'Headphones',
    });
    expect(mapCategoryHint('Unicorn Spaceships', tree)).toEqual({
      categoryName: 'Other',
      subCategoryName: 'Other',
    });
  });
});
