import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostInsightsService, rankTopViewedInventory, TOP_VIEWED_ITEMS_LIMIT } from './boost-insights.service';

const BOOST = '11111111-1111-4111-8111-111111111111';
const LOC_A = '44444444-4444-4444-8444-444444444444';
const LOC_B = '55555555-5555-4555-8555-555555555555';
const BIZ = '22222222-2222-4222-8222-222222222222';

const inv = (id: string, count: number) => ({ id, views: { aggregate: { count } }, item_view_events: [] });

describe('BoostInsightsService top viewed items', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn() };
  let service: BoostInsightsService;

  const boostRow = (over: Record<string, unknown> = {}) => ({
    id: BOOST,
    business_id: BIZ,
    business_location_id: LOC_A,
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

  // Multi-location business: boosted location A is empty, location B holds most items.
  const viewsResult = {
    business_locations: [
      { id: LOC_A, business_inventory: [inv('inv-a1', 4), inv('inv-a2', 0)] },
      {
        id: LOC_B,
        business_inventory: [
          inv('inv-b1', 9),
          inv('inv-b2-sold-out', 4),
          inv('inv-b3', 2),
          inv('inv-b4', 1),
          inv('inv-b5', 1),
          inv('inv-b6', 7),
          inv('inv-b7', 0),
        ],
      },
    ],
  };

  const metaRow = (id: string, name: string, images: Array<Record<string, string>> = []) => ({
    id,
    item_id: 'item-' + id,
    item: { name, item_images: images },
  });

  const metaResult = {
    business_inventory: [
      // Returned in arbitrary order by Hasura; the service restores the ranking.
      metaRow('inv-a1', 'A1', [{ display_url: 'https://cdn.example/a1-thumb.webp', image_url: 'https://cdn.example/a1.jpg' }]),
      metaRow('inv-b6', 'B6', [{ image_url: '/photos/b6.jpg' }]),
      metaRow('inv-b1', 'B1', []),
      metaRow('inv-b3', 'B3'),
      metaRow('inv-b2-sold-out', 'B2', [{ image_url: 'https://cdn.example/b2.jpg' }]),
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-19T18:00:00Z'));
    service = new BoostInsightsService(new StubMetaMarketingClient(), hasura as never, {} as never, {} as never);
  });

  afterEach(() => jest.useRealTimers());

  function mockQueries(views: unknown = viewsResult, meta: unknown = metaResult, boost = boostRow()) {
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('BoostTopViewedItems')) {
        if (meta instanceof Error) throw meta;
        return meta;
      }
      if (q.includes('BoostStoreViews')) {
        if (views instanceof Error) throw views;
        return views;
      }
      return { business_boosts_by_pk: boost };
    });
  }

  const metaCalls = () => hasura.executeQuery.mock.calls.filter((c) => String(c[0]).includes('BoostTopViewedItems'));

  it('ranks the top 5 viewed inventory rows across all locations of the business since activated_at', async () => {
    mockQueries();
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.store_views_since_start).toBe(28);
    const call = metaCalls()[0];
    // Only the top 5 rows with views > 0 get metadata; never rows with 0 views or rows outside the top 5.
    expect(call?.[1]).toEqual({ ids: ['inv-b1', 'inv-b6', 'inv-a1', 'inv-b2-sold-out', 'inv-b3'], businessId: BIZ });
    expect(String(call?.[0])).toContain('item_images(order_by: [{ display_order: asc }], limit: 1)');
    expect(stats.top_viewed_items).toEqual([
      { inventory_item_id: 'inv-b1', item_id: 'item-inv-b1', name: 'B1', image_url: null, views_since_start: 9 },
      { inventory_item_id: 'inv-b6', item_id: 'item-inv-b6', name: 'B6', image_url: 'https://app.rendasua.com/photos/b6.jpg', views_since_start: 7 },
      // Tie at 4 views: inv-a1 < inv-b2-sold-out by id. Sold-out rows still count.
      { inventory_item_id: 'inv-a1', item_id: 'item-inv-a1', name: 'A1', image_url: 'https://cdn.example/a1-thumb.webp', views_since_start: 4 },
      { inventory_item_id: 'inv-b2-sold-out', item_id: 'item-inv-b2-sold-out', name: 'B2', image_url: 'https://cdn.example/b2.jpg', views_since_start: 4 },
      { inventory_item_id: 'inv-b3', item_id: 'item-inv-b3', name: 'B3', image_url: null, views_since_start: 2 },
    ]);
    expect(stats.top_viewed_items).toHaveLength(TOP_VIEWED_ITEMS_LIMIT);
  });

  it('uses the same boost window as store views (until completed_at for finished boosts)', async () => {
    mockQueries(viewsResult, metaResult, boostRow({ status: 'completed', completed_at: '2026-12-19T10:00:00Z' }));
    await service.getStatsForBusiness(BIZ, BOOST);
    const viewsCall = hasura.executeQuery.mock.calls.find((c) => String(c[0]).includes('BoostStoreViews'));
    expect(viewsCall?.[1]).toMatchObject({ since: '2026-12-18T12:00:00.000Z', until: '2026-12-19T10:00:00.000Z' });
  });

  it('limits to 5 and orders by views DESC with a deterministic id tie-break', () => {
    const rows = [inv('c', 3), inv('a', 3), inv('b', 3), inv('z', 10), inv('d', 1), inv('e', 2), inv('f', 0)];
    expect(rankTopViewedInventory(rows).map((r) => r.id)).toEqual(['z', 'a', 'b', 'c', 'e']);
    expect(rankTopViewedInventory(rows).map((r) => r.id)).toEqual(rankTopViewedInventory([...rows].reverse()).map((r) => r.id));
  });

  it('returns [] without loading metadata when no item has views', async () => {
    mockQueries({ business_locations: [{ id: LOC_A, business_inventory: [inv('inv-a2', 0)] }, { id: LOC_B, business_inventory: [] }] });
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.top_viewed_items).toEqual([]);
    expect(metaCalls()).toHaveLength(0);
  });

  it('returns [] when the view lookup fails, and still returns Meta stats', async () => {
    mockQueries(new Error('db down'));
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.totals).toMatchObject({ clicks: 6 });
    expect(stats.store_views_since_start).toBe(0);
    expect(stats.top_viewed_items).toEqual([]);
    expect(metaCalls()).toHaveLength(0);
  });

  it('returns [] when business_id is invalid and no view lookup runs', async () => {
    mockQueries(viewsResult, metaResult, boostRow({ business_id: 'not-a-uuid' }));
    const stats = await service.getStatsForBusiness('not-a-uuid', BOOST);
    expect(stats.top_viewed_items).toEqual([]);
    expect(metaCalls()).toHaveLength(0);
  });

  it('returns [] top items but keeps store views when the metadata lookup fails', async () => {
    mockQueries(viewsResult, new Error('metadata down'));
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.store_views_since_start).toBe(28);
    expect(stats.top_viewed_items).toEqual([]);
  });

  it('skips ranked rows whose metadata is missing', async () => {
    mockQueries(viewsResult, { business_inventory: metaResult.business_inventory.filter((r) => r.id !== 'inv-b6') });
    const stats = await service.getStatsForBusiness(BIZ, BOOST);
    expect(stats.top_viewed_items.map((t) => t.inventory_item_id)).toEqual(['inv-b1', 'inv-a1', 'inv-b2-sold-out', 'inv-b3']);
  });
});
