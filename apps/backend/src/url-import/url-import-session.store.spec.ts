import { UrlImportSessionStore } from './url-import-session.store';
import {
  URL_IMPORT_RATE_LIMIT_PER_HOUR,
  URL_IMPORT_RATE_LIMIT_WINDOW_MS,
} from './url-import.constants';

const KEY = 'url_import:ratelimit:biz-1';

function memoryStore() {
  return new UrlImportSessionStore({ get: jest.fn() } as any, {} as any);
}

function redisStore() {
  const data = new Map<string, { value: number; expiresAt: number | null }>();
  const get = (key: string) => {
    const entry = data.get(key);
    if (entry?.expiresAt != null && entry.expiresAt <= Date.now()) {
      data.delete(key);
      return undefined;
    }
    return entry;
  };
  const redis = {
    isReady: true,
    incr: jest.fn(async (key: string) => {
      const entry = get(key);
      if (entry) {
        entry.value += 1;
        return entry.value;
      }
      data.set(key, { value: 1, expiresAt: null });
      return 1;
    }),
    pTTL: jest.fn(async (key: string) => {
      const entry = get(key);
      if (!entry) return -2;
      return entry.expiresAt == null ? -1 : entry.expiresAt - Date.now();
    }),
    pExpire: jest.fn(async (key: string, ms: number) => {
      const entry = get(key);
      if (!entry) return false;
      entry.expiresAt = Date.now() + ms;
      return true;
    }),
    eval: jest.fn(async (_script: string, opts: { keys: string[] }) => {
      const key = opts.keys[0];
      const entry = get(key);
      if (!entry || entry.value <= 0) return 0;
      if (entry.value === 1) {
        data.delete(key);
        return 0;
      }
      entry.value -= 1;
      return entry.value;
    }),
  };
  const store = memoryStore();
  (store as any).redis = redis;
  return { store, redis, data };
}

describe('UrlImportSessionStore scan rate limits', () => {
  const start = new Date('2026-12-26T20:00:00Z').getTime();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(start);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('allows 30 scans per hour per business in Redis and returns the remaining window', async () => {
    expect(URL_IMPORT_RATE_LIMIT_PER_HOUR).toBe(30);
    const { store, redis, data } = redisStore();
    for (let i = 0; i < 30; i++) {
      await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toEqual({
        allowed: true,
        remaining: 29 - i,
        retryAfterSeconds: 0,
      });
    }
    jest.setSystemTime(start + 10 * 60 * 1000);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 50 * 60,
    });
    expect(data.get(KEY)?.value).toBe(30);
    expect(redis.pExpire).toHaveBeenCalledTimes(1);
    await expect(store.checkAndRecordScanRateLimit('biz-2')).resolves.toMatchObject({
      allowed: true,
      remaining: 29,
    });

    jest.setSystemTime(start + URL_IMPORT_RATE_LIMIT_WINDOW_MS - 5000);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: false,
      retryAfterSeconds: 60,
    });

    jest.setSystemTime(start + URL_IMPORT_RATE_LIMIT_WINDOW_MS);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 29,
    });
  });

  it('restores a missing Redis expiry without resetting a healthy window', async () => {
    const { store, redis, data } = redisStore();
    data.set(KEY, { value: 30, expiresAt: null });

    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 3600,
    });
    expect(redis.pExpire).toHaveBeenCalledWith(KEY, URL_IMPORT_RATE_LIMIT_WINDOW_MS);
    expect(data.get(KEY)?.expiresAt).toBe(start + URL_IMPORT_RATE_LIMIT_WINDOW_MS);

    jest.setSystemTime(start + 1000);
    await store.checkAndRecordScanRateLimit('biz-1');
    expect(redis.pExpire).toHaveBeenCalledTimes(1);
    expect(data.get(KEY)?.expiresAt).toBe(start + URL_IMPORT_RATE_LIMIT_WINDOW_MS);
  });

  it('refunds Redis scans, preserves the window, and never goes negative', async () => {
    const { store, data } = redisStore();
    await store.refundScanRateLimit('biz-1');
    expect(data.has(KEY)).toBe(false);

    for (let i = 0; i < 30; i++) await store.checkAndRecordScanRateLimit('biz-1');
    await store.checkAndRecordScanRateLimit('biz-1'); // rejected attempt
    jest.setSystemTime(start + 1000);
    await store.refundScanRateLimit('biz-1');
    expect(data.get(KEY)).toEqual({
      value: 29,
      expiresAt: start + URL_IMPORT_RATE_LIMIT_WINDOW_MS,
    });
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });

    for (let i = 0; i < 35; i++) await store.refundScanRateLimit('biz-1');
    expect(data.has(KEY)).toBe(false);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 29,
    });
  });

  it('allows 30 scans per hour in memory and computes retry time from the oldest scan', async () => {
    const store = memoryStore();
    for (let i = 0; i < 30; i++) {
      jest.setSystemTime(start + i * 1000);
      await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
        allowed: true,
        remaining: 29 - i,
        retryAfterSeconds: 0,
      });
    }
    jest.setSystemTime(start + 20 * 60 * 1000);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 40 * 60,
    });

    jest.setSystemTime(start + URL_IMPORT_RATE_LIMIT_WINDOW_MS - 1000);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: false,
      retryAfterSeconds: 60,
    });

    jest.setSystemTime(start + URL_IMPORT_RATE_LIMIT_WINDOW_MS);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
  });

  it('refunds the most recent memory scan and ignores refunds when empty', async () => {
    const store = memoryStore();
    await store.refundScanRateLimit('biz-1');
    for (let i = 0; i < 30; i++) {
      jest.setSystemTime(start + i * 1000);
      await store.checkAndRecordScanRateLimit('biz-1');
    }
    await store.refundScanRateLimit('biz-1');
    const timestamps = (store as any).memoryRateLimits.get('biz-1') as number[];
    expect(timestamps).toHaveLength(29);
    expect(timestamps[0]).toBe(start);
    expect(timestamps[28]).toBe(start + 28 * 1000);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });

    for (let i = 0; i < 35; i++) await store.refundScanRateLimit('biz-1');
    expect((store as any).memoryRateLimits.has('biz-1')).toBe(false);
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 29,
    });
  });

  it('falls back to memory when Redis fails', async () => {
    const { store, redis } = redisStore();
    redis.incr.mockRejectedValue(new Error('redis down'));
    await expect(store.checkAndRecordScanRateLimit('biz-1')).resolves.toMatchObject({
      allowed: true,
      remaining: 29,
    });
    redis.isReady = false;
    await store.refundScanRateLimit('biz-1');
    expect((store as any).memoryRateLimits.has('biz-1')).toBe(false);
  });
});
