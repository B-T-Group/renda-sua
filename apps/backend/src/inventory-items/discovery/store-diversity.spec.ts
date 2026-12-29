import { appliesStoreDiversity, diversifyByStore, greedyDiverse, DIVERSITY_HORIZON } from './store-diversity';

const list = (spec: string) => [...spec].map((b, i): any => ({ id: `i${i}`, item_id: `t${i}`, business_location_id: `l${i % 2}${b}`,
  computed_available_quantity: 1, business_location: { business_id: b } }));
const keys = (l: any[]) => l.map((i) => i.business_location.business_id).join('');

it('limits runs to 2 and windows to 4, across locations of one business', () => {
  const input = list('a'.repeat(30) + 'bcdefgh'.repeat(10));
  const out = keys(diversifyByStore(input));
  expect(out.slice(0, 3)).toBe('aab');
  const head = out.slice(0, 75);
  expect(head).not.toMatch(/(.)\1\1/);
  for (let i = 0; i + 25 <= head.length; i++) expect([...head.slice(i, i + 25)].filter((c) => c === 'a').length).toBeLessThanOrEqual(4);
});

it('keeps every item, is deterministic and leaves mixed lists alone', () => {
  const input = list('aaabbbcccdde'.repeat(8));
  const out = diversifyByStore(input);
  expect(new Set(out)).toEqual(new Set(input));
  expect(diversifyByStore(input)).toEqual(out);
  const mixed = list('abcdefgh'.repeat(5));
  expect(diversifyByStore(mixed)).toEqual(mixed);
});

it('relaxes instead of dropping when variety runs out', () => {
  expect(greedyDiverse([...'aaaaa'], 5)).toEqual([0, 1, 2, 3, 4]);
  expect(greedyDiverse([...'aaaabbbb'], 8)).toEqual([0, 1, 4, 2, 3, 5, 6, 7]);
  expect(greedyDiverse([], 5)).toEqual([]);
});

it('never moves sold-out items ahead of in-stock ones', () => {
  const input = list('aaaaab').map((x, i) => (i >= 5 ? { ...x, computed_available_quantity: 0 } : x));
  expect(diversifyByStore(input)).toEqual(input);
});

it('re-ranks a bounded prefix of long lists and keeps the rest in score order', () => {
  const input = list('a'.repeat(900) + 'bcdefghi'.repeat(100));
  const out = diversifyByStore(input);
  expect(new Set(out).size).toBe(input.length);
  expect(keys(out.slice(0, 25)).replace(/[^a]/g, '')).toHaveLength(4);
  const tail = out.slice(DIVERSITY_HORIZON).map((x) => Number(x.id.slice(1)));
  expect(tail).toEqual([...tail].sort((a, b) => a - b));
});

it('exempts store-scoped requests', () => {
  expect(appliesStoreDiversity({ category: 'x', country_code: 'CM' })).toBe(true);
  for (const k of ['business_location_id', 'business_id', 'location_name', 'business_name']) expect(appliesStoreDiversity({ [k]: 'x' })).toBe(false);
  expect(appliesStoreDiversity({ food_only: true })).toBe(false);
});
