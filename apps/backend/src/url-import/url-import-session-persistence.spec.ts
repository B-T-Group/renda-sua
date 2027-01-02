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
import { UrlImportService } from './url-import.service';
import {
  URL_IMPORT_ERROR_CODES,
  URL_IMPORT_SESSION_MAX_BYTES,
  URL_IMPORT_SESSION_STALE_JOB_MS,
  URL_IMPORT_SESSION_TTL_SECONDS,
} from './url-import.constants';
import type { UrlImportCandidate, UrlImportSession } from './url-import.types';

const SESSION_ID = 'd7ab34b2-ecf2-4b55-adf0-926713fb2990';
const BUSINESS_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_BUSINESS_ID = '22222222-2222-4222-8222-222222222222';
const START = new Date('2026-12-27T15:07:17Z').getTime();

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

function serviceFor(
  db: ReturnType<typeof database>,
  store: UrlImportSessionStore
) {
  const businessImagesService = {
    bulkCreateBusinessImages: jest.fn().mockResolvedValue([{ id: 'image-1' }]),
  };
  const businessItemsService = {
    createItemFromImage: jest
      .fn()
      .mockResolvedValue({ id: 'item-1', name: 'Hand Cream', sku: null }),
  };
  const service = new UrlImportService(
    store,
    { complete: jest.fn() } as any,
    db.hasura as any,
    { listCategoryTree: jest.fn().mockResolvedValue([]) } as any,
    businessImagesService as any,
    businessItemsService as any,
    {
      getDefaultBucketName: () => 'test-bucket',
      getS3Client: () => ({ send: jest.fn().mockResolvedValue({}) }),
    } as any,
    { get: jest.fn().mockReturnValue({ region: 'ca-central-1' }) } as any
  );
  return { service, businessItemsService };
}

describe('UrlImportSessionStore durable sessions', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(START);
    mockSafeUrlFetch.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads a saved session from a fresh backend instance without Redis', async () => {
    const db = database();
    const saved = session();
    await db.newStore().saveSession(saved);

    jest.setSystemTime(START + 2 * 60 * 60 * 1000);
    await expect(db.newStore().getSession(SESSION_ID)).resolves.toEqual(saved);
    expect(db.rows.get(SESSION_ID).expires_at).toBe(
      new Date(START + 24 * 60 * 60 * 1000).toISOString()
    );
  });

  it('expires exactly 24 hours after creation and does not extend expiry on writes', async () => {
    const db = database();
    const store = db.newStore();
    const saved = session();
    await store.saveSession(saved);

    jest.setSystemTime(START + URL_IMPORT_SESSION_TTL_SECONDS * 1000 - 1);
    await store.saveSession({ ...saved, updatedAt: new Date().toISOString() });
    await expect(store.getSession(SESSION_ID)).resolves.not.toBeNull();

    jest.setSystemTime(START + URL_IMPORT_SESSION_TTL_SECONDS * 1000);
    await expect(store.getSession(SESSION_ID)).resolves.toBeNull();
    await expect(store.saveSession(saved)).rejects.toThrow('expired');
    await expect(store.claimCreate(saved)).resolves.toBe(false);
  });

  it('deletes only expired sessions during cleanup', async () => {
    const db = database();
    const store = db.newStore();
    await store.saveSession(session());
    jest.setSystemTime(START + 60 * 60 * 1000);
    const otherId = '33333333-3333-4333-8333-333333333333';
    await store.saveSession(session({ sessionId: otherId }));

    jest.setSystemTime(START + URL_IMPORT_SESSION_TTL_SECONDS * 1000);
    await store.cleanupExpiredSessions();
    expect([...db.rows.keys()]).toEqual([otherId]);
  });

  it('returns not found for malformed ids without querying the database', async () => {
    const db = database();
    await expect(db.newStore().getSession('not-a-uuid')).resolves.toBeNull();
    expect(db.hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('does not fall back to volatile storage when the database fails', async () => {
    const db = database();
    const store = db.newStore();
    db.hasura.executeMutation.mockRejectedValueOnce(new Error('database down'));
    await expect(store.saveSession(session())).rejects.toThrow('database down');
    await expect(store.getSession(SESSION_ID)).resolves.toBeNull();

    db.hasura.executeQuery.mockRejectedValueOnce(new Error('database down'));
    await expect(store.getSession(SESSION_ID)).rejects.toThrow('database down');
  });

  it('serializes concurrent progress writes so completion remains last', async () => {
    const db = database();
    const store = db.newStore();
    const original = db.hasura.executeMutation.getMockImplementation()!;
    let active = 0;
    let maxActive = 0;
    const written: string[] = [];
    db.hasura.executeMutation.mockImplementation(async (query, vars) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setImmediate(resolve));
      written.push(vars.object.create_status);
      const result = await original(query, vars);
      active--;
      return result;
    });

    const first = session({ createStatus: 'creating' });
    const second = { ...first, createStatus: 'completed' as const };
    await Promise.all([store.saveSession(first), store.saveSession(second)]);
    expect(maxActive).toBe(1);
    expect(written).toEqual(['creating', 'completed']);
    expect((await store.getSession(SESSION_ID))?.createStatus).toBe(
      'completed'
    );
  });

  it('bounds stored payloads and removes characters PostgreSQL jsonb cannot store', async () => {
    const db = database();
    const store = db.newStore();
    await store.saveSession(
      session({
        candidates: [
          candidate({
            name: 'Cream\u0000\uD800',
            description: 'x'.repeat(URL_IMPORT_SESSION_MAX_BYTES + 1),
            sourceImageUrl: 'https://cdn.example.com/\u0000cream.png',
          }),
        ],
      })
    );
    const stored = (await store.getSession(SESSION_ID))!;
    expect(stored.candidates[0].name).toBe('Cream');
    expect(stored.candidates[0].description).toHaveLength(1500);
    expect(stored.candidates[0].sourceImageUrl).toBeNull();
    expect(stored.candidates[0].previewPath).toBeNull();

    await expect(
      store.saveSession(
        session({
          candidates: [
            candidate({
              sourceImageUrl:
                'https://cdn.example.com/' +
                'a'.repeat(URL_IMPORT_SESSION_MAX_BYTES),
            }),
          ],
        })
      )
    ).rejects.toThrow('storage limit');
    await store.saveSession(
      session({
        candidates: Array.from({ length: 40 }, (_, i) =>
          candidate({
            candidateId: 'cand-' + i,
            description: 'd'.repeat(1500),
          })
        ),
      })
    );
    expect((await store.getSession(SESSION_ID))?.candidates).toHaveLength(40);
    await store.saveSession(session({ candidates: [candidate({ name: 'Cream' })] }));
    await expect(
      store.saveSession(
        session({ candidates: Array.from({ length: 41 }, () => candidate()) })
      )
    ).rejects.toThrow('storage limit');
    expect((await store.getSession(SESSION_ID))?.candidates[0].name).toBe(
      'Cream'
    );
  });

  it('copies a legacy Redis session into the database without overwriting newer data', async () => {
    const db = database();
    const store = db.newStore();
    const legacy = session();
    const redis = {
      isReady: true,
      get: jest.fn().mockResolvedValue(JSON.stringify(legacy)),
    };
    (store as any).redis = redis;

    await expect(store.getSession(SESSION_ID)).resolves.toEqual(legacy);
    expect(db.rows.has(SESSION_ID)).toBe(true);

    await store.saveSession({ ...legacy, createStatus: 'completed' });
    expect((await store.getSession(SESSION_ID))?.createStatus).toBe(
      'completed'
    );

    jest.setSystemTime(START + URL_IMPORT_SESSION_TTL_SECONDS * 1000);
    await expect(store.getSession(SESSION_ID)).resolves.toBeNull();
  });

  it('leaves an in-flight legacy scan in Redis until the old instance finishes', async () => {
    const db = database();
    const store = db.newStore();
    const legacy = session({ status: 'scanning', candidates: [] });
    (store as any).redis = {
      isReady: true,
      get: jest.fn().mockResolvedValue(JSON.stringify(legacy)),
    };
    await expect(store.getSession(SESSION_ID)).resolves.toEqual(legacy);
    expect(db.rows.size).toBe(0);
  });

  it('reports background jobs interrupted by a restart as retryable', async () => {
    const db = database();
    const store = db.newStore();
    await store.saveSession(session({ status: 'scanning', candidates: [] }));
    jest.setSystemTime(START + URL_IMPORT_SESSION_STALE_JOB_MS + 1);
    expect(await store.getSession(SESSION_ID)).toMatchObject({
      status: 'failed',
      errorCode: URL_IMPORT_ERROR_CODES.FETCH_FAILED,
    });

    await store.saveSession(
      session({
        createStatus: 'creating',
        createdAt: new Date(START).toISOString(),
        updatedAt: new Date(START).toISOString(),
      })
    );
    expect(await store.getSession(SESSION_ID)).toMatchObject({
      createStatus: 'failed',
    });
    const retry = session({ createStatus: 'creating' });
    await expect(store.claimCreate(retry)).resolves.toBe(true);
  });

  it('commits selected products on another instance and rejects other businesses and expired sessions', async () => {
    jest.useRealTimers();
    const db = database();
    await db.newStore().saveSession(session());
    const png = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();
    mockSafeUrlFetch.mockResolvedValue({
      finalUrl: 'https://cdn.example.com/cream.png',
      statusCode: 200,
      contentType: 'image/png',
      headers: {},
      body: png,
    });

    const store = db.newStore();
    const { service, businessItemsService } = serviceFor(db, store);
    await expect(
      service.startCreate(OTHER_BUSINESS_ID, SESSION_ID, {
        candidateIds: ['cand-1'],
      })
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SESSION_NOT_FOUND' }),
    });

    const batch = jest.spyOn(service, 'runBatchCreate');
    const other = serviceFor(db, db.newStore());
    const otherBatch = jest.spyOn(other.service, 'runBatchCreate');
    const results = await Promise.all([
      service.startCreate(BUSINESS_ID, SESSION_ID, {
        candidateIds: ['cand-1'],
      }),
      other.service.startCreate(BUSINESS_ID, SESSION_ID, {
        candidateIds: ['cand-1'],
      }),
    ]);
    expect(results.every((r) => r.sessionId === SESSION_ID)).toBe(true);
    expect(batch.mock.calls.length + otherBatch.mock.calls.length).toBe(1);
    await Promise.all([
      ...batch.mock.results.map((r) => r.value),
      ...otherBatch.mock.results.map((r) => r.value),
    ]);

    const completed = await db.newStore().getSession(SESSION_ID);
    expect(completed).toMatchObject({
      createStatus: 'completed',
      createResults: [
        { candidateId: 'cand-1', status: 'created', itemId: 'item-1' },
      ],
    });
    expect(
      businessItemsService.createItemFromImage.mock.calls.length +
        other.businessItemsService.createItemFromImage.mock.calls.length
    ).toBe(1);
    expect(mockSafeUrlFetch).toHaveBeenCalledWith(
      'https://cdn.example.com/cream.png',
      expect.objectContaining({ maxBytes: expect.any(Number) })
    );

    const row = db.rows.get(SESSION_ID);
    row.expires_at = new Date(Date.now() - 1).toISOString();
    await expect(
      service.startCreate(BUSINESS_ID, SESSION_ID, { candidateIds: ['cand-1'] })
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'SESSION_NOT_FOUND' }),
    });
  });
});
