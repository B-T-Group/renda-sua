import { buildRetuneReport, retuneReport } from './catalog-retune-report';

const rows = (n: number, from = 0): Array<[string, string]> => Array.from({ length: n }, (_, i) => [`i${i + from}`, `t${i + from}`]);
const cands: any[] = rows(400).map(([id, item_id], i) => ({ id, item_id, business_location_id: i < 100 ? 'big' : `s${i % 5}`,
  item: { name: `n${i}` }, business_location: { business: { name: 'B' } } }));

it('summarizes overlap and variety', () => {
  const r = buildRetuneReport(400, rows(400), [...rows(10, 150), ...rows(40)], cands);
  expect(r.top20).toEqual({ size: 20, overlap: 10, moved: 20, before: { stores: 1, largestStore: 20 }, after: { stores: 6, largestStore: 10 } });
  expect(r.top50).toMatchObject({ size: 50, overlap: 40 });
  expect(r.top[0]).toEqual({ rank: 1, was: 151, id: 'i150', name: 'n150', store: 'B' });
  expect(buildRetuneReport(0, [], [], []).top50).toMatchObject({ size: 0, overlap: 0, after: { stores: 0, largestStore: 0 } });
});

it('reads the previous order only until every top item is found', async () => {
  const all = rows(400);
  const index: any = { comparePage: jest.fn(async (a) => ({ total: 400,
    rows: a.sort === 'recommended' ? (a.diversify === false ? rows(50, 120) : rows(50)) : all.slice(a.offset, a.offset + a.limit) })) };
  const target: any = { indexed: async () => ({ args: { country: 'CM' } }) };
  const r = await retuneReport(target, index, cands);
  expect(r.top[0].was).toBe(121);
  expect(index.comparePage).toHaveBeenCalledTimes(5);
  expect(r.diversity!.retuned.top20).toEqual({ before: { stores: 5, largestStore: 4, businesses: 5, largestBusiness: 4 }, after: { stores: 1, largestStore: 20, businesses: 1, largestBusiness: 20 } });
});
