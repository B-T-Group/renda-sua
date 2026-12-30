import { Logger } from '@nestjs/common';
import { InventoryItemsService } from '../inventory-items.service';
import { CATALOG_INDEX_MARKETS, catalogIndexCacheSuffix, catalogIndexSort } from './catalog-index.rollout';
import { CATALOG_PAGE_TIMEOUT_MS, CatalogIndexService } from './catalog-index.service';

const ON = new Set(['CM']);
const base = { query: {}, country: 'CM', page: 1, limit: 25, discovery: { sort: 'recommended' } };

describe('catalog index rollout', () => {
  it('routes only switched markets', () => {
    expect(catalogIndexSort(base, new Set())).toBeNull();
    expect(catalogIndexSort(base, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...base, country: 'CA' }, ON)).toBeNull();
    expect(catalogIndexSort({ ...base, country: undefined }, ON)).toBeNull();
    expect(catalogIndexCacheSuffix('CM', ON)).toBe('_idx');
    expect(catalogIndexCacheSuffix('ZZ', ON)).toBe('');
    expect(CATALOG_INDEX_MARKETS).toBeInstanceOf(Set);
  });

  it('ships with GA, TG and CM switched', () => {
    expect([...CATALOG_INDEX_MARKETS].sort()).toEqual(['CM', 'GA', 'TG']);
    const index = new CatalogIndexService({} as any);
    for (const country of ['GA', 'TG', 'CM']) {
      for (const sort of ['recommended', 'popular', 'rating', 'newest']) {
        expect(index.sortFor({ ...base, country, discovery: { sort } })).toBe(sort);
      }
      expect(catalogIndexCacheSuffix(country)).toBe('_idx');
    }
    for (const country of ['CA', 'BJ', 'CD']) {
      expect(index.sortFor({ ...base, country })).toBeNull();
      expect(catalogIndexCacheSuffix(country)).toBe('');
    }
  });

  it.each([
    { search: 'phone' }, { food_only: true }, { export_only: true }, { owner_preview: true }, { is_active: false },
    { similar_item_ids: ['a'] }, { sort: 'deals' }, { category: ['a', 'b'] }, { business_id: 'nope' },
  ])('leaves %j on the original path', (query) => {
    expect(catalogIndexSort({ ...base, query: query as any }, ON)).toBeNull();
  });

  it('routes classic sorts only for controller requests', () => {
    const c = (query: object, discovery?: { sort: string }) => catalogIndexSort({ ...base, query: { catalog_classic: true, ...query } as any, discovery }, ON);
    for (const sort of ['cheapest', 'fastest', 'top_rated', 'deals', 'relevance']) expect(c({ sort })).toBe(sort);
    expect(c({})).toBe('relevance');
    expect(c({ sort: 'relevance' }, { sort: 'relevance' })).toBe('relevance_stock');
    expect(c({ sort: 'relevance_stock' })).toBeNull();
    expect(c({ sort: 'bogus' })).toBeNull();
    expect(c({ sort: 'cheapest', search: 'x' })).toBeNull();
    expect(c({ sort: 'cheapest', food_only: true })).toBeNull();
    expect(catalogIndexSort({ ...base, query: { sort: 'cheapest' }, discovery: undefined }, ON)).toBeNull();
    expect(catalogIndexSort({ ...base, country: 'CA', query: { sort: 'cheapest', catalog_classic: true }, discovery: undefined }, ON)).toBeNull();
  });

  it('leaves other sorts and odd pages alone', () => {
    expect(catalogIndexSort({ ...base, discovery: { sort: 'relevance' } }, ON)).toBeNull();
    expect(catalogIndexSort({ ...base, discovery: undefined }, ON)).toBeNull();
    for (const page of [0, -1, 1.5, NaN, 1000]) expect(catalogIndexSort({ ...base, page }, ON)).toBeNull();
  });

  it('keeps unlocated pages on the index through offset 5000 and falls back after', () => {
    expect(catalogIndexSort({ ...base, page: 201, limit: 25 }, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...base, page: 202, limit: 25 }, ON)).toBeNull();
  });

  it('keeps located requests on the index past offset 1000, through offset 5000', () => {
    const located = { ...base, query: { origin_lat: 4.05, origin_lng: 9.7 } };
    expect(catalogIndexSort({ ...located, page: 42, limit: 25 }, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...located, page: 22, limit: 50 }, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...located, page: 101, limit: 50 }, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...located, page: 201, limit: 25 }, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...located, page: 202, limit: 25 }, ON)).toBeNull();
    expect(catalogIndexSort({ ...located, page: 102, limit: 50 }, ON)).toBeNull();
    expect(catalogIndexSort({ ...base, query: { origin_lat: 0 }, page: 42, limit: 25 }, ON)).toBe('recommended');
    // Markets that are not switched stay on the original path at every depth.
    expect(catalogIndexSort({ ...located, country: 'CA', page: 42, limit: 25 }, ON)).toBeNull();
  });

  it('keeps blank search on the index and rejects null bytes or non-finite prices', () => {
    expect(catalogIndexSort({ ...base, query: { search: '   ' } }, ON)).toBe('recommended');
    expect(catalogIndexSort({ ...base, query: { category: 'Hair\u0000care' } }, ON)).toBeNull();
    expect(catalogIndexSort({ ...base, query: { min_price: Number.NaN } }, ON)).toBeNull();
    expect(catalogIndexSort({ ...base, query: { max_price: Number.POSITIVE_INFINITY } }, ON)).toBeNull();
    expect(
      catalogIndexSort(
        { ...base, query: { business_id: '11111111-1111-4111-8111-111111111111' } },
        ON
      )
    ).toBe('recommended');
  });
});

const LOC = '11111111-1111-4111-8111-111111111111';
const listing = (n: number) => ({
  id: `inv-${n}`, item_id: `item-${n}`, business_location_id: LOC, computed_available_quantity: 3, selling_price: 100,
  created_at: new Date(Date.UTC(2026, 0, 10 - n)).toISOString(),
  item: { id: `item-${n}`, name: `n${n}`, likes_count: 2, item_tags: [], item_collections: [], item_sub_category: { item_category: { id: 1, name: 'X' } } },
  business_location: { id: LOC, business: { is_storefront_visible: true }, address: { country: 'CM', state: 'Littoral', city: 'Douala', latitude: 4, longitude: 9.7 } },
});

function setup(opts: { client?: boolean; picked?: number[]; total?: number } = {}) {
  const rows = [1, 2, 3, 4].map(listing);
  const calls: Array<{ q: string; v: any }> = [];
  let picked = opts.picked ?? [3, 1, 4, 2];
  const hasura = {
    executeQuery: jest.fn(async (q: string, v: any = {}) => {
      calls.push({ q, v });
      if (q.includes('CatalogPage')) {
        const total = opts.total ?? picked.length;
        return { catalog_page: [{ result: { total, rows: picked.slice(v.args.offset, v.args.offset + v.args.limit).map((n) => [`inv-${n}`, `item-${n}`]) } }] };
      }
      if (q.includes('ValidateLocationSupport')) return { supported_country_states: [{ id: 1 }] };
      if (q.includes('DistinctCatalogItemCount')) return { business_inventory_aggregate: { aggregate: { count: 4 } } };
      if (q.includes('CatalogInventoryList')) {
        const ids: string[] | undefined = v.where?._and?.[1]?.id?._in;
        return { business_inventory: structuredClone(rows.filter((r) => !ids || ids.includes(r.id))) };
      }
      if (q.includes('GetItemViewEvents')) return { item_view_events: [{ inventory_item_id: 'inv-2', viewer_type: 'u', viewer_id: '1' }] };
      if (q.includes('GetActiveItemDeals')) return { item_deals: [{ inventory_item_id: 'inv-1', discount_type: 'percentage', discount_value: 10, end_at: '2030-01-01' }] };
      if (q.includes('GetRatingAggregatesForItems')) return { rating_aggregates: [{ entity_id: 'item-3', average_rating: '4.5', total_ratings: 4 }] };
      if (q.includes('GetPastOrderSignals')) return { orders: [{ order_items: [{ business_inventory_id: 'inv-1', business_inventory: { item_id: 'item-1' } }] }] };
      return {};
    }),
  };
  const index = new CatalogIndexService(hasura as any);
  const user = { getUser: jest.fn(async () => { if (!opts.client) throw new Error('anon'); return { client: { id: 'c1' } }; }), getUserId: () => (opts.client ? 'u1' : null) };
  const geo = { reverseGeocode: jest.fn(async () => ({ country_code: 'CM', state: 'Littoral', city: 'Douala' })) };
  const make = (idx?: CatalogIndexService) => new InventoryItemsService(hasura as any, user as any, geo as any, { get: () => undefined } as any, {} as any, {} as any, undefined, undefined, undefined, undefined, idx);
  const use = (on: boolean) => { (index as any).markets = on ? ON : new Set(); };
  use(true);
  const query = { country_code: 'CM', limit: 2, include_unavailable: true, discovery: { sort: 'recommended' as const } };
  return { index, hasura, calls, query, svc: make(index), legacy: make(), use, pick: (p: number[]) => (picked = p),
    args: () => calls.filter((c) => c.q.includes('CatalogPage')).map((c) => c.v.args) };
}

describe('indexed catalog pages', () => {
  beforeAll(() => Logger.overrideLogger(false));

  it('never calls catalog_page when the market is not switched', async () => {
    const t = setup();
    t.use(false);
    await t.svc.getInventoryItems(t.query);
    expect(t.args()).toHaveLength(0);
  });

  it('keeps the index order and loads only the page', async () => {
    const t = setup();
    const res = await t.svc.getInventoryItems(t.query);
    expect(res.items.map((i) => i.id)).toEqual(['inv-3', 'inv-1']);
    expect(res).toMatchObject({ total: 4, page: 1, limit: 2, totalPages: 2, discovery: { sort: 'recommended', sort_control: 'enabled' } });
    expect(t.calls.some((c) => c.q.includes('DistinctCatalogItemCount'))).toBe(false);
    const list = t.calls.find((c) => c.q.includes('CatalogInventoryList'))!;
    expect(JSON.stringify(list.v.where)).toContain('is_storefront_visible');
  });

  it.each([false, true])('returns exactly the original response for the same order (signed in: %s)', async (client) => {
    const t = setup({ client, picked: [1, 2, 3, 4] });
    const q = { ...t.query, limit: 4, origin_lat: 4.01, origin_lng: 9.71, discovery: { sort: 'newest' as const } };
    const old = await t.legacy.getInventoryItems(q);
    const now = await t.svc.getInventoryItems(q);
    expect(old.items).toHaveLength(4);
    expect(old.items[0].distance_value).toBeGreaterThan(0);
    expect(t.args()[0].origin).toMatchObject({ city: 'Douala' });
    expect(Boolean(t.args()[0].history)).toBe(client);
    expect(now).toStrictEqual(old);
  });

  it.each([
    [{ sort: 'cheapest' }, [1, 2, 3, 4]], [{ sort: 'fastest' }, [1, 2, 3, 4]], [{ sort: 'top_rated' }, [3, 1, 2, 4]],
    [{ sort: 'deals' }, [1]], [{ sort: 'relevance' }, [1, 2, 3, 4]], [{ sort: 'relevance', discovery: { sort: 'relevance' } }, [1, 2, 3, 4]],
  ])('returns exactly the original response for %j', async (mode: any, order) => {
    const t = setup({ client: true, picked: order });
    const q = { country_code: 'CM', limit: 4, include_unavailable: true, origin_lat: 4.01, origin_lng: 9.71, catalog_classic: true, ...mode };
    const old = await t.legacy.getInventoryItems(q);
    expect(old.items.map((i) => i.id)).toEqual(order.map((n) => `inv-${n}`));
    expect(await t.svc.getInventoryItems(q)).toStrictEqual(old);
    expect(t.args()).toHaveLength(1);
    expect(Boolean(t.args()[0].history)).toBe(mode.sort === 'relevance');
    expect((await t.svc.compareCatalogPaths(q, { walk: true }))!.result).toMatchObject({ verdict: 'match', fields: [] });
  });

  it('falls back when an indexed deal has ended', async () => {
    const t = setup({ picked: [2] });
    const q = { country_code: 'CM', limit: 4, sort: 'deals' as const, catalog_classic: true };
    expect(await t.svc.getInventoryItems(q)).toStrictEqual(await t.legacy.getInventoryItems(q));
  });

  it('keeps deals and top_rated counts apart from other counts', async () => {
    const cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined) };
    const h = { executeQuery: jest.fn().mockResolvedValue({ catalog_page: [{ result: { total: 3, rows: [] } }] }) };
    const s = new CatalogIndexService(h as any, cache as any);
    for (const sort of ['newest', 'cheapest', 'top_rated', 'deals']) await s.page({ country: 'CM', category: 'a', sort } as any);
    const keys = cache.get.mock.calls.map((c) => c[0]);
    expect(keys[0]).toBe(keys[1]);
    expect(new Set(keys).size).toBe(3);
  });

  it('maps filters', async () => {
    const t = setup({ client: true });
    await t.svc.getInventoryItems({ ...t.query, page: 2, state: 'Littoral', business_location_id: LOC, subcategory: ' A ', min_price: 0 });
    expect(t.args()[0]).toMatchObject({ offset: 2, state: undefined, location_id: LOC, subcategory: 'A', min_price: 0 });
    expect(t.args()[0].history).toBeUndefined();
  });

  it('returns the empty shape and fills one vanished row', async () => {
    const t = setup({ total: 0 });
    expect(await t.svc.getInventoryItems(t.query)).toStrictEqual({ items: [], total: 0, page: 1, limit: 2, totalPages: 0 });
    const g = setup({ picked: [9, 2, 3] });
    expect((await g.svc.getInventoryItems(g.query)).items.map((i) => i.id)).toEqual(['inv-2', 'inv-3']);
  });

  it('falls back on errors, staleness and hydration gaps', async () => {
    const t = setup();
    const want = await t.legacy.getInventoryItems(t.query);
    jest.spyOn(t.index, 'page').mockRejectedValueOnce(new Error('stale'));
    expect(await t.svc.getInventoryItems(t.query)).toStrictEqual(want);
    t.pick([8, 9, 1]);
    expect(await t.svc.getInventoryItems(t.query)).toStrictEqual(want);
  });

  it('times out a slow page call', async () => {
    jest.useFakeTimers();
    const s = new CatalogIndexService({ executeQuery: () => new Promise(() => undefined) } as any);
    const p = expect(s.page({ country: 'CM' } as any)).rejects.toThrow('page_timeout');
    jest.advanceTimersByTime(CATALOG_PAGE_TIMEOUT_MS);
    await p;
    jest.useRealTimers();
  });

  it('opens the breaker after repeated failures', async () => {
    const s = new CatalogIndexService({} as any);
    const work = jest.fn().mockRejectedValue(new Error('boom'));
    for (let i = 0; i < 8; i++) expect(await s.attempt({ country: 'CM', sort: 'x' }, work)).toBeNull();
    expect(work).toHaveBeenCalledTimes(5);
  });

  it('caches filtered counts only', async () => {
    const cache = { get: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('12'), set: jest.fn().mockResolvedValue(undefined) };
    const h = { executeQuery: jest.fn().mockResolvedValue({ catalog_page: [{ result: { total: 12, rows: [] } }] }) };
    const s = new CatalogIndexService(h as any, cache as any);
    await s.page({ country: 'CM' } as any);
    expect(cache.get).not.toHaveBeenCalled();
    await s.page({ country: 'CM', category: 'a' } as any);
    await s.page({ country: 'CM', category: 'a' } as any);
    expect(cache.set).toHaveBeenCalledTimes(1);
    expect(h.executeQuery.mock.calls[2][1].args.total).toBe(12);
  });
});
