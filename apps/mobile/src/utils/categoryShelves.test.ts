import { describe, expect, it } from 'vitest';
import { buildCategoryShelves, shelfCategoryOf } from './categoryShelves';

type Row = {
  id: string;
  item: { item_sub_category?: { item_category?: { id: number; name: string } | null } | null };
};

const row = (id: string, cat?: [number, string]): Row => ({
  id,
  item: { item_sub_category: cat ? { item_category: { id: cat[0], name: cat[1] } } : null },
});

const ids = (rows: Row[]) => rows.map((r) => r.id);

describe('buildCategoryShelves', () => {
  it('groups by category, orders shelves by best-ranked item, keeps rank order inside a shelf', () => {
    const items = [
      row('h1', [1, 'Hair']),
      row('c1', [2, 'Electronics']),
      row('h2', [1, 'Hair']),
      row('c2', [2, 'Electronics']),
      row('h3', [1, 'Hair']),
    ];
    const { shelves, moreItems } = buildCategoryShelves(items, items);
    expect(shelves.map((s) => s.name)).toEqual(['Hair', 'Electronics']);
    expect(ids(shelves[0].items)).toEqual(['h1', 'h2', 'h3']);
    expect(ids(shelves[1].items)).toEqual(['c1', 'c2']);
    expect(moreItems).toEqual([]);
  });

  it('sends singletons and uncategorized items to moreItems in rank order', () => {
    const items = [
      row('x1'),
      row('h1', [1, 'Hair']),
      row('s1', [3, 'Shoes']),
      row('h2', [1, 'Hair']),
    ];
    const { shelves, moreItems } = buildCategoryShelves(items, items);
    expect(shelves.map((s) => s.name)).toEqual(['Hair']);
    expect(ids(moreItems)).toEqual(['x1', 's1']);
  });

  it('caps a shelf and keeps overflow discoverable in moreItems', () => {
    const items = Array.from({ length: 11 }, (_, i) => row(`h${i}`, [1, 'Hair']));
    const { shelves, moreItems } = buildCategoryShelves(items, items);
    expect(shelves[0].items).toHaveLength(8);
    expect(shelves[0].loadedCount).toBe(11);
    expect(ids(moreItems)).toEqual(['h8', 'h9', 'h10']);
  });

  it('tops up existing shelves from later pages without adding or reordering shelves', () => {
    const firstPage = [
      row('h1', [1, 'Hair']),
      row('c1', [2, 'Electronics']),
      row('h2', [1, 'Hair']),
      row('c2', [2, 'Electronics']),
      row('s1', [3, 'Shoes']),
    ];
    const later = [
      row('s2', [3, 'Shoes']),
      row('c3', [2, 'Electronics']),
      row('x1'),
      row('h3', [1, 'Hair']),
      row('s3', [3, 'Shoes']),
      row('n1', [4, 'Books']),
      row('n2', [4, 'Books']),
    ];
    const { shelves, moreItems } = buildCategoryShelves(firstPage, [...firstPage, ...later]);
    expect(shelves.map((s) => s.name)).toEqual(['Hair', 'Electronics']);
    expect(ids(shelves[0].items)).toEqual(['h1', 'h2', 'h3']);
    expect(ids(shelves[1].items)).toEqual(['c1', 'c2', 'c3']);
    // A single first-page item never becomes a shelf on a later page.
    expect(ids(moreItems)).toEqual(['s1', 's2', 'x1', 's3', 'n1', 'n2']);
  });

  it('fills shelves up to eight cards across pages and puts overflow in moreItems', () => {
    const firstPage = [
      ...Array.from({ length: 6 }, (_, i) => row(`h${i + 1}`, [1, 'Hair'])),
      ...Array.from({ length: 9 }, (_, i) => row(`c${i + 1}`, [2, 'Electronics'])),
    ];
    const secondPage = [row('h7', [1, 'Hair']), row('c10', [2, 'Electronics'])];
    const thirdPage = [row('h8', [1, 'Hair']), row('h9', [1, 'Hair']), row('h10', [1, 'Hair'])];
    const all = [...firstPage, ...secondPage, ...thirdPage];
    const { shelves, moreItems } = buildCategoryShelves(firstPage, all);
    expect(ids(shelves[0].items)).toEqual(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8']);
    expect(shelves[0].loadedCount).toBe(10);
    expect(ids(shelves[1].items)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']);
    expect(ids(moreItems)).toEqual(['c9', 'c10', 'h9', 'h10']);
  });

  it('shows every inventory item once across shelves and moreItems', () => {
    const h1 = row('h1', [1, 'Hair']);
    const h2 = row('h2', [1, 'Hair']);
    const s1 = row('s1', [3, 'Shoes']);
    const x1 = row('x1');
    const firstPage = [h1, h2, { ...h1 }, s1, x1];
    const h3 = row('h3', [1, 'Hair']);
    const later = [
      { ...h1 },
      { ...s1 },
      { ...x1 },
      h2,
      h3,
      { ...h3 },
      row('s2', [3, 'Shoes']),
      row('s2', [3, 'Shoes']),
    ];
    const { shelves, moreItems } = buildCategoryShelves(firstPage, [...firstPage, ...later]);
    expect(shelves.map((s) => s.name)).toEqual(['Hair']);
    expect(ids(shelves[0].items)).toEqual(['h1', 'h2', 'h3']);
    expect(shelves[0].loadedCount).toBe(3);
    expect(ids(moreItems)).toEqual(['s1', 'x1', 's2']);
    const displayed = [...shelves.flatMap((s) => ids(s.items)), ...ids(moreItems)];
    expect(new Set(displayed).size).toBe(displayed.length);
  });

  it('returns no shelves when nothing groups', () => {
    const items = [row('a', [1, 'A']), row('b', [2, 'B'])];
    expect(buildCategoryShelves(items, items).shelves).toEqual([]);
    expect(ids(buildCategoryShelves(items, items).moreItems)).toEqual(['a', 'b']);
  });

  it('reads the category from the inventory payload', () => {
    expect(shelfCategoryOf(row('a', [7, ' Hair ']))).toEqual({ key: 'id:7', name: 'Hair' });
    expect(shelfCategoryOf(row('b'))).toBeNull();
  });
});
