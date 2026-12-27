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

  it('skips create when the catalog already has the same product name', async () => {
    const h = buildHarness();
    h.hasuraSystemService.executeQuery.mockResolvedValue({
      items: [{ id: 'item-existing', name: 'Running Shoes', sku: null }],
      item_url_imports: [],
    });
    const session: UrlImportSession = {
      sessionId: 'sess-dup',
      businessId: 'biz-1',
      userId: 'user-1',
      sourceUrl: 'https://shop.example.com/products/running-shoes',
      finalUrl: 'https://shop.example.com/products/running-shoes',
      businessCurrency: 'XAF',
      status: 'ready',
      progress: 100,
      stage: 'ready',
      errorCode: null,
      errorMessage: null,
      maxProducts: 20,
      totalFoundBeforeCap: 1,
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
          previewPath: '/preview',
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
      ],
      createStatus: 'creating',
      createProgress: 0,
      createTotalSelected: 1,
      createCompletedCount: 0,
      createResults: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await h.service.runBatchCreate(session, session.candidates, {}, 'en');

    expect(session.createResults[0]).toMatchObject({
      status: 'skipped_duplicate',
      itemId: 'item-existing',
    });
    expect(h.businessItemsService.createItemFromImage).not.toHaveBeenCalled();
    expect(h.s3Send).not.toHaveBeenCalled();
  });
});

describe('UrlImportService session ownership and scan guards', () => {
  function scanningSession(
    overrides: Partial<UrlImportSession> = {}
  ): UrlImportSession {
    const now = new Date().toISOString();
    return {
      sessionId: 'sess-scan',
      businessId: 'biz-a',
      userId: 'user-1',
      sourceUrl: 'https://shop.example.com/collections/bags',
      finalUrl: null,
      businessCurrency: 'XAF',
      status: 'scanning',
      progress: 10,
      stage: 'fetching_page',
      errorCode: null,
      errorMessage: null,
      maxProducts: 20,
      totalFoundBeforeCap: 0,
      removedIntraPageDuplicates: 0,
      truncatedByCap: false,
      aiCleanupAvailable: false,
      candidates: [],
      createStatus: 'idle',
      createProgress: 0,
      createTotalSelected: 0,
      createCompletedCount: 0,
      createResults: [],
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  function buildScanHarness() {
    const sessions = new Map<string, UrlImportSession>();
    const sessionStore = {
      saveSession: jest.fn(async (s: UrlImportSession) => {
        sessions.set(s.sessionId, JSON.parse(JSON.stringify(s)));
      }),
      getSession: jest.fn(async (id: string) => sessions.get(id) ?? null),
      claimCreate: jest.fn(async (s: UrlImportSession) => {
        sessions.set(s.sessionId, JSON.parse(JSON.stringify(s)));
        return true;
      }),
      refundScanRateLimit: jest.fn().mockResolvedValue(undefined),
    };
    const bedrock = { complete: jest.fn() };
    const hasuraSystemService = {
      resolveBusinessCurrency: jest.fn().mockResolvedValue('XAF'),
      executeQuery: jest.fn().mockResolvedValue({ items: [], item_url_imports: [] }),
      executeMutation: jest.fn(),
    };
    const service = new UrlImportService(
      sessionStore as any,
      bedrock as any,
      hasuraSystemService as any,
      { listCategoryTree: jest.fn().mockResolvedValue([]) } as any,
      {} as any,
      {} as any,
      {} as any,
      { get: jest.fn() } as any
    );
    return { service, sessionStore, sessions, bedrock };
  }

  beforeEach(() => {
    mockSafeUrlFetch.mockReset();
  });

  it('hides another business scan session behind SESSION_NOT_FOUND', async () => {
    const h = buildScanHarness();
    const session = scanningSession({ status: 'ready' });
    await h.sessionStore.saveSession(session);

    await expect(h.service.getSession('biz-b', session.sessionId)).rejects.toMatchObject({
      status: 404,
      response: expect.objectContaining({
        code: URL_IMPORT_ERROR_CODES.SESSION_NOT_FOUND,
      }),
    });
    await expect(
      h.service.getPreviewThumbnail('biz-b', session.sessionId, 'cand-1')
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects create when the scan is not ready', async () => {
    const h = buildScanHarness();
    const session = scanningSession({ status: 'scanning' });
    await h.sessionStore.saveSession(session);

    await expect(
      h.service.startCreate('biz-a', session.sessionId, {
        candidateIds: ['cand-1'],
      })
    ).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({
        code: URL_IMPORT_ERROR_CODES.SESSION_NOT_READY,
      }),
    });
  });

  it('drops AI image URLs that were not present on the fetched page', async () => {
    const h = buildScanHarness();
    const html = `<html><body>
      <img src="https://cdn.example.com/real.png" />
      <script type="application/ld+json">
      {"@type":"Product","name":"Leather Tote","offers":{"price":"35000","priceCurrency":"XAF"}}
      </script>
    </body></html>`;
    mockSafeUrlFetch.mockResolvedValue({
      finalUrl: 'https://shop.example.com/collections/bags',
      statusCode: 200,
      contentType: 'text/html',
      headers: {},
      body: Buffer.from(html),
    });
    h.bedrock.complete.mockResolvedValue({
      text: JSON.stringify({
        products: [
          {
            name: 'Leather Tote',
            description: 'Full-grain tote.',
            category_hint: 'Bags',
            image_url: 'https://evil.example/internal.png',
            price: 35000,
            currency: 'XAF',
          },
        ],
      }),
    });

    const session = scanningSession();
    await h.sessionStore.saveSession(session);
    await h.service.runScan(session);

    const ready = await h.sessionStore.getSession(session.sessionId);
    expect(ready?.status).toBe('ready');
    expect(ready?.candidates[0]?.sourceImageUrl).toBeNull();
    expect(ready?.candidates[0]?.previewPath).toBeNull();
  });
});
