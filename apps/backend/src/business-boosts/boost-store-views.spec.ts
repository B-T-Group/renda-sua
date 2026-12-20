import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostInsightsService, doualaDay } from './boost-insights.service';

const BOOST = '11111111-1111-4111-8111-111111111111';
const LOC = '44444444-4444-4444-8444-444444444444';
const BIZ = '22222222-2222-4222-8222-222222222222';

describe('BoostInsightsService store views', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
  let service: BoostInsightsService;

  const boostRow = (over: Record<string, unknown> = {}) => ({
    id: BOOST,
    business_id: BIZ,
    business_location_id: LOC,
    status: 'active',
    currency: 'CAD',
    ad_budget_amount: '23',
    fee_amount: '4.6',
    total_amount: '27.6',
    meta_spend_cad: '23',
    meta_spend_to_date_cad: '3.91',
    meta_insights_totals: { impressions: 570, reach: 391, clicks: 6 },
    starts_at: '2026-12-18T10:00:00Z',
    activated_at: '2026-12-18T12:00:00Z',
    created_at: '2026-12-17T09:00:00Z',
    completed_at: null,
    stats_snapshots: [],
    ...over,
  });

  // item_view_events: one row per item + viewer, last_viewed_at = latest view.
  const viewsResult = {
    business_locations: [
      // Boosted location (e.g. Blasong - Joliette): no inventory rows.
      { id: LOC, business_inventory: [] },
      // Another location of the same business (e.g. CoachBlaise - Joliette) holds the items.
      {
        id: 'loc-2',
        business_inventory: [
      {
        id: 'inv1',
        views: { aggregate: { count: 2 } },
        item_view_events: [
          { last_viewed_at: '2026-12-18T12:30:00Z' },
          { last_viewed_at: '2026-12-19T08:00:00Z' },
        ],
      },
      {
        id: 'inv2-sold-out',
        views: { aggregate: { count: 1 } },
        item_view_events: [{ last_viewed_at: '2026-12-18T23:30:00Z' }],
      },
      { id: 'inv3-never-viewed', views: { aggregate: { count: 0 } }, item_view_events: [] },
        ],
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-19T18:00:00Z'));
    service = new BoostInsightsService(
      new StubMetaMarketingClient(),
      hasura as never,
      {} as never,
      {} as never
    );
  });

  afterEach(() => jest.useRealTimers());

  function mockQueries(boost: Record<string, unknown>, views: unknown = viewsResult) {
    hasura.executeQuery.mockImplementation(async (q: string) =>
      q.includes('BoostStoreViews') ? views : { business_boosts_by_pk: boost }
    );
  }

  it('counts accumulated item views across all locations of the business (boosted location empty) from activated_at to now for a running boost', async () => {
    mockQueries(boostRow());
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    const call = hasura.executeQuery.mock.calls.find((c) => String(c[0]).includes('BoostStoreViews'));
    expect(call?.[1]).toMatchObject({
      businessId: BIZ,
      since: '2026-12-18T12:00:00.000Z',
      until: '2026-12-19T18:00:00.000Z',
    });
    const gql = String(call?.[0]);
    // Business-wide: every location of the boost's business, not only the boosted location.
    expect(gql).toContain('business_locations(where: { business_id: { _eq: $businessId } })');
    expect(gql).not.toContain('business_location_id: { _eq: $locationId }');
    expect(gql).toContain('item_view_events_aggregate');
    expect(gql).toContain('last_viewed_at: { _gte: $since, _lte: $until }');
    expect(gql).not.toContain('site_events');
    // Sold-out / inactive items still count.
    expect(gql).not.toContain('is_active');
    expect(call?.[1]).toMatchObject({ limit: 5000 });
    expect(stats).toMatchObject({
      store_views_since_start: 3,
      // No platform on item views: app views equal total views.
      store_app_views_since_start: 3,
      store_views_since: '2026-12-18T12:00:00.000Z',
      store_views_until: null,
      store_views_daily_truncated: false,
      store_views_daily: [
        { date: '2026-12-18', store_views: 1, store_app_views: 1 },
        // 23:30Z on Dec 18 is Dec 19 in Douala (UTC+1).
        { date: '2026-12-19', store_views: 2, store_app_views: 2 },
      ],
    });
    // Existing fields are unchanged.
    expect(stats.totals).toMatchObject({ impressions: 570, reach: 391, clicks: 6 });
    expect(stats.boost).toMatchObject({ budget_used_percent: 17 });
  });

  it('ends the window at completed_at for a finished boost', async () => {
    mockQueries(boostRow({ status: 'completed', completed_at: '2026-12-19T10:00:00Z' }));
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    const call = hasura.executeQuery.mock.calls.find((c) => String(c[0]).includes('BoostStoreViews'));
    expect(call?.[1]).toMatchObject({ until: '2026-12-19T10:00:00.000Z' });
    expect(stats.store_views_until).toBe('2026-12-19T10:00:00.000Z');
  });

  it('falls back to starts_at, then created_at, when activated_at is missing', async () => {
    mockQueries(boostRow({ activated_at: null }));
    await service.getStatsForBusiness(BIZ, BOOST);
    let call = hasura.executeQuery.mock.calls.find((c) => String(c[0]).includes('BoostStoreViews'));
    expect(call?.[1]).toMatchObject({ since: '2026-12-18T10:00:00.000Z' });

    hasura.executeQuery.mockClear();
    mockQueries(boostRow({ activated_at: null, starts_at: null }));
    await service.getStatsForBusiness(BIZ, BOOST);
    call = hasura.executeQuery.mock.calls.find((c) => String(c[0]).includes('BoostStoreViews'));
    expect(call?.[1]).toMatchObject({ since: '2026-12-17T09:00:00.000Z' });
  });

  it('still counts business item views when business_location_id is absent', async () => {
    mockQueries(boostRow({ business_location_id: null }));
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(hasura.executeQuery.mock.calls.some((c) => String(c[0]).includes('BoostStoreViews'))).toBe(true);
    expect(stats.store_views_since_start).toBe(3);
  });

  it('returns 0 without querying when business_id is invalid', async () => {
    mockQueries(boostRow({ business_id: 'not-a-uuid' }));
    const stats = await service.getStatsForBusiness('not-a-uuid', BOOST);
    expect(hasura.executeQuery.mock.calls.some((c) => String(c[0]).includes('BoostStoreViews'))).toBe(false);
    expect(stats).toMatchObject({
      store_views_since_start: 0,
      store_app_views_since_start: 0,
      store_views_daily: [],
    });
  });

  it('returns 0 without querying when the business id or start timestamp is invalid', async () => {
    mockQueries(boostRow({ business_id: 'not-a-uuid' }));
    let stats = await service.getStatsForBusiness('not-a-uuid', BOOST);
    expect(hasura.executeQuery.mock.calls.some((c) => String(c[0]).includes('BoostStoreViews'))).toBe(false);
    expect(stats.store_views_since_start).toBe(0);

    hasura.executeQuery.mockClear();
    mockQueries(boostRow({ activated_at: 'nope', starts_at: null, created_at: null }));
    stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(hasura.executeQuery.mock.calls.some((c) => String(c[0]).includes('BoostStoreViews'))).toBe(false);
    expect(stats.store_views_since_start).toBe(0);
  });

  it('still returns Meta stats when the store views lookup fails', async () => {
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('BoostStoreViews')) throw new Error('db down');
      return { business_boosts_by_pk: boostRow() };
    });
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.totals).toMatchObject({ clicks: 6 });
    expect(stats.store_views_since_start).toBe(0);
  });

  it('flags the daily series as truncated when more rows exist than the cap', async () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({
      last_viewed_at: new Date(Date.UTC(2026, 11, 18, 12, 0, 0) + i * 1000).toISOString(),
    }));
    mockQueries(boostRow(), {
      business_locations: [{ id: LOC, business_inventory: [{ id: 'inv1', views: { aggregate: { count: 6000 } }, item_view_events: many }] }],
    });
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.store_views_since_start).toBe(6000);
    expect(stats.store_views_daily_truncated).toBe(true);
  });

  it('returns zeros when the location has no inventory rows', async () => {
    mockQueries(boostRow(), { business_locations: [{ id: LOC, business_inventory: [] }] });
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats).toMatchObject({
      store_views_since_start: 0,
      store_app_views_since_start: 0,
      store_views_daily: [],
    });
  });

  it('buckets days by Douala time (UTC+1)', () => {
    expect(doualaDay('2026-12-18T23:30:00Z')).toBe('2026-12-19');
    expect(doualaDay('2026-12-18T22:30:00Z')).toBe('2026-12-18');
    expect(doualaDay('nope')).toBeNull();
  });
});
