import { describe, expect, it } from 'vitest';
import { groupStockByLocation, rowAvailable, rowIsLow, stockTotals } from './itemStockGroups';

const akwa = { id: 'loc-akwa', name: 'Akwa' };
const bona = { id: 'loc-bona', name: 'Bonapriso' };

function row(id: string, loc: { id: string; name: string }, qty: number, extra: Record<string, unknown> = {}) {
  return { id, business_location_id: loc.id, business_location: loc, quantity: qty, reserved_quantity: 0, is_active: true, ...extra };
}

describe('groupStockByLocation', () => {
  it('returns one entry per location without options', () => {
    const groups = groupStockByLocation({
      business_inventories: [row('a', akwa, 6), row('b', bona, 2, { reorder_point: 3 })],
      item_variants: [],
    });
    expect(groups.map((g) => [g.locationName, g.available, g.options.length])).toEqual([
      ['Akwa', 6, 0],
      ['Bonapriso', 2, 0],
    ]);
    expect(groups[1].lowCount).toBe(1);
  });

  it('folds option rows into their location (they are not extra locations)', () => {
    const groups = groupStockByLocation({
      business_inventories: [
        row('p', akwa, 4),
        row('v1', akwa, 6, { item_variant_id: 'small' }),
        row('v2', akwa, 8, { item_variant_id: 'large', reserved_quantity: 1 }),
      ],
      item_variants: [
        { id: 'large', name: 'Large', sort_order: 2 },
        { id: 'small', name: 'Small', sort_order: 1 },
      ],
    });
    expect(groups).toHaveLength(1);
    expect(groups[0].options.map((o) => [o.variantId, o.name, o.available])).toEqual([
      [null, null, 4],
      ['small', 'Small', 6],
      ['large', 'Large', 7],
    ]);
    expect(groups[0].available).toBe(17);
    expect(groups[0].reserved).toBe(1);
  });

  it('keeps a location with only option rows (older DEV data has no parent row)', () => {
    const groups = groupStockByLocation({
      business_inventories: [row('v1', akwa, 25, { item_variant_id: 'demi' })],
      item_variants: [{ id: 'demi', name: 'Demi' }],
    });
    expect(groups[0].parent).toBeNull();
    expect(groups[0].options[0].row).toBeNull();
    expect(groups[0].available).toBe(25);
  });

  it('ignores inactive options and uses location names passed in', () => {
    const groups = groupStockByLocation(
      {
        business_inventories: [{ id: 'p', business_location_id: 'loc-x', quantity: 3 }],
        item_variants: [{ id: 'old', name: 'Old', is_active: false }],
      },
      { 'loc-x': 'Douala Centre' }
    );
    expect(groups[0].locationName).toBe('Douala Centre');
    expect(groups[0].options).toHaveLength(0);
  });
});

describe('row helpers', () => {
  it('prefers computed available quantity', () => {
    expect(rowAvailable({ id: 'r', quantity: 10, reserved_quantity: 2, computed_available_quantity: 7 })).toBe(7);
    expect(rowAvailable({ id: 'r', quantity: 10, reserved_quantity: 2 })).toBe(8);
    expect(rowAvailable(null)).toBe(0);
  });

  it('flags low stock at or under the reorder point, never at zero or inactive', () => {
    expect(rowIsLow({ id: 'r', quantity: 2, reorder_point: 3 })).toBe(true);
    expect(rowIsLow({ id: 'r', quantity: 0, reorder_point: 3 })).toBe(false);
    expect(rowIsLow({ id: 'r', quantity: 2, is_active: false })).toBe(false);
    expect(rowIsLow({ id: 'r', quantity: 9 })).toBe(false);
  });
});

describe('stockTotals', () => {
  it('counts only active locations', () => {
    const groups = groupStockByLocation({
      business_inventories: [row('a', akwa, 6), row('b', bona, 5, { is_active: false })],
      item_variants: [],
    });
    expect(stockTotals(groups)).toEqual({ available: 6, reserved: 0, locations: 1, lowCount: 0 });
  });
});
