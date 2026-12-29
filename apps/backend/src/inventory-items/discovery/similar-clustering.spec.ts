import { InventoryItemsController } from '../inventory-items.controller';
import { appliesSimilarClustering, clusterPage, clusterSimilarItems } from './similar-clustering';
import { diversifyByStore, diversityKey } from './store-diversity';

let seq = 0;
function it_(id: string, cat: string | null, sub: string | null, store = `store-${seq++}`, qty = 5): any {
  return {
    id,
    computed_available_quantity: qty,
    business_location: { business_id: store },
    item: { item_sub_category: cat || sub ? { name: sub, item_category: cat ? { name: cat } : null } : null },
  };
}
const ids = (items: any[]) => items.map((i) => i.id);
const maxRun = (items: any[]) => {
  let best = 0, run = 0;
  items.forEach((it, i) => {
    run = i && diversityKey(it) === diversityKey(items[i - 1]) ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
};
function rng(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}
function catalog(n: number, stores: number, seed = 7) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const c = Math.floor(r() * 6);
    return it_(`i${i}`, `cat${c}`, `sub${Math.floor(r() * 3)}`, `s${Math.floor(r() * stores)}`);
  });
}

describe('clusterSimilarItems', () => {
  it('groups by subcategory, orders groups by their best item and keeps rank inside', () => {
    const page = [it_('a', 'Food', 'Rice'), it_('b', 'Tech', 'Phones'), it_('c', 'Food', 'Rice'), it_('d', 'Tech', 'Phones'), it_('e', 'Food', 'Rice')];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'c', 'e', 'b', 'd']);
  });

  it('keeps subcategories of one category together', () => {
    const page = [it_('a', 'Food', 'Rice'), it_('b', 'Tech', 'Phones'), it_('c', 'Food', 'Oil'), it_('d', 'Food', 'Rice')];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'd', 'c', 'b']);
  });

  it('falls back to the category, matches duplicate names, and leaves catch-all items alone', () => {
    const page = [it_('a', 'Décor', null), it_('b', 'Other', 'Other'), it_('c', null, null), it_('d', 'decor ', 'Other'), it_('e', 'Other', 'Other'), it_('f', null, null)];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'd', 'b', 'c', 'e', 'f']);
  });

  it('breaks a store run inside the group first', () => {
    const page = [it_('a', 'Food', 'Rice', 'x'), it_('b', 'Food', 'Rice', 'x'), it_('c', 'Food', 'Rice', 'x'), it_('d', 'Food', 'Rice', 'y'), it_('e', 'Tech', 'TV', 'z')];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  it('breaks a store run with the next group when the group has no other store', () => {
    const page = [it_('a', 'Food', 'Rice', 'x'), it_('b', 'Food', 'Rice', 'x'), it_('c', 'Food', 'Rice', 'x'), it_('d', 'Tech', 'TV', 'y'), it_('e', 'Tech', 'TV', 'z')];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'b', 'd', 'e', 'c']);
  });

  it('keeps every item and the clusters when one store dominates the page', () => {
    const page = [it_('a', 'Food', 'Rice', 'x'), it_('b', 'Tech', 'TV', 'x'), it_('c', 'Food', 'Rice', 'x'), it_('d', 'Food', 'Rice', 'x')];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'c', 'd', 'b']);
  });

  it('finds a valid order whenever one exists', () => {
    const valid = (counts: number[], last = -1, run = 0): boolean => {
      if (counts.every((c) => c === 0)) return true;
      return counts.some((c, s) => {
        if (!c || (s === last && run === 2)) return false;
        const next = counts.map((v, j) => (j === s ? v - 1 : v));
        return valid(next, s, s === last ? run + 1 : 1);
      });
    };
    const r = rng(3);
    for (let t = 0; t < 300; t++) {
      const counts = [1 + Math.floor(r() * 6), Math.floor(r() * 4), Math.floor(r() * 3)];
      const page = counts.flatMap((c, s) => Array.from({ length: c }, (_, i) => it_(`${s}-${i}`, `c${Math.floor(r() * 3)}`, 'sub', `s${s}`)));
      page.sort(() => r() - 0.5);
      const out = clusterSimilarItems(page);
      expect(ids(out).sort()).toEqual(ids(page).sort());
      if (valid(counts)) expect(maxRun(out)).toBeLessThanOrEqual(2);
    }
  });

  it('respects the run limit on diversified Recommended pages', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const ranked = diversifyByStore(catalog(200, 12, seed));
      for (let p = 0; p < 4; p++) expect(maxRun(clusterSimilarItems(ranked.slice(p * 50, p * 50 + 50)))).toBeLessThanOrEqual(2);
    }
  });

  it('keeps pages disjoint and stable, and never mutates its input', () => {
    const ranked = catalog(120, 10);
    const before = ids(ranked);
    const pages = [0, 50, 100].map((o) => ranked.slice(o, o + 50));
    const out = pages.map((p) => clusterSimilarItems(Object.freeze([...p]) as any));
    expect(ids(ranked)).toEqual(before);
    out.forEach((p, i) => {
      expect(ids(p).sort()).toEqual(ids(pages[i]).sort());
      expect(ids(clusterSimilarItems(pages[i]))).toEqual(ids(p));
    });
    expect(new Set(ids(out.flat())).size).toBe(120);
  });

  it('keeps sold-out items after in-stock ones', () => {
    const page = [it_('a', 'Food', 'Rice'), it_('b', 'Tech', 'TV'), it_('c', 'Food', 'Rice'), it_('d', 'Food', 'Rice', 'q', 0), it_('e', 'Tech', 'TV', 'r', 0), it_('f', 'Food', 'Rice', 's', 0)];
    expect(ids(clusterSimilarItems(page))).toEqual(['a', 'c', 'b', 'd', 'f', 'e']);
  });
});

describe('appliesSimilarClustering', () => {
  const rec = { discovery: { sort: 'recommended' as const } };
  it('applies to the default unfiltered browse only', () => {
    expect(appliesSimilarClustering({ ...rec, country_code: 'CM', state: 'Littoral', origin_lat: 4, origin_lng: 9, is_active: true, search: ' ' })).toBe(true);
    expect(appliesSimilarClustering({ sort: 'relevance' })).toBe(true);
    expect(appliesSimilarClustering({})).toBe(true);
  });
  it.each(['cheapest', 'fastest', 'deals', 'top_rated'])('skips %s', (sort) => {
    expect(appliesSimilarClustering({ sort } as any)).toBe(false);
  });
  it.each(['newest', 'popular', 'rating', 'relevance'])('skips discovery %s', (sort) => {
    expect(appliesSimilarClustering({ discovery: { sort } } as any)).toBe(false);
  });
  it.each([
    { search: 'rice' }, { category: 'Food' }, { subcategory: 'Rice' }, { brand: 'B' }, { collection: 'c' },
    { min_price: 0 }, { max_price: 10 }, { currency: 'XAF' }, { business_id: 'b' }, { business_location_id: 'l' },
    { business_name: 'n' }, { location_name: 'n' }, { food_only: true }, { export_only: true }, { owner_preview: true },
    { is_active: false }, { similar_item_ids: ['1'] },
  ])('skips %o', (filter) => {
    expect(appliesSimilarClustering({ ...rec, ...filter })).toBe(false);
  });
  it('returns the same page when it does not apply', () => {
    const page: any = { items: catalog(10, 5) };
    expect(clusterPage(page, { sort: 'cheapest' })).toBe(page);
  });
});

describe('GET /inventory-items cluster_similar', () => {
  const page: any = { items: [it_('a', 'Food', 'Rice'), it_('b', 'Tech', 'TV'), it_('c', 'Food', 'Rice')], total: 3, page: 1, limit: 50, totalPages: 1 };
  const setup = (flag: boolean) => {
    const store = new Map<string, unknown>();
    const cache = { getGeneration: async () => 1, getOrCompute: async (k: string, f: () => Promise<unknown>) => { if (!store.has(k)) store.set(k, await f()); return store.get(k); } };
    const service = { getInventoryItemsSharedCatalog: jest.fn(async () => page), shadowCompareCatalog: jest.fn() };
    const controller = new InventoryItemsController(service as any, cache as any, { getUserId: () => 'anonymous' } as any, {} as any, { flagEnabled: async () => flag } as any);
    return { controller, service, store };
  };

  it.each([[true, 'recommended'], [false, 'relevance']])('clusters cached and uncached responses (discovery %s)', async (flag, sort) => {
    const { controller, service, store } = setup(flag as boolean);
    const q = { country_code: 'CM', sort: sort as string, limit: '50' };
    expect(ids((await controller.getInventoryItems({ ...q, cluster_similar: 'true' })).data.items)).toEqual(['a', 'c', 'b']);
    expect(ids(service.shadowCompareCatalog.mock.calls[0][1].items)).toEqual(['a', 'b', 'c']);
    expect(ids((await controller.getInventoryItems(q)).data.items)).toEqual(['a', 'b', 'c']);
    expect(store.size).toBe(1);
    const geo = await controller.getInventoryItems({ ...q, cluster_similar: 'true', origin_lat: '4', origin_lng: '9' });
    expect(ids(geo.data.items)).toEqual(['a', 'c', 'b']);
    expect(geo.data.total).toBe(3);
  });

  it.each(['cheapest', 'fastest', 'deals', 'top_rated', 'newest', 'popular', 'rating'])('leaves %s untouched', async (sort) => {
    const { controller } = setup(true);
    expect((await controller.getInventoryItems({ country_code: 'CM', sort, cluster_similar: 'true' })).data).toBe(page);
  });
});
