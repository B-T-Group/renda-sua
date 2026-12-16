import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearDashboardDataCache,
  getDashboardAggregatesCache,
  getDashboardCacheGeneration,
  getProfileMeCache,
  getVerificationStatusCache,
  isCoreDashboardCacheFresh,
  setDashboardAggregatesCache,
  setProfileMeCache,
  setVerificationStatusCache,
  shareInflight,
  type ProfileMeCache,
} from './dashboardDataCache';
import type { DashboardAggregates } from '../types/business/dashboard';
import type { MeUser } from '../types/me';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';

const aggregates = { itemCount: 3, rentalItemCount: 1 } as DashboardAggregates;
const profile: ProfileMeCache = {
  me: { id: 'user-1', business: { id: 'biz-1', ai_tokens: 2 } } as MeUser,
  auth0User: undefined,
};
const verification = {
  is_verified: true,
  nextAction: 'complete',
} as BusinessVerificationStatus;

afterEach(() => {
  clearDashboardDataCache();
});

describe('dashboardDataCache', () => {
  it('starts empty and returns written values', () => {
    expect(getDashboardAggregatesCache()).toBeNull();
    expect(getProfileMeCache()).toBeNull();
    expect(getVerificationStatusCache()).toBeNull();

    setDashboardAggregatesCache(aggregates);
    setProfileMeCache(profile);
    setVerificationStatusCache(verification);

    expect(getDashboardAggregatesCache()?.value).toEqual(aggregates);
    expect(getProfileMeCache()?.value).toEqual(profile);
    expect(getVerificationStatusCache()?.value).toEqual(verification);
  });

  it('clearDashboardDataCache drops values and bumps generation', () => {
    const before = getDashboardCacheGeneration();
    setDashboardAggregatesCache(aggregates);
    setProfileMeCache(profile);
    setVerificationStatusCache(verification);

    clearDashboardDataCache();

    expect(getDashboardAggregatesCache()).toBeNull();
    expect(getProfileMeCache()).toBeNull();
    expect(getVerificationStatusCache()).toBeNull();
    expect(getDashboardCacheGeneration()).toBe(before + 1);
  });

  it('isCoreDashboardCacheFresh requires all three entries within maxAge', () => {
    expect(isCoreDashboardCacheFresh(15_000)).toBe(false);
    setDashboardAggregatesCache(aggregates);
    expect(isCoreDashboardCacheFresh(15_000)).toBe(false);
    setProfileMeCache(profile);
    expect(isCoreDashboardCacheFresh(15_000)).toBe(false);
    setVerificationStatusCache(verification);
    expect(isCoreDashboardCacheFresh(15_000)).toBe(true);
  });

  it('isCoreDashboardCacheFresh is false when the oldest entry is stale', () => {
    const now = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    setDashboardAggregatesCache(aggregates);
    setProfileMeCache(profile);
    setVerificationStatusCache(verification);

    vi.spyOn(Date, 'now').mockReturnValue(now + 20_000);
    expect(isCoreDashboardCacheFresh(15_000)).toBe(false);
    expect(isCoreDashboardCacheFresh(30_000)).toBe(true);
    vi.restoreAllMocks();
  });

  it('shareInflight dedupes concurrent callers and allows a later call', async () => {
    let starts = 0;
    const factory = () => {
      starts += 1;
      return new Promise<string>((resolve) => {
        setTimeout(() => resolve(`ok-${starts}`), 10);
      });
    };

    const [a, b] = await Promise.all([
      shareInflight('test:key', factory),
      shareInflight('test:key', factory),
    ]);
    expect(a).toBe('ok-1');
    expect(b).toBe('ok-1');
    expect(starts).toBe(1);

    const c = await shareInflight('test:key', factory);
    expect(c).toBe('ok-2');
    expect(starts).toBe(2);
  });

  it('shareInflight after clear starts a new request', async () => {
    let resolveFirst!: (value: string) => void;
    const first = shareInflight(
      'test:clear',
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = resolve;
        })
    );
    clearDashboardDataCache();
    const second = shareInflight('test:clear', () => Promise.resolve('second'));
    resolveFirst('first');
    expect(await second).toBe('second');
    expect(await first).toBe('first');
  });
});
