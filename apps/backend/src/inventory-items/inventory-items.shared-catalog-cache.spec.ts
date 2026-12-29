import { InventoryItemsService } from './inventory-items.service';

/**
 * Shared ranked-catalog candidates: the expensive market fetch + enrichment is cached once
 * per market + filters and reused by every page, by signed-in viewers and by requests with
 * origin_lat/lng. Per-request bits (distance, past-order boosts, likes, page slice) stay correct.
 */

type Row = Record<string, any>;

function listing(
  n: number,
  opts: { views?: number; lat?: number; lng?: number; city?: string; createdDay?: number } = {}
): Row {
  return {
    id: `inv-${n}`,
    item_id: `item-${n}`,
    business_location_id: `loc-${n}`,
    selling_price: 1000 + n,
    computed_available_quantity: 5,
    is_active: true,
    created_at: `2026-12-${String(opts.createdDay ?? (n % 27) + 1).padStart(2, '0')}T10:00:00Z`,
    item: {
      id: `item-${n}`,
      name: `Item ${n}`,
      currency: 'XAF',
      likes_count: 0,
      brand: { id: `brand-${n % 3}`, name: 'b' },
      item_sub_category: { id: 'sub', item_category: { id: n % 4, name: 'c' } },
    },
    business_location: {
      id: `loc-${n}`,
      business: { id: `biz-${n}`, name: 'biz', reliability_tier: null },
      address: {
        city: opts.city ?? 'Yaounde',
        state: 'Centre',
        country: 'CM',
        latitude: opts.lat ?? 3.848,
        longitude: opts.lng ?? 11.502,
      },
    },
    __views: opts.views ?? 0,
  };
}

function fakeCache() {
  const store = new Map<string, string>();
  const pending = new Map<string, Promise<string>>();
  let generation = 1;
  return {
    store,
    bump: () => {
      generation += 1;
    },
    getGeneration: jest.fn(async () => generation),
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    del: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    getOrCompute: jest.fn(async (key: string, compute: () => Promise<unknown>) => {
      const hit = store.get(key);
      if (hit !== undefined) return JSON.parse(hit);
      const inflight = pending.get(key);
      if (inflight) return JSON.parse(await inflight);
      const p = compute().then((v) => {
        const s = JSON.stringify(v);
        store.set(key, s);
        return s;
      });
      pending.set(key, p);
      try {
        return JSON.parse(await p);
      } finally {
        pending.delete(key);
      }
    }),
  };
}

function createService(opts: {
  rows: Row[];
  cache?: ReturnType<typeof fakeCache>;
  user?: { id: string; clientId?: string } | null;
  pastOrders?: Row[];
  likedItemIds?: string[];
}) {
  const calls: string[] = [];
  const hasura = {
    executeQuery: jest.fn(async (q: string, vars: any) => {
      if (q.includes('business_inventory_aggregate')) {
        calls.push('count');
        return { business_inventory_aggregate: { aggregate: { count: opts.rows.length } } };
      }
      if (q.includes('CatalogInventoryList')) {
        calls.push('list');
        const offset = vars.offset ?? 0;
        return { business_inventory: opts.rows.slice(offset, offset + (vars.limit ?? 500)) };
      }
      if (q.includes('GetItemViewEvents')) {
        calls.push('views');
        return {
          item_view_events: opts.rows
            .filter((r) => r.__views > 0)
            .map((r) => ({ inventory_item_id: r.id, count: r.__views })),
        };
      }
      if (q.includes('GetPastOrderSignals')) {
        calls.push('past-orders');
        return { orders: opts.pastOrders ?? [] };
      }
      if (q.includes('LikedItemIds')) {
        calls.push('likes');
        return { user_item_likes: (opts.likedItemIds ?? []).map((item_id) => ({ item_id })) };
      }
      if (q.includes('rating_aggregates')) {
        calls.push('ratings');
        return { rating_aggregates: [] };
      }
      return {};
    }),
  };
  const user = opts.user ?? null;
  const hasuraUser = {
    getUser: jest.fn(async () => {
      if (!user) throw new Error('anonymous');
      return { id: user.id, client: user.clientId ? { id: user.clientId } : null, addresses: [] };
    }),
    getUserId: jest.fn(() => {
      if (!user) throw new Error('anonymous');
      return user.id;
    }),
  };
  const google = {
    reverseGeocode: jest.fn(async () => ({ country_code: 'CM', state: 'Centre', city: 'Yaounde' })),
  };
  const embeddings = {
    normalizeSearchQuery: (q: string) => q.trim(),
    isEmbeddingsSearchEnabled: () => false,
  };
  const service = new InventoryItemsService(
    hasura as any,
    hasuraUser as any,
    google as any,
    { get: () => undefined } as any,
    embeddings as any,
    {} as any,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    opts.cache as any
  );
  jest.spyOn(service as any, 'buildInventoryCatalogWhere').mockResolvedValue({ where: { _and: [] } });
  jest.spyOn(service as any, 'getStripeEnabledCountries').mockResolvedValue([]);
  jest.spyOn(service as any, 'isPayAfterLocationFlagEnabled').mockResolvedValue(false);
  jest.spyOn(service as any, 'getActiveDealsByInventoryIds').mockResolvedValue({});
  jest.spyOn(service as any, 'attachFoodAvailability').mockImplementation((items: any) => items);
  return { service, calls, hasura };
}

const ids = (res: { items: Array<{ id: string }> }) => res.items.map((i) => i.id);

describe('InventoryItemsService shared catalog candidates cache', () => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    listing(i + 1, { views: (i * 7) % 11 })
  );

  it('fetches the market catalog once and serves later pages, signed-in viewers and origin requests from it', async () => {
    const cache = fakeCache();
    const anon = createService({ rows, cache });
    const p1 = await anon.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, page: 1 });
    expect(anon.calls.filter((c) => c === 'list')).toHaveLength(1);

    const p2 = await anon.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, page: 2 });
    const withOrigin = createService({ rows, cache });
    const o1 = await withOrigin.service.getInventoryItemsSharedCatalog({
      country_code: 'CM',
      limit: 10,
      page: 1,
      origin_lat: 3.85,
      origin_lng: 11.5,
    });
    const signedIn = createService({ rows, cache, user: { id: 'user-1', clientId: 'client-1' } });
    const s1 = await signedIn.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, page: 1 });

    expect(anon.calls.filter((c) => c === 'list')).toHaveLength(1);
    expect(withOrigin.calls.filter((c) => c === 'list')).toHaveLength(0);
    expect(signedIn.calls.filter((c) => c === 'list')).toHaveLength(0);
    expect(p1.items).toHaveLength(10);
    expect(p2.items).toHaveLength(10);
    expect(ids(p1).filter((id) => ids(p2).includes(id))).toHaveLength(0);
    expect(p2.total).toBe(30);
    expect(o1.items).toHaveLength(10);
    expect(s1.items).toHaveLength(10);
  });

  it('matches the uncached path for anonymous, origin and signed-in requests', async () => {
    const near = listing(1, { views: 0, lat: 3.8485, lng: 11.5021 });
    const far = listing(2, { views: 30, lat: 3.95, lng: 11.6 });
    const other = listing(3, { views: 10, city: 'Douala', lat: 4.05, lng: 9.7 });
    const data = [near, far, other, ...rows.slice(3)];
    const pastOrders = [
      {
        order_items: [
          {
            business_inventory_id: 'inv-5',
            business_inventory: {
              item_id: 'item-5',
              item: { brand: { id: 'brand-2' }, item_sub_category: { item_category: { id: 1 } } },
            },
          },
        ],
      },
    ];
    const queries = [
      { country_code: 'CM', limit: 25 },
      { country_code: 'CM', limit: 25, origin_lat: 3.848, origin_lng: 11.502 },
      { country_code: 'CM', limit: 25, sort: 'fastest' as const, origin_lat: 3.848, origin_lng: 11.502 },
      { country_code: 'CM', limit: 25, sort: 'cheapest' as const, origin_lat: 3.848, origin_lng: 11.502 },
      { country_code: 'CM', limit: 25, page: 2 },
    ];
    for (const q of queries) {
      for (const user of [null, { id: 'user-1', clientId: 'client-1' }]) {
        const direct = createService({ rows: data, user, pastOrders, likedItemIds: ['item-2'] });
        const expected = await direct.service.getInventoryItems(q);
        const shared = createService({ rows: data, user, pastOrders, likedItemIds: ['item-2'], cache: fakeCache() });
        // Fill the cache as an anonymous viewer first, then read as this viewer.
        const filler = createService({ rows: data, cache: (shared.service as any).catalogCacheService });
        await filler.service.getInventoryItemsSharedCatalog({ ...q, page: 1 });
        const actual = await shared.service.getInventoryItemsSharedCatalog(q);
        expect(JSON.parse(JSON.stringify(actual))).toEqual(JSON.parse(JSON.stringify(expected)));
      }
    }
  });

  it('applies the origin distance on a cache hit filled without an origin', async () => {
    const near = listing(1, { views: 0, lat: 3.8485, lng: 11.5021 });
    const popular = listing(2, { views: 20, lat: 3.95, lng: 11.6 });
    const cache = fakeCache();
    const anon = createService({ rows: [near, popular], cache });
    const noOrigin = await anon.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    expect(ids(noOrigin)[0]).toBe('inv-2');
    const origin = createService({ rows: [near, popular], cache });
    const withOrigin = await origin.service.getInventoryItemsSharedCatalog({
      country_code: 'CM',
      limit: 10,
      origin_lat: 3.848,
      origin_lng: 11.502,
    });
    expect(origin.calls.filter((c) => c === 'list')).toHaveLength(0);
    expect(withOrigin.items.find((i) => i.id === 'inv-1')?.distance_value).toBeGreaterThanOrEqual(0);
  });

  it('keeps the signed-in viewer liked state on cache hits', async () => {
    const cache = fakeCache();
    await createService({ rows, cache }).service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 });
    const signedIn = createService({ rows, cache, user: { id: 'user-1', clientId: 'client-1' }, likedItemIds: ['item-3'] });
    const res = await signedIn.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 });
    expect(res.items.find((i) => i.item_id === 'item-3')?.liked).toBe(true);
    expect(res.items.find((i) => i.item_id === 'item-4')?.liked).toBe(false);
    const anon = await createService({ rows, cache }).service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 });
    expect(anon.items.every((i) => i.liked === false)).toBe(true);
  });

  it('does not share candidates across markets or filters, and follows generation invalidation', async () => {
    const cache = fakeCache();
    const a = createService({ rows, cache });
    await a.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    await a.service.getInventoryItemsSharedCatalog({ country_code: 'CA', limit: 10 });
    await a.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, category: 'Food' });
    expect(a.calls.filter((c) => c === 'list')).toHaveLength(3);
    cache.bump();
    await a.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    expect(a.calls.filter((c) => c === 'list')).toHaveLength(4);
    const keys = [...cache.store.keys()];
    expect(keys.every((k) => k.startsWith('items-candidates:v2:'))).toBe(true);
    expect(keys.some((k) => k.includes(':CM'))).toBe(true);
  });

  it('falls back to the uncached path for owner preview, business scope and exports', async () => {
    const cache = fakeCache();
    const s = createService({ rows, cache });
    jest.spyOn(s.service as any, 'resolveOwnerPreview').mockResolvedValue(true);
    await s.service.getInventoryItemsSharedCatalog({ owner_preview: true, business_id: 'biz-1' });
    await s.service.getInventoryItemsSharedCatalog({ business_id: 'biz-1', country_code: 'CM' });
    expect(cache.getOrCompute).not.toHaveBeenCalled();
  });

  it('coalesces concurrent misses in one process through the cache pending map', async () => {
    const cache = fakeCache();
    const s = createService({ rows, cache });
    await Promise.all([
      s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, page: 1 }),
      s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, page: 2 }),
      s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, page: 3 }),
    ]);
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(1);
  });

  describe('per-request re-ranking on a cache filled by another viewer', () => {
    // Distinct coordinates so distance actually changes the order.
    const spread = Array.from({ length: 30 }, (_, i) =>
      listing(i + 1, { views: (i * 7) % 11, lat: 3.8 + i * 0.004, lng: 11.45 + i * 0.004 })
    );
    const pastOrders = [
      {
        order_items: [
          {
            business_inventory_id: 'inv-5',
            business_inventory: {
              item_id: 'item-5',
              item: { brand: { id: 'brand-2' }, item_sub_category: { item_category: { id: 1 } } },
            },
          },
        ],
      },
    ];
    const origin = { origin_lat: 3.848, origin_lng: 11.502 };
    const user = { id: 'user-1', clientId: 'client-1' };

    async function uncached(q: Record<string, unknown>, u: typeof user | null, po: Row[] = []) {
      const s = createService({ rows: spread, user: u, pastOrders: po });
      return ids(await s.service.getInventoryItems(q as any));
    }

    async function filledByAnonymous(sort = 'relevance') {
      const cache = fakeCache();
      await createService({ rows: spread, cache }).service.getInventoryItemsSharedCatalog({
        country_code: 'CM',
        limit: 30,
        sort: sort as any,
      });
      return cache;
    }

    it('applies the origin distance boost to legacy relevance on a hit filled without an origin', async () => {
      const plain = await uncached({ country_code: 'CM', limit: 30 }, null);
      const expected = await uncached({ country_code: 'CM', limit: 30, ...origin }, null);
      expect(expected).not.toEqual(plain);
      const cache = await filledByAnonymous();
      const s = createService({ rows: spread, cache });
      const got = ids(await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30, ...origin }));
      expect(s.calls.filter((c) => c === 'list')).toHaveLength(0);
      expect(got).toEqual(expected);
      // A later request without an origin still gets the plain order (no distance left on cached rows).
      const again = ids(await createService({ rows: spread, cache }).service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 }));
      expect(again).toEqual(plain);
    });

    it('applies the signed-in client past-order boosts on a hit filled by an anonymous viewer', async () => {
      const anon = await uncached({ country_code: 'CM', limit: 30 }, null);
      const expected = await uncached({ country_code: 'CM', limit: 30 }, user, pastOrders);
      expect(expected).not.toEqual(anon);
      expect(expected[0]).toBe('inv-5');
      const cache = await filledByAnonymous();
      const s = createService({ rows: spread, cache, user, pastOrders });
      const got = ids(await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 }));
      expect(s.calls.filter((c) => c === 'list')).toHaveLength(0);
      expect(got).toEqual(expected);
      // The next anonymous viewer is not affected by the signed-in viewer's past orders.
      const after = ids(await createService({ rows: spread, cache }).service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 }));
      expect(after).toEqual(anon);
      // Nothing user-specific is stored in the shared snapshot.
      for (const v of cache.store.values()) {
        expect(v).not.toContain('"liked":true');
        expect(v).not.toContain('distance_value');
      }
    });

    it('sorts fastest by this request origin on a hit filled without an origin', async () => {
      const plain = await uncached({ country_code: 'CM', limit: 30, sort: 'fastest' }, null);
      const expected = await uncached({ country_code: 'CM', limit: 30, sort: 'fastest', ...origin }, null);
      expect(expected).not.toEqual(plain);
      const cache = await filledByAnonymous('fastest');
      const s = createService({ rows: spread, cache });
      const got = ids(await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30, sort: 'fastest', ...origin }));
      expect(s.calls.filter((c) => c === 'list')).toHaveLength(0);
      expect(got).toEqual(expected);
    });

    it('uses this request origin as the cheapest tie-breaker on a cache hit', async () => {
      const samePrice = spread.map((r) => ({ ...r, selling_price: 1000 }));
      const run = async (q: Record<string, unknown>, cache?: ReturnType<typeof fakeCache>) => {
        const s = createService({ rows: samePrice, cache });
        const res = cache
          ? await s.service.getInventoryItemsSharedCatalog(q as any)
          : await s.service.getInventoryItems(q as any);
        return { order: ids(res), listed: s.calls.filter((c) => c === 'list').length };
      };
      const plain = (await run({ country_code: 'CM', limit: 30, sort: 'cheapest' })).order;
      const expected = (await run({ country_code: 'CM', limit: 30, sort: 'cheapest', ...origin })).order;
      expect(expected).not.toEqual(plain);
      const cache = fakeCache();
      await run({ country_code: 'CM', limit: 30, sort: 'cheapest' }, cache);
      const hit = await run({ country_code: 'CM', limit: 30, sort: 'cheapest', ...origin }, cache);
      expect(hit.listed).toBe(0);
      expect(hit.order).toEqual(expected);
    });

    it('does not leak liked state between two signed-in viewers sharing one cache entry', async () => {
      const cache = fakeCache();
      const a = createService({ rows: spread, cache, user, likedItemIds: ['item-3'] });
      const ra = await a.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 });
      expect(ra.items.find((i) => i.item_id === 'item-3')?.liked).toBe(true);
      const b = createService({ rows: spread, cache, user: { id: 'user-2', clientId: 'client-2' }, likedItemIds: [] });
      const rb = await b.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 30 });
      expect(b.calls.filter((c) => c === 'list')).toHaveLength(0);
      expect(rb.items.every((i) => i.liked === false)).toBe(true);
    });
  });

  it('shares one candidate snapshot across sorts that fetch the same rows', async () => {
    const cache = fakeCache();
    const s = createService({ rows, cache });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'relevance' });
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(1);
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'fastest' });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'cheapest' });
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(1);
    const keys = [...cache.store.keys()];
    expect(keys).toHaveLength(1);
    expect(keys[0]).toContain(':all:');
  });

  it('keeps deals and top_rated on a separate candidate set because they require businesses that can accept orders', async () => {
    const cache = fakeCache();
    const s = createService({ rows, cache });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'relevance' });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'deals' });
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(2);
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'top_rated' });
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(2);
    const keys = [...cache.store.keys()];
    expect(keys.some((k) => k.includes(':all:'))).toBe(true);
    expect(keys.some((k) => k.includes(':accepting:'))).toBe(true);
  });

  it('serves a stale snapshot immediately and rebuilds it once in the background', async () => {
    const cache = fakeCache();
    const s = createService({ rows, cache });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(1);
    const key = [...cache.store.keys()][0];
    const envelope = JSON.parse(cache.store.get(key)!);
    envelope.freshUntil = Date.now() - 1000;
    envelope.staleUntil = Date.now() + 60_000;
    cache.store.set(key, JSON.stringify(envelope));
    (s.service as any).catalogCandidatesMemory.clear();

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = (s.service as any).buildCatalogCandidateSnapshot.bind(s.service);
    const build = jest
      .spyOn(s.service as any, 'buildCatalogCandidateSnapshot')
      .mockImplementation(async (params: unknown) => {
        await gate;
        return original(params);
      });

    const started = Date.now();
    const stale = await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(stale.items.length).toBeGreaterThan(0);
    expect(build).toHaveBeenCalledTimes(1);

    const second = await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10, sort: 'cheapest' });
    expect(second.items.length).toBeGreaterThan(0);
    expect(build).toHaveBeenCalledTimes(1);

    release();
    await (s.service as any).catalogCandidateRefreshes.get(key);
    const refreshed = JSON.parse(cache.store.get(key)!);
    expect(refreshed.freshUntil).toBeGreaterThan(Date.now());
  });

  it('waits for a rebuild only when the candidate cache is empty', async () => {
    const cache = fakeCache();
    const s = createService({ rows, cache });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    const key = [...cache.store.keys()][0];
    const envelope = JSON.parse(cache.store.get(key)!);
    envelope.freshUntil = Date.now() - 10_000;
    envelope.staleUntil = Date.now() - 1;
    cache.store.set(key, JSON.stringify(envelope));
    (s.service as any).catalogCandidatesMemory.clear();
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    expect(s.calls.filter((c) => c === 'list')).toHaveLength(2);
  });
});

describe('store diversity on Recommended', () => {
  const rows = Array.from({ length: 12 }, (_, i) => {
    const r = listing(i + 1, { createdDay: 20 - i });
    r.business_location.business.id = i < 8 ? 'big' : `b${i}`;
    return r;
  });
  const q: any = { country_code: 'CM', limit: 6, page: 1, discovery: { sort: 'recommended' } };
  const ids = (r: any) => r.items.map((i: any) => i.id);

  it('applies on the direct and shared paths, consistently across pages', async () => {
    const { service, calls } = createService({ rows, cache: fakeCache() });
    const p1 = await service.getInventoryItemsSharedCatalog(q);
    const p2 = await service.getInventoryItemsSharedCatalog({ ...q, page: 2 });
    expect(calls.filter((c) => c === 'list')).toHaveLength(1);
    expect(ids(p1).slice(0, 3)).toEqual(['inv-1', 'inv-2', 'inv-9']);
    expect(p1.total).toBe(12);
    expect([...ids(p1), ...ids(p2)]).toEqual(ids(await service.getInventoryItems({ ...q, limit: 12 })));
    expect(new Set([...ids(p1), ...ids(p2)]).size).toBe(12);
  });

  it('leaves store-scoped lists and other sorts in plain order', async () => {
    const { service } = createService({ rows, cache: fakeCache() });
    const plain = ['inv-1', 'inv-2', 'inv-3'];
    expect(ids(await service.getInventoryItemsSharedCatalog({ ...q, business_name: 'biz' })).slice(0, 3)).toEqual(plain);
    expect(ids(await service.getInventoryItemsSharedCatalog({ ...q, discovery: { sort: 'newest' } })).slice(0, 3)).toEqual(plain);
  });
});

it('ranks a poor primary photo lower on Recommended', async () => {
  const rows = [listing(1, { createdDay: 20 }), listing(2, { createdDay: 19 })];
  const { service } = createService({ rows, cache: fakeCache() });
  (service as any).discoverySignals = { getPhotoQuality: async () => new Map([['item-1', 50]]) };
  const r: any = await service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 5, page: 1, discovery: { sort: 'recommended' } } as any);
  expect(r.items.map((i: any) => i.id)).toEqual(['inv-2', 'inv-1']);
});

describe('catalog fetch page size', () => {
  const listCalls = (hasura: { executeQuery: jest.Mock }) =>
    hasura.executeQuery.mock.calls.filter((call: any[]) =>
      String(call[0]).includes('CatalogInventoryList')
    );

  it('loads a cold catalog in 800-row pages and bounds list images', async () => {
    const rows = Array.from({ length: 30 }, (_, i) => listing(i + 1));
    const cache = fakeCache();
    const s = createService({ rows, cache });
    await s.service.getInventoryItemsSharedCatalog({ country_code: 'CM', limit: 10 });
    const calls = listCalls(s.hasura);
    expect(calls.length).toBe(1);
    expect(calls.every((call: any[]) => call[1]?.limit === 800)).toBe(true);
    expect(String(calls[0][0])).toMatch(/item_images\([^)]*limit:\s*5/);
    expect(String(calls[0][0])).toMatch(/item_variant_images\([^)]*limit:\s*1/);
  });

  it('fills a multi-page catalog with parallel 800-row Hasura pages', async () => {
    const rows = Array.from({ length: 1700 }, (_, i) => listing(i + 1));
    const cache = fakeCache();
    const s = createService({ rows, cache });
    const res = await s.service.getInventoryItemsSharedCatalog({
      country_code: 'CM',
      limit: 10,
    });
    const calls = listCalls(s.hasura);
    expect(calls.map((call: any[]) => call[1]?.offset).sort((a: number, b: number) => a - b)).toEqual([
      0, 800, 1600,
    ]);
    expect(calls.every((call: any[]) => call[1]?.limit === 800)).toBe(true);
    expect(res.total).toBe(1700);
    expect(res.items).toHaveLength(10);
  });
});
