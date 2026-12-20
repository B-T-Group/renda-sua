import {
  boostBudgetParts,
  buildBoostChartSlots,
  formatBoostChartDay,
  formatBoostStartDate,
} from './boostStatsView';
import { decideStorePageView } from './storePageView';

const LOC = '33333333-3333-4333-8333-333333333333';

describe('buildBoostChartSlots', () => {
  it('draws one slot per campaign day so a single day is not one giant bar', () => {
    const slots = buildBoostChartSlots({
      metric: 'clicks',
      daily: [{ snapshot_date: '2026-12-18', clicks: 6, impressions: 570 }],
      startIso: '2026-12-18T12:00:00Z',
      durationDays: 3,
      now: new Date('2026-12-18T18:00:00Z'),
    });
    expect(slots.map((s) => s.date)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20']);
    expect(slots[0]).toEqual({ date: '2026-12-18', value: 6, placeholder: false });
    expect(slots[1].placeholder).toBe(true);
    expect(slots[2].placeholder).toBe(true);
  });

  it('switches metric to impressions and store views', () => {
    const daily = [{ snapshot_date: '2026-12-18', clicks: 6, impressions: 570 }];
    const storeViewsDaily = [{ date: '2026-12-18', store_views: 9, store_app_views: 7 }];
    const base = { daily, storeViewsDaily, startIso: '2026-12-18T12:00:00Z', durationDays: 3, now: new Date('2026-12-19T10:00:00Z') };
    expect(buildBoostChartSlots({ ...base, metric: 'impressions' })[0].value).toBe(570);
    expect(buildBoostChartSlots({ ...base, metric: 'store_views' })[0].value).toBe(9);
  });

  it('extends the range to later data days and caps very long ranges', () => {
    const slots = buildBoostChartSlots({
      metric: 'clicks',
      daily: [{ snapshot_date: '2026-12-25', clicks: 2 }],
      startIso: '2026-12-18T12:00:00Z',
      durationDays: 3,
      now: new Date('2026-12-26T10:00:00Z'),
    });
    expect(slots[slots.length - 1].date).toBe('2026-12-26');
    const long = buildBoostChartSlots({
      metric: 'clicks',
      daily: [],
      storeViewsDaily: [{ date: '2026-12-01', store_views: 1 }],
      startIso: '2026-10-01T12:00:00Z',
      durationDays: 60,
      now: new Date('2026-12-01T10:00:00Z'),
    });
    expect(long.length).toBeLessThanOrEqual(31);
  });

  it('returns no slots without a start or data', () => {
    expect(buildBoostChartSlots({ metric: 'clicks', daily: [] })).toEqual([]);
  });
});

describe('boost stats formatting', () => {
  it('formats short day labels in EN and FR', () => {
    expect(formatBoostChartDay('2026-12-18', 'en')).toBe('Dec 18');
    expect(formatBoostChartDay('2026-12-18', 'fr')).toMatch(/^18 déc\.?$/);
    expect(formatBoostStartDate('2026-12-18T23:30:00Z', 'en')).toBe('Dec 19');
  });

  it('computes spent, remaining and percent of the ad budget', () => {
    expect(boostBudgetParts(23, 'CAD', 17)).toEqual({ budget: 23, spent: 3.91, remaining: 19.09, percent: 17 });
    expect(boostBudgetParts(10000, 'XAF', 50)).toEqual({ budget: 10000, spent: 5000, remaining: 5000, percent: 50 });
  });
});

describe('decideStorePageView', () => {
  const base = { locationId: LOC, businessId: 'biz1', isAuthenticated: false, profile: null };

  it('tracks guests and waits for a valid location id', () => {
    expect(decideStorePageView(base)).toBe('track');
    expect(decideStorePageView({ ...base, locationId: null })).toBe('wait');
    expect(decideStorePageView({ ...base, locationId: 'not-a-uuid' })).toBe('wait');
  });

  it('skips owner preview', () => {
    expect(decideStorePageView({ ...base, previewMode: true })).toBe('skip');
  });

  it('waits for the signed-in profile, then skips the owner and staff', () => {
    expect(decideStorePageView({ ...base, isAuthenticated: true, profile: undefined, profileLoading: true })).toBe('wait');
    expect(decideStorePageView({ ...base, isAuthenticated: true, profile: { business: { id: 'biz1' } } })).toBe('skip');
    expect(
      decideStorePageView({ ...base, isAuthenticated: true, profile: { business: null, delegations: [{ businessId: 'biz1' }] } })
    ).toBe('skip');
    expect(
      decideStorePageView({
        ...base,
        isAuthenticated: true,
        profile: { business: null, delegations: [{ locationId: LOC }] },
      })
    ).toBe('skip');
    expect(decideStorePageView({ ...base, isAuthenticated: true, profile: { business: { id: 'other' } } })).toBe('track');
  });
});
