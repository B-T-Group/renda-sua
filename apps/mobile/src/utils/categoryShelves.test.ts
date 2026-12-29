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

  it('puts items from later pages into moreItems without reshuffling shelves', () => {
    const firstPage = [row('h1', [1, 'Hair']), row('h2', [1, 'Hair']), row('s1', [3, 'Shoes'])];
    const later = [row('s2', [3, 'Shoes']), row('h3', [1, 'Hair'])];
    const { shelves, moreItems } = buildCategoryShelves(firstPage, [...firstPage, ...later]);
    expect(shelves.map((s) => s.name)).toEqual(['Hair']);
    expect(ids(shelves[0].items)).toEqual(['h1', 'h2']);
    expect(ids(moreItems)).toEqual(['s1', 's2', 'h3']);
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
