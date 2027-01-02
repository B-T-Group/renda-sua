const mockSafeUrlFetch = jest.fn();
jest.mock('./safe-url-fetch.util', () => {
  const actual = jest.requireActual('./safe-url-fetch.util');
  return {
    ...actual,
    safeUrlFetch: (...args: unknown[]) => mockSafeUrlFetch(...args),
  };
});

import sharp from 'sharp';
import { UrlImportSessionStore } from './url-import-session.store';
import { AiService } from '../ai/ai.service';
import { UrlImportService } from './url-import.service';
import {
  URL_IMPORT_MAX_IMAGE_BYTES,
} from './url-import.constants';
import type { UrlImportCandidate, UrlImportSession } from './url-import.types';
import { needsGeneratedDescription } from './url-import-enrichment.util';

const SESSION_ID = 'd7ab34b2-ecf2-4b55-adf0-926713fb2990';
const BUSINESS_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_BUSINESS_ID = '22222222-2222-4222-8222-222222222222';

function candidate(
  overrides: Partial<UrlImportCandidate> = {}
): UrlImportCandidate {
  return {
    candidateId: 'cand-1',
    name: 'Hand Cream',
    description: 'Moisturising cream',
    brand: null,
    categoryName: 'Other',
    subCategoryName: 'Other',
    categoryHint: null,
    sku: null,
    productUrl: 'https://shop.example.com/products/cream',
    sourceImageUrl: 'https://cdn.example.com/cream.png',
    previewPath: '/preview',
    extractedPrice: 20,
    extractedCurrency: 'CAD',
    businessCurrency: 'CAD',
    currencyMatch: true,
    prefillPrice: 20,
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

function session(overrides: Partial<UrlImportSession> = {}): UrlImportSession {
  const now = new Date().toISOString();
  return {
    sessionId: SESSION_ID,
    businessId: BUSINESS_ID,
    userId: 'user-1',
    sourceUrl: 'https://shop.example.com/collections/all',
    finalUrl: 'https://shop.example.com/collections/all',
    businessCurrency: 'CAD',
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
    candidates: [candidate()],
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

function database() {
  const rows = new Map<string, any>();
  const clone = <T>(value: T): T =>
    value === undefined ? value : JSON.parse(JSON.stringify(value));
  const executeQuery = jest.fn(async (query: string, vars: any) => {
    if (query.includes('GetUrlImportSession')) {
      return { url_import_sessions_by_pk: clone(rows.get(vars.id) ?? null) };
    }
    if (query.includes('ListExpiredUrlImportSessions')) {
      const expired = [...rows.values()]
        .filter((r) => Date.parse(r.expires_at) <= Date.parse(vars.now))
        .sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at))
        .slice(0, vars.limit)
        .map((r) => ({ id: r.id }));
      return { url_import_sessions: expired };
    }
    if (query.includes('GetBusinessCatalogForUrlImport')) {
      return { items: [], item_url_imports: [] };
    }
    throw new Error('Unexpected query: ' + query);
  });
  const executeMutation = jest.fn(async (query: string, vars: any) => {
    if (query.includes('SaveUrlImportSession')) {
      const existing = rows.get(vars.object.id);
      rows.set(
        vars.object.id,
        clone(
          existing
            ? {
                ...existing,
                payload: vars.object.payload,
                create_status: vars.object.create_status,
                updated_at: vars.object.updated_at,
              }
            : vars.object
        )
      );
      return { insert_url_import_sessions_one: { id: vars.object.id } };
    }
    if (query.includes('InsertLegacyUrlImportSession')) {
      if (!rows.has(vars.object.id))
        rows.set(vars.object.id, clone(vars.object));
      return { insert_url_import_sessions_one: null };
    }
    if (query.includes('ClaimUrlImportSessionCreate')) {
      const row = rows.get(vars.id);
      const available =
        row &&
        row.business_id === vars.businessId &&
        Date.parse(row.expires_at) > Date.parse(vars.now) &&
        (row.create_status !== 'creating' ||
          Date.parse(row.updated_at) < Date.parse(vars.staleBefore));
      if (!available)
        return { update_url_import_sessions: { affected_rows: 0 } };
      row.payload = clone(vars.payload);
      row.create_status = 'creating';
      row.updated_at = vars.updatedAt;
      return { update_url_import_sessions: { affected_rows: 1 } };
    }
    if (query.includes('EnrichUrlImportSessionBeforeCreate')) {
      const row = rows.get(vars.id);
      const available =
        row &&
        row.business_id === vars.businessId &&
        Date.parse(row.expires_at) > Date.parse(vars.now) &&
        row.create_status === 'idle' &&
        Date.parse(row.updated_at) === Date.parse(vars.previousUpdatedAt);
      if (!available)
        return { update_url_import_sessions: { affected_rows: 0 } };
      row.payload = clone(vars.payload);
      row.updated_at = vars.updatedAt;
      return { update_url_import_sessions: { affected_rows: 1 } };
    }
    if (query.includes('DeleteExpiredUrlImportSessions')) {
      let count = 0;
      for (const id of vars.ids) {
        const row = rows.get(id);
        if (row && Date.parse(row.expires_at) <= Date.parse(vars.now)) {
          rows.delete(id);
          count++;
        }
      }
      return { delete_url_import_sessions: { affected_rows: count } };
    }
    if (query.includes('InsertItemUrlImport')) {
      return { insert_item_url_imports_one: { id: 'prov-1' } };
    }
    throw new Error('Unexpected mutation: ' + query);
  });
  const hasura = {
    executeQuery,
    executeMutation,
    resolveBusinessCurrency: jest.fn().mockResolvedValue('CAD'),
  };
  const newStore = () =>
    new UrlImportSessionStore({ get: jest.fn() } as any, hasura as any);
  return { rows, hasura, newStore };
}

const tree = [
  {
    id: 1,
    name: 'Beauty',
    item_sub_categories: [
      { id: 11, name: 'Skin Care', item_category_id: 1 },
      { id: 12, name: 'Perfume', item_category_id: 1 },
    ],
  },
  {
    id: 2,
    name: 'Home',
    item_sub_categories: [{ id: 21, name: 'Decor', item_category_id: 2 }],
  },
];

const aiOutput = {
  name: 'Different name',
  categoryName: 'Beauty',
  subCategoryName: 'Skin Care',
  brandName: 'Visible Brand',
  description: 'Une crème douce pour hydrater les mains au quotidien.',
  price: 999,
  currency: 'USD',
  weight: 75,
  weightUnit: 'g',
  dimensions: '75ml',
  color: 'Blanc',
  model: 'HC-1',
  isSizeRequired: true,
  isUsed: false,
  isFoodItem: false,
  isFragile: false,
  isPerishable: false,
  requiresSpecialHandling: false,
  barcodeValues: ['1234567890123'],
};

async function setup(candidates: UrlImportCandidate[] = [candidate()]) {
  const db = database();
  const store = db.newStore();
  await store.saveSession(session({ candidates }));
  const chatCompletions = jest.fn().mockResolvedValue({
    choices: [{ message: { content: JSON.stringify(aiOutput) } }],
  });
  const bedrock = {
    complete: jest.fn(),
    chatCompletions,
    getDefaultChatModel: () => 'amazon.nova-lite-v1:0',
  };
  const ai = new AiService({ get: jest.fn() } as any, bedrock as any);
  const images = {
    bulkCreateBusinessImages: jest.fn().mockResolvedValue([{ id: 'image-1' }]),
    storeBarcodeValuesOnImage: jest.fn().mockResolvedValue(undefined),
  };
  const items = {
    createItemFromImage: jest
      .fn()
      .mockResolvedValue({ id: 'item-1', name: 'Hand Cream', sku: null }),
  };
  const categories = { listCategoryTree: jest.fn().mockResolvedValue(tree) };
  const service = new UrlImportService(
    store,
    bedrock as any,
    db.hasura as any,
    categories as any,
    images as any,
    items as any,
    {
      getDefaultBucketName: () => 'test-bucket',
      getS3Client: () => ({ send: jest.fn().mockResolvedValue({}) }),
    } as any,
    { get: jest.fn().mockReturnValue({ region: 'ca-central-1' }) } as any,
    ai
  );
  return { db, store, service, chatCompletions, images, items, categories };
}

async function waitForCreation(store: UrlImportSessionStore) {
  for (let i = 0; i < 100; i++) {
    const current = await store.getSession(SESSION_ID);
    if (current?.createStatus !== 'creating') return current!;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Creation did not finish');
}

describe('URL import free AI enrichment', () => {
  let png: Buffer;

  beforeAll(async () => {
    png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
  });

  beforeEach(() => {
    mockSafeUrlFetch.mockReset();
    mockSafeUrlFetch.mockImplementation(async () => ({
      body: png,
      contentType: 'image/png',
      finalUrl: 'https://cdn.example.com/cream.png',
    }));
  });

  it('enriches only selected products, persists them, and creates drafts with all attributes', async () => {
    const unselected = candidate({
      candidateId: 'cand-2',
      name: 'Other product',
      sourceImageUrl: 'https://cdn.example.com/other.png',
      fingerprint: 'fp-2',
    });
    const t = await setup([candidate(), unselected]);
    const result = await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
      language: 'fr',
    });

    expect(t.chatCompletions).toHaveBeenCalledTimes(1);
    const request = t.chatCompletions.mock.calls[0][0];
    expect(request.model).toBe('amazon.nova-lite-v1:0');
    const parts = request.messages[1].content;
    expect(parts[0].text).toContain('Beauty: Skin Care, Perfume');
    expect(parts[0].text).toContain('French');
    expect(parts[0].text).toContain('Hand Cream');
    expect(parts[1].image_url.url).toMatch(/^data:image\/jpeg;base64,/);
    expect(mockSafeUrlFetch).toHaveBeenCalledTimes(1);
    expect(mockSafeUrlFetch).toHaveBeenCalledWith(
      'https://cdn.example.com/cream.png',
      expect.objectContaining({ maxBytes: URL_IMPORT_MAX_IMAGE_BYTES })
    );

    const stored = (await t.db.newStore().getSession(SESSION_ID))!;
    expect(stored.candidates[0]).toEqual(result.candidates[0]);
    expect(stored.candidates[1]).toEqual(unselected);
    expect(stored.candidates[0]).toMatchObject({
      name: 'Hand Cream',
      categoryName: 'Beauty',
      subCategoryName: 'Skin Care',
      brand: 'Visible Brand',
      description: aiOutput.description,
      weight: 75,
      weightUnit: 'g',
      dimensions: '75ml',
      color: 'Blanc',
      model: 'HC-1',
      prefillPrice: 20,
      businessCurrency: 'CAD',
    });

    await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
      language: 'fr',
    });
    expect(t.chatCompletions).toHaveBeenCalledTimes(1);

    await t.service.startCreate(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
    });
    const created = await waitForCreation(t.store);
    expect(t.items.createItemFromImage).toHaveBeenCalledWith(
      BUSINESS_ID,
      expect.objectContaining({
        categoryName: 'Beauty',
        subCategoryName: 'Skin Care',
        brandName: 'Visible Brand',
        description: aiOutput.description,
        price: 20,
        weight: 75,
        weight_unit: 'g',
        dimensions: '75ml',
        color: 'Blanc',
        model: 'HC-1',
        is_used: false,
      }),
      'en'
    );
    expect(t.images.storeBarcodeValuesOnImage).toHaveBeenCalledWith(
      BUSINESS_ID,
      'image-1',
      ['1234567890123']
    );
    expect(created.createResults[0].details).toMatchObject({
      weight: 75,
      dimensions: '75ml',
      color: 'Blanc',
    });
  });

  it('preserves strong scraped values and explicit merchant edits', async () => {
    const description =
      'A rich hand cream made with shea butter for dry skin during winter.';
    const t = await setup([
      candidate({
        description,
        brand: 'Scraped Brand',
        weight: 100,
        weightUnit: 'g',
        color: 'Blue',
      }),
    ]);
    const result = await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
      language: 'en',
      edits: {
        'cand-1': {
          categoryName: 'Home',
          subCategoryName: 'Decor',
          dimensions: null,
        },
      },
    });
    expect(result.candidates[0]).toMatchObject({
      description,
      brand: 'Scraped Brand',
      weight: 100,
      weightUnit: 'g',
      color: 'Blue',
      categoryName: 'Home',
      subCategoryName: 'Decor',
      dimensions: null,
    });

    await t.service.startCreate(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
      overrides: {
        'cand-1': {
          description: 'Merchant description',
          weight: 2,
          weightUnit: 'kg',
        },
      },
    });
    await waitForCreation(t.store);
    expect(t.items.createItemFromImage.mock.calls[0][1]).toMatchObject({
      description: 'Merchant description',
      weight: 2,
      weight_unit: 'kg',
    });
  });

  it('falls back to the category hint and drops invalid weights', async () => {
    const t = await setup([candidate({ categoryHint: 'Perfume' })]);
    t.chatCompletions.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              ...aiOutput,
              categoryName: 'Invented',
              subCategoryName: 'Invented',
              weight: -3,
              weightUnit: 'ml',
            }),
          },
        },
      ],
    });
    const result = await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
      language: 'en',
    });
    expect(result.candidates[0]).toMatchObject({
      categoryName: 'Beauty',
      subCategoryName: 'Perfume',
    });
    expect(result.candidates[0].weight).toBeUndefined();
  });

  it('keeps existing values per item when AI or image loading fails', async () => {
    const first = candidate();
    const second = candidate({
      candidateId: 'cand-2',
      name: 'Blocked image',
      sourceImageUrl: 'http://127.0.0.1/private.png',
    });
    const third = candidate({
      candidateId: 'cand-3',
      name: 'Text only',
      sourceImageUrl: null,
    });
    const t = await setup([first, second, third]);
    mockSafeUrlFetch.mockImplementation(async (url: string) => {
      if (url.includes('127.0.0.1')) throw new Error('Blocked URL');
      return { body: png, contentType: 'image/png', finalUrl: url };
    });
    t.chatCompletions.mockImplementation(async (request: any) => {
      const text = request.messages[1].content[0].text as string;
      if (text.includes('"name":"Hand Cream"'))
        throw new Error('AI unavailable');
      return { choices: [{ message: { content: JSON.stringify(aiOutput) } }] };
    });

    const result = await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1', 'cand-2', 'cand-3'],
      language: 'en',
    });
    expect(result.candidates[0]).toMatchObject({
      categoryName: first.categoryName,
      description: first.description,
      enrichment: { status: 'fallback' },
    });
    expect(result.candidates[1]).toMatchObject({
      categoryName: second.categoryName,
      description: second.description,
      enrichment: { status: 'fallback' },
    });
    expect(result.candidates[2].enrichment?.status).toBe('enriched');
    expect(t.chatCompletions).toHaveBeenCalledTimes(2);
  });

  it('limits concurrency to four products', async () => {
    const candidates = Array.from({ length: 10 }, (_, i) =>
      candidate({ candidateId: 'cand-' + i, name: 'Product ' + i })
    );
    const t = await setup(candidates);
    let active = 0;
    let max = 0;
    t.chatCompletions.mockImplementation(async () => {
      active++;
      max = Math.max(max, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active--;
      return { choices: [{ message: { content: JSON.stringify(aiOutput) } }] };
    });
    const result = await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: candidates.map((c) => c.candidateId),
      language: 'en',
    });
    expect(max).toBe(4);
    expect(
      result.candidates.every((c: UrlImportCandidate) => c.enrichment?.status === 'enriched')
    ).toBe(true);
  });

  it('rejects other businesses, unknown candidates, and invalid payloads', async () => {
    const t = await setup();
    await expect(
      t.service.enrichSelected(OTHER_BUSINESS_ID, SESSION_ID, {
        candidateIds: ['cand-1'],
        language: 'en',
      })
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
        candidateIds: ['cand-1', 'missing'],
        language: 'en',
      })
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
        candidateIds: Array.from({ length: 41 }, (_, i) => String(i)),
        language: 'en',
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(t.chatCompletions).not.toHaveBeenCalled();
    expect(mockSafeUrlFetch).not.toHaveBeenCalled();
  });

  it('does not overwrite draft creation when enrichment finishes late', async () => {
    const t = await setup();
    let release!: () => void;
    let started!: () => void;
    const began = new Promise<void>((resolve) => (started = resolve));
    t.chatCompletions.mockImplementation(async () => {
      started();
      await new Promise<void>((resolve) => (release = resolve));
      return { choices: [{ message: { content: JSON.stringify(aiOutput) } }] };
    });
    const enriching = t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
      language: 'en',
    });
    await began;
    await t.service.startCreate(BUSINESS_ID, SESSION_ID, {
      candidateIds: ['cand-1'],
    });
    release();
    await enriching;
    const stored = await waitForCreation(t.store);
    expect(stored.createStatus).toBe('completed');
    expect(stored.candidates[0].description).toBe('Moisturising cream');
    expect(t.items.createItemFromImage.mock.calls[0][1].description).toBe(
      'Moisturising cream'
    );
  });

  it('enriches 40 selected products with eight concurrent workers and allows a retry', async () => {
    const candidates = Array.from({ length: 40 }, (_, i) =>
      candidate({
        candidateId: 'cand-' + i,
        name: 'Product ' + i,
        sourceImageUrl: null,
      })
    );
    const t = await setup(candidates);
    let active = 0;
    let max = 0;
    t.chatCompletions.mockImplementation(async () => {
      active++;
      max = Math.max(max, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return { choices: [{ message: { content: JSON.stringify(aiOutput) } }] };
    });
    const ids = candidates.map((c) => c.candidateId);
    const result = await t.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
      candidateIds: ids,
      language: 'en',
    });
    expect(max).toBe(8);
    expect(t.chatCompletions).toHaveBeenCalledTimes(40);
    expect(result.session.enrichmentAttempts).toBe(40);
    expect(
      result.candidates.every(
        (c: UrlImportCandidate) => c.enrichment?.status === 'enriched'
      )
    ).toBe(true);

    const t2 = await setup(candidates);
    t2.chatCompletions.mockRejectedValue(new Error('unavailable'));
    for (let attempt = 0; attempt < 3; attempt++) {
      await t2.service.enrichSelected(BUSINESS_ID, SESSION_ID, {
        candidateIds: ids,
        language: 'en',
      });
    }
    expect(t2.chatCompletions).toHaveBeenCalledTimes(80);
    expect(
      (await t2.store.getSession(SESSION_ID))?.enrichmentAttempts
    ).toBe(80);
  });

  it('detects descriptions that only repeat the title', () => {
    const title = 'Extra long product title for a moisturising hand cream';
    expect(needsGeneratedDescription(title + '!', title)).toBe(true);
    expect(needsGeneratedDescription('', title)).toBe(true);
    expect(
      needsGeneratedDescription(
        'A rich hand cream made with shea butter for dry skin during winter.',
        title
      )
    ).toBe(false);
  });
});
