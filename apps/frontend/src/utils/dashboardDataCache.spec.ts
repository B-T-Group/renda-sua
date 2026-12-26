import {
  DASHBOARD_CACHE_FRESH_MS,
  clearDashboardDataCache,
  isVerificationStatusOutdated,
  markVerificationStatusOutdated,
  settleVerificationStatusOutdated,
  dashboardCacheKeys,
  getDashboardCacheGeneration,
  isDashboardCacheFresh,
  readDashboardCache,
  shareInflight,
  writeDashboardCache,
} from './dashboardDataCache';

describe('dashboardDataCache', () => {
  beforeEach(() => {
    clearDashboardDataCache();
    jest.restoreAllMocks();
  });

  it('keeps locations and location stats separate per business', () => {
    writeDashboardCache(dashboardCacheKeys.locations('biz-1'), {
      locations: [{ id: 'loc-1' }],
    });
    writeDashboardCache(dashboardCacheKeys.locations('biz-2'), {
      locations: [{ id: 'loc-2' }],
    });
    writeDashboardCache(dashboardCacheKeys.locationAggregates('biz-1'), {
      'loc-1': { itemCount: 3 },
    });

    expect(readDashboardCache(dashboardCacheKeys.locations('biz-1'))?.value).toEqual({
      locations: [{ id: 'loc-1' }],
    });
    expect(readDashboardCache(dashboardCacheKeys.locations('biz-2'))?.value).toEqual({
      locations: [{ id: 'loc-2' }],
    });
    expect(
      readDashboardCache(dashboardCacheKeys.locationAggregates('biz-1'))?.value
    ).toEqual({ 'loc-1': { itemCount: 3 } });
    expect(dashboardCacheKeys.locations('biz-1')).not.toBe(
      dashboardCacheKeys.locationAggregates('biz-1')
    );
  });

  it('keeps each business aggregates entry separate from verification', () => {
    writeDashboardCache(dashboardCacheKeys.aggregates('biz-1'), { orders: 4 });
    writeDashboardCache(dashboardCacheKeys.aggregates('biz-2'), { orders: 9 });
    writeDashboardCache(dashboardCacheKeys.verification, { verified: true });

    expect(readDashboardCache(dashboardCacheKeys.aggregates('biz-1'))?.value).toEqual({
      orders: 4,
    });
    expect(readDashboardCache(dashboardCacheKeys.aggregates('biz-2'))?.value).toEqual({
      orders: 9,
    });
    expect(readDashboardCache(dashboardCacheKeys.verification)?.value).toEqual({
      verified: true,
    });
    expect(dashboardCacheKeys.aggregates('biz-1')).not.toBe(
      dashboardCacheKeys.aggregates('biz-2')
    );
  });

  it('drops a write that started before logout', () => {
    const gen = getDashboardCacheGeneration();
    writeDashboardCache('aggregates:biz-1', { orders: 1 }, gen);
    clearDashboardDataCache();
    writeDashboardCache('aggregates:biz-1', { orders: 99 }, gen);

    expect(readDashboardCache('aggregates:biz-1')).toBeNull();
    writeDashboardCache('aggregates:biz-1', { orders: 2 });
    expect(readDashboardCache('aggregates:biz-1')?.value).toEqual({ orders: 2 });
  });

  it('treats a response as stale at exactly the fresh window', () => {
    const now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);
    writeDashboardCache('aggregates:biz-1', { orders: 1 });

    expect(isDashboardCacheFresh('aggregates:biz-1')).toBe(true);
    expect(isDashboardCacheFresh('missing')).toBe(false);

    jest.spyOn(Date, 'now').mockReturnValue(now + DASHBOARD_CACHE_FRESH_MS - 1);
    expect(isDashboardCacheFresh('aggregates:biz-1')).toBe(true);

    jest.spyOn(Date, 'now').mockReturnValue(now + DASHBOARD_CACHE_FRESH_MS);
    expect(isDashboardCacheFresh('aggregates:biz-1')).toBe(false);
  });

  it('shares one in-flight request and retries after it fails', async () => {
    let starts = 0;
    const factory = () => {
      starts += 1;
      return Promise.reject(new Error(`down-${starts}`));
    };

    const first = shareInflight('aggregates:biz-1', factory);
    const joined = shareInflight('aggregates:biz-1', factory);
    await expect(first).rejects.toThrow('down-1');
    await expect(joined).rejects.toThrow('down-1');
    expect(starts).toBe(1);

    await expect(shareInflight('aggregates:biz-1', factory)).rejects.toThrow('down-2');
    expect(starts).toBe(2);
  });

  it('does not join a request that logout already dropped', async () => {
    let resolveFirst!: (value: string) => void;
    const first = shareInflight(
      'aggregates:biz-1',
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = resolve;
        })
    );
    clearDashboardDataCache();
    const second = shareInflight('aggregates:biz-1', () => Promise.resolve('after-logout'));
    resolveFirst('before-logout');

    expect(await second).toBe('after-logout');
    expect(await first).toBe('before-logout');
  });

  it('marking verification outdated keeps the value but makes it stale, and only a later request settles it', () => {
    const key = dashboardCacheKeys.verification;
    writeDashboardCache(key, { contract: 'pending' });
    expect(isDashboardCacheFresh(key)).toBe(true);

    markVerificationStatusOutdated();
    expect(isVerificationStatusOutdated()).toBe(true);
    expect(readDashboardCache(key)?.value).toEqual({ contract: 'pending' });
    expect(isDashboardCacheFresh(key)).toBe(false);

    settleVerificationStatusOutdated(false);
    expect(isVerificationStatusOutdated()).toBe(true);
    settleVerificationStatusOutdated(true);
    expect(isVerificationStatusOutdated()).toBe(false);
  });

  it('logout clears the outdated flag', () => {
    markVerificationStatusOutdated();
    clearDashboardDataCache();
    expect(isVerificationStatusOutdated()).toBe(false);
  });
});
