import { groupOrdersByLocation } from './orderLocationGrouping';

const order = (id: string, locId: string, name: string, city = 'Douala') => ({
  id,
  business_location_id: locId,
  business_location: { id: locId, name, address: { city } },
});

describe('groupOrdersByLocation', () => {
  it('groups by location, keeping first-seen group order and order within groups', () => {
    const rows = groupOrdersByLocation([
      order('o1', 'l1', 'Store A'),
      order('o2', 'l2', 'Store B', 'Yaoundé'),
      order('o3', 'l1', 'Store A'),
    ]);
    expect(rows.map((r) => (r.kind === 'header' ? `H:${r.name}:${r.count}:${r.city}` : r.order.id))).toEqual([
      'H:Store A:2:Douala',
      'o1',
      'o3',
      'H:Store B:1:Yaoundé',
      'o2',
    ]);
  });

  it('falls back to the business name and an empty city', () => {
    const rows = groupOrdersByLocation([
      { id: 'o1', business_location_id: 'l9', business: { name: 'Biz' } },
    ]);
    expect(rows[0]).toMatchObject({ kind: 'header', name: 'Biz', city: '', count: 1 });
  });

  it('returns no rows for no orders', () => {
    expect(groupOrdersByLocation([])).toEqual([]);
  });
});
