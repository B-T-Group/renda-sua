import type { ListItemLike } from './itemListRow';
import {
  itemListPrice,
  itemListStatus,
  itemListStock,
  listFilterCounts,
  matchesListFilter,
  needsAttention,
} from './itemListRow';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'r',
  business_location_id: 'akwa',
  quantity: 20,
  reserved_quantity: 0,
  reorder_point: 5,
  is_active: true,
  ...over,
});
const item = (over: Partial<ListItemLike> & { id?: string } = {}): ListItemLike & { id: string } => ({
  id: 'i',
  name: 'Tote',
  price: 3000,
  moderation_status: 'approved',
  is_active: true,
  business_inventories: [row()] as ListItemLike['business_inventories'],
  ...over,
});

describe('itemListStatus', () => {
  it('maps moderation and visibility to one status', () => {
    expect(itemListStatus(item())).toBe('live');
    expect(itemListStatus(item({ is_active: false }))).toBe('hidden');
    expect(itemListStatus(item({ moderation_status: 'rejected' }))).toBe('needsChanges');
    expect(itemListStatus(item({ moderation_status: 'proposal_pending' }))).toBe('suggestions');
    expect(itemListStatus(item({ moderation_status: 'draft' }))).toBe('draft');
    expect(itemListStatus(item({ moderation_status: 'pending' }))).toBe('review');
    expect(itemListStatus(item({ moderation_status: 'ai_reviewing' }))).toBe('review');
    expect(itemListStatus(item({ moderation_status: null }))).toBe('live');
  });
});

describe('itemListStock', () => {
  it('reports in stock, low and out across active locations', () => {
    expect(itemListStock(item())).toEqual({ kind: 'in', count: 20 });
    expect(itemListStock(item({ business_inventories: [row({ quantity: 3 })] as never }))).toEqual({ kind: 'low', count: 3 });
    // One option running low does not make a well-stocked item "low".
    expect(
      itemListStock(item({ business_inventories: [row({ id: 'a', quantity: 3 }), row({ id: 'b', business_location_id: 'bona', quantity: 16 })] as never }))
    ).toEqual({ kind: 'in', count: 19 });
    expect(itemListStock(item({ business_inventories: [row({ quantity: 2, reserved_quantity: 2 })] as never }))).toEqual({
      kind: 'out',
    });
  });

  it('shows nothing when the item is not at any location, or is cooked food', () => {
    expect(itemListStock(item({ business_inventories: [] }))).toEqual({ kind: 'none' });
    expect(itemListStock(item({ business_inventories: [row({ is_active: false })] as never }))).toEqual({ kind: 'none' });
    expect(itemListStock(item({ is_cooked_food: true }))).toEqual({ kind: 'none' });
    expect(
      itemListStock(item({ item_sub_category: { item_category: { name: 'Restaurant & Cooked Food' } } }))
    ).toEqual({ kind: 'none' });
  });
});

describe('itemListPrice', () => {
  it('says "from" only when options or locations change the price', () => {
    expect(itemListPrice(item())).toEqual({ amount: 3000, from: false });
    expect(
      itemListPrice(item({ item_variants: [{ id: 's', name: 'Small', price: 2500 }] as never }))
    ).toEqual({ amount: 2500, from: true });
    expect(itemListPrice(item({ price: undefined, business_inventories: [] }))).toEqual({ amount: null, from: false });
  });
});

describe('filters', () => {
  const list = [
    item({ id: 'live' }),
    item({ id: 'hidden', is_active: false }),
    item({ id: 'rejected', moderation_status: 'rejected' }),
    item({ id: 'draft', moderation_status: 'draft' }),
    item({ id: 'out', business_inventories: [row({ quantity: 0 })] as never }),
    item({ id: 'review', moderation_status: 'pending' }),
  ];

  it('needs attention: needs changes, suggestions, drafts and live items out of stock', () => {
    expect(list.filter(needsAttention).map((i) => i.id)).toEqual(['rejected', 'draft', 'out']);
    expect(needsAttention(item({ moderation_status: 'proposal_pending' }))).toBe(true);
  });

  it('counts each filter', () => {
    expect(listFilterCounts(list)).toEqual({ all: 6, attention: 3, hidden: 1 });
    expect(list.filter((i) => matchesListFilter(i, 'hidden')).map((i) => i.id)).toEqual(['hidden']);
    expect(list.filter((i) => matchesListFilter(i, 'all'))).toHaveLength(6);
  });
});
