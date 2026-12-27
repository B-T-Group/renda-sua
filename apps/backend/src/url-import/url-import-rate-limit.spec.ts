const mockSafeUrlFetch = jest.fn();
jest.mock('./safe-url-fetch.util', () => {
  const actual = jest.requireActual('./safe-url-fetch.util');
  return {
    ...actual,
    safeUrlFetch: (...args: unknown[]) => mockSafeUrlFetch(...args),
  };
});
jest.mock('@sentry/nestjs', () => ({
  getClient: jest.fn(),
  withScope: jest.fn((cb: (scope: unknown) => void) =>
    cb({ setTag: jest.fn(), setUser: jest.fn() })
  ),
  captureException: jest.fn(),
}));

import { HttpException, Logger } from '@nestjs/common';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { UrlImportController } from './url-import.controller';
import { UrlImportSessionStore } from './url-import-session.store';
import { UrlImportService } from './url-import.service';
import { SafeUrlFetchError } from './safe-url-fetch.util';
import { URL_IMPORT_ERROR_CODES } from './url-import.constants';
import type { UrlImportSession } from './url-import.types';

const PRODUCT_HTML = `<html><head><script type="application/ld+json">
{"@context":"https://schema.org","@type":"Product","name":"Leather Tote Bag",
"description":"Handcrafted full-grain leather tote.","category":"Bags",
"offers":{"@type":"Offer","price":"35000","priceCurrency":"XAF"}}
</script></head><body></body></html>`;

describe('UrlImportService rate limiting', () => {
  function harness() {
    const rows = new Map<string, any>();
    const sessionDb = {
      executeMutation: jest.fn(async (_query: string, vars: any) => {
        rows.set(vars.object.id, JSON.parse(JSON.stringify(vars.object)));
        return { insert_url_import_sessions_one: { id: vars.object.id } };
      }),
      executeQuery: jest.fn(async (_query: string, vars: any) => ({
        url_import_sessions_by_pk: rows.get(vars.id) ?? null,
      })),
    };
    const store = new UrlImportSessionStore(
      { get: jest.fn() } as any,
      sessionDb as any
    );
    const hasura = {
      resolveBusinessCurrency: jest.fn().mockResolvedValue('XAF'),
      executeQuery: jest
        .fn()
        .mockResolvedValue({ items: [], item_url_imports: [] }),
    };
    const service = new UrlImportService(
      store,
      { complete: jest.fn().mockResolvedValue({ text: '[]' }) } as any,
      hasura as any,
      { listCategoryTree: jest.fn().mockResolvedValue([]) } as any,
      {} as any,
      {} as any,
      {} as any,
      { get: jest.fn() } as any
    );
    const ai = jest
      .spyOn(service as any, 'extractOrNormalizeWithAi')
      .mockResolvedValue([]);
    const background: Promise<void>[] = [];
    const originalRun = service.runScan.bind(service);
    jest
      .spyOn(service, 'runScan')
      .mockImplementation((session: UrlImportSession) => {
        const p = originalRun(session);
        background.push(p.catch(() => undefined));
        return p;
      });
    const scan = async () => {
      const result = await service.startScan('biz-1', 'user-1', {
        url: 'https://shop.example.com/item',
      });
      await Promise.all(background);
      return store.getSession(result.sessionId);
    };
    const count = () =>
      ((store as any).memoryRateLimits.get('biz-1') ?? []).length as number;
    return { store, hasura, service, ai, scan, count };
  }

  function page(html: string) {
    mockSafeUrlFetch.mockImplementation(async (url: string) => ({
      finalUrl: url,
      statusCode: 200,
      contentType: 'text/html',
      headers: {},
      body: Buffer.from(html),
    }));
  }

  beforeEach(() => {
    mockSafeUrlFetch.mockReset();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('counts successful scans and returns 429 with retryAfterSeconds after 30', async () => {
    const h = harness();
    page(PRODUCT_HTML);
    for (let i = 0; i < 30; i++) {
      const session = await h.scan();
      expect(session?.status).toBe('ready');
    }
    expect(h.count()).toBe(30);

    let caught: HttpException | undefined;
    try {
      await h.scan();
    } catch (err) {
      caught = err as HttpException;
    }
    expect(caught).toBeInstanceOf(HttpException);
    expect(caught!.getStatus()).toBe(429);
    expect(caught!.getResponse()).toEqual(
      expect.objectContaining({
        success: false,
        statusCode: 429,
        code: 'RATE_LIMITED',
        retryAfterSeconds: 3600,
        error:
          'Too many URL import scans. Please try again in about 60 minutes.',
      })
    );
    expect(h.count()).toBe(30);

    const res = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const controller = new UrlImportController(
      h.service,
      {
        resolveAccess: jest
          .fn()
          .mockResolvedValue({ targetBusinessId: 'biz-1' }),
      } as any,
      { getUser: jest.fn().mockResolvedValue({ id: 'user-1' }) } as any
    );
    let controllerError: unknown;
    try {
      await controller.startScan(
        {} as any,
        'biz-1',
        { url: 'https://shop.example.com/item' },
        res as any
      );
    } catch (err) {
      controllerError = err;
    }
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '3600');

    const filter = new AllExceptionsFilter({
      error: jest.fn(),
      warn: jest.fn(),
    } as any);
    filter.catch(controllerError, {
      switchToHttp: () => ({
        getResponse: () => res,
        getRequest: () => ({
          method: 'POST',
          url: '/api/business-items/url-import/scan',
        }),
      }),
    } as any);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'RATE_LIMITED', retryAfterSeconds: 3600 })
    );
  });

  it('rounds the remaining time up to whole minutes', async () => {
    const h = harness();
    jest.spyOn(h.store, 'checkAndRecordScanRateLimit').mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 61,
    });
    await expect(h.scan()).rejects.toMatchObject({
      response: expect.objectContaining({
        retryAfterSeconds: 61,
        message:
          'Too many URL import scans. Please try again in about 2 minutes.',
      }),
    });
    jest.spyOn(h.store, 'checkAndRecordScanRateLimit').mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    });
    await expect(h.scan()).rejects.toMatchObject({
      response: expect.objectContaining({
        retryAfterSeconds: 60,
        message:
          'Too many URL import scans. Please try again in about 1 minute.',
      }),
    });
  });

  it('refunds failed scans before exposing the failed session', async () => {
    const h = harness();
    mockSafeUrlFetch.mockRejectedValue(
      new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.FETCH_FAILED,
        'Could not fetch page.'
      )
    );
    const countsWhenFailed: number[] = [];
    const save = h.store.saveSession.bind(h.store);
    jest.spyOn(h.store, 'saveSession').mockImplementation(async (s) => {
      if (s.status === 'failed') countsWhenFailed.push(h.count());
      return save(s);
    });

    for (let i = 0; i < 3; i++) {
      const session = await h.scan();
      expect(session).toMatchObject({
        status: 'failed',
        errorCode: URL_IMPORT_ERROR_CODES.FETCH_FAILED,
      });
    }
    expect(h.count()).toBe(0);
    expect(countsWhenFailed).toEqual([0, 0, 0]);
  });

  it('refunds scans that find no products, only once if saving the failure throws', async () => {
    const h = harness();
    page('<html><body>Nothing here</body></html>');
    await h.store.checkAndRecordScanRateLimit('biz-1'); // another scan still counted

    const session = await h.scan();
    expect(session).toMatchObject({
      status: 'failed',
      errorCode: URL_IMPORT_ERROR_CODES.NO_PRODUCTS_FOUND,
    });
    expect(h.count()).toBe(1);

    const save = h.store.saveSession.bind(h.store);
    jest.spyOn(h.store, 'saveSession').mockImplementation(async (s) => {
      if (s.status === 'failed') throw new Error('save failed');
      return save(s);
    });
    await h.scan().catch(() => undefined);
    expect(h.count()).toBe(1);
  });

  it('keeps the original scan failure when the refund fails', async () => {
    const h = harness();
    mockSafeUrlFetch.mockRejectedValue(
      new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.FETCH_TIMEOUT,
        'The site timed out.'
      )
    );
    jest
      .spyOn(h.store, 'refundScanRateLimit')
      .mockRejectedValue(new Error('redis down'));
    const session = await h.scan();
    expect(session).toMatchObject({
      status: 'failed',
      errorCode: URL_IMPORT_ERROR_CODES.FETCH_TIMEOUT,
      errorMessage: 'The site timed out.',
    });
  });

  it('refunds when the scan cannot be started and rethrows the original error', async () => {
    const h = harness();
    h.hasura.resolveBusinessCurrency.mockRejectedValue(
      new Error('currency unavailable')
    );
    jest.spyOn(h.store, 'refundScanRateLimit');
    await expect(h.scan()).rejects.toThrow('currency unavailable');
    expect(h.store.refundScanRateLimit).toHaveBeenCalledWith('biz-1');
    expect(h.count()).toBe(0);

    await expect(
      h.service.startScan('biz-1', 'user-1', { url: 'not a url' })
    ).rejects.toBeInstanceOf(HttpException);
    expect(h.store.refundScanRateLimit).toHaveBeenCalledTimes(1);
  });

  it('retains the controller burst limit of 10 scan requests per minute', () => {
    const handler = UrlImportController.prototype.startScan;
    expect(Reflect.getMetadata('THROTTLER:LIMITshort', handler)).toBe(10);
    expect(Reflect.getMetadata('THROTTLER:TTLshort', handler)).toBe(60000);
  });
});
