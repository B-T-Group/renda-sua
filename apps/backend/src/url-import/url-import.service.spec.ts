const mockSafeUrlFetch = jest.fn();
jest.mock('./safe-url-fetch.util', () => {
  const actual = jest.requireActual('./safe-url-fetch.util');
  return {
    ...actual,
    safeUrlFetch: (...args: unknown[]) => mockSafeUrlFetch(...args),
  };
});

import sharp from 'sharp';
import { UrlImportService } from './url-import.service';
import * as safeFetchModule from './safe-url-fetch.util';
import type { UrlImportSession } from './url-import.types';
import { URL_IMPORT_ERROR_CODES } from './url-import.constants';

describe('UrlImportService batch create & piping', () => {
  function buildHarness() {
    const savedSessions: UrlImportSession[] = [];
    const sessionStore = {
      saveSession: jest.fn(async (s: UrlImportSession) => {
        savedSessions.push(JSON.parse(JSON.stringify(s)));
      }),
      getSession: jest.fn(),
      checkAndRecordScanRateLimit: jest.fn().mockResolvedValue({ allowed: true, remaining: 14 }),
    };
    const hasuraSystemService = {
      resolveBusinessCurrency: jest.fn().mockResolvedValue('XAF'),
      executeQuery: jest.fn().mockResolvedValue({ items: [], item_url_imports: [] }),
      executeMutation: jest.fn().mockResolvedValue({ insert_item_url_imports_one: { id: 'prov-1' } }),
    };
    const businessImagesService = {
      bulkCreateBusinessImages: jest.fn().mockResolvedValue([{ id: 'img-1' }]),
    };
    const businessItemsService = {
      createItemFromImage: jest.fn().mockResolvedValue({ id: 'item-1', name: 'Running Shoes', sku: 'RUN-1' }),
    };
    const s3Send = jest.fn().mockResolvedValue({});
    const awsService = {
      getDefaultBucketName: jest.fn().mockReturnValue('rendasua-uploads'),
      getS3Client: jest.fn().mockReturnValue({ send: s3Send }),
    };
    const configService = {
      get: jest.fn().mockReturnValue({ region: 'ca-central-1' }),
    };
    const service = new UrlImportService(
      sessionStore as any,
      { complete: jest.fn() } as any,
      hasuraSystemService as any,
      { listCategoryTree: jest.fn().mockResolvedValue([]) } as any,
      businessImagesService as any,
      businessItemsService as any,
      awsService as any,
      configService as any
    );
    return {
      service,
      sessionStore,
      hasuraSystemService,
      businessImagesService,
      businessItemsService,
      s3Send,
    };
  }

  it('rehosts image to S3, flags is_url_imported=true, pipes to createItemFromImage, records provenance, and isolates failures', async () => {
    const h = buildHarness();
    const validPng = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 100, b: 50 } },
    })
      .png()
      .toBuffer();

    mockSafeUrlFetch.mockImplementation(async (url: string) => {
      if (url.includes('broken')) {
        throw new safeFetchModule.SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.FETCH_FAILED,
          '404 image'
        );
      }
      return {
        finalUrl: url,
        statusCode: 200,
        contentType: 'image/png',
        headers: {},
        body: validPng,
      };
    });

    const session: UrlImportSession = {
      sessionId: 'sess-1',
      businessId: 'biz-1',
      userId: 'user-1',
      sourceUrl: 'https://shop.example.com/collections/shoes',
      finalUrl: 'https://shop.example.com/collections/shoes',
      businessCurrency: 'XAF',
      status: 'ready',
      progress: 100,
      stage: 'ready',
      errorCode: null,
      errorMessage: null,
      maxProducts: 20,
      totalFoundBeforeCap: 2,
      removedIntraPageDuplicates: 0,
      truncatedByCap: false,
      aiCleanupAvailable: false,
      candidates: [
        {
          candidateId: 'cand-ok',
          name: 'Running Shoes',
          description: 'Lightweight road runners.',
          brand: 'Stride',
          categoryName: 'Other',
          subCategoryName: 'Other',
          categoryHint: 'Shoes',
          sku: 'STR-1',
          productUrl: 'https://shop.example.com/products/running-shoes',
          sourceImageUrl: 'https://cdn.example.com/shoes.png',
          previewPath: '/business-items/url-import/sessions/sess-1/preview/cand-ok',
          extractedPrice: 25000,
          extractedCurrency: 'XAF',
          businessCurrency: 'XAF',
          currencyMatch: true,
          prefillPrice: 25000,
          fingerprint: 'fp-ok',
          duplicateStatus: 'none',
          existingItemId: null,
          existingItemName: null,
          duplicateReason: null,
          variantCount: 1,
          selectedByDefault: true,
        },
        {
          candidateId: 'cand-fail',
          name: 'Broken Image Shoe',
          description: '',
          brand: null,
          categoryName: 'Other',
          subCategoryName: 'Other',
          categoryHint: null,
          sku: null,
          productUrl: 'https://shop.example.com/products/broken',
          sourceImageUrl: 'https://cdn.example.com/broken.png',
          previewPath: '/business-items/url-import/sessions/sess-1/preview/cand-fail',
          extractedPrice: 40,
          extractedCurrency: 'USD',
          businessCurrency: 'XAF',
          currencyMatch: false,
          prefillPrice: null,
          fingerprint: 'fp-fail',
          duplicateStatus: 'none',
          existingItemId: null,
          existingItemName: null,
          duplicateReason: null,
          variantCount: 1,
          selectedByDefault: true,
        },
      ],
      createStatus: 'creating',
      createProgress: 0,
      createTotalSelected: 2,
      createCompletedCount: 0,
      createResults: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await h.service.runBatchCreate(session, session.candidates, {}, 'en');

    expect(session.createStatus).toBe('partial');
    expect(session.createResults).toHaveLength(2);
    expect(session.createResults.find((r) => r.candidateId === 'cand-ok')).toMatchObject({
      status: 'created',
      itemId: 'item-1',
      imageId: 'img-1',
    });
    expect(session.createResults.find((r) => r.candidateId === 'cand-fail')).toMatchObject({
      status: 'failed',
    });
    expect(h.s3Send).toHaveBeenCalledTimes(1);
    expect(h.businessImagesService.bulkCreateBusinessImages).toHaveBeenCalledWith(
      'biz-1',
      null,
      [expect.objectContaining({ is_url_imported: true })]
    );
    expect(h.businessItemsService.createItemFromImage).toHaveBeenCalledWith(
      'biz-1',
      expect.objectContaining({
        imageId: 'img-1',
        name: 'Running Shoes',
        brandName: 'Stride',
        price: 25000,
        currency: 'XAF',
      }),
      'en'
    );
    expect(h.hasuraSystemService.executeMutation).toHaveBeenCalledTimes(1);
  });
});
