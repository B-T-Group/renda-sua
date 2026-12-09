import { describe, expect, it } from 'vitest';
import type { LocationTable } from '../types/locationTables';
import {
  bulkPreviewText,
  bulkTableName,
  busyOrderNumber,
  checkBulk,
  findTableByName,
  groupTablesByZone,
  locationTableErrorCopy,
  moveTable,
  parseWholeNumber,
  resolveTablePick,
  showZoneFilter,
  tableZones,
} from './locationTables';

function tb(id: string, name: string, sort: number, zone: string | null = null, extra: Partial<LocationTable> = {}): LocationTable {
  return { id, business_location_id: 'L1', name, zone, seats: null, sort_order: sort, ...extra };
}

describe('bulkTableName (mirrors backend)', () => {
  it.each([
    ['T', 4, 'T4'],
    ['Terrace', 4, 'Terrace 4'],
    ['T-', 4, 'T-4'],
    ['Table ', 4, 'Table 4'],
    ['', 4, '4'],
  ])('%s + %d = %s', (prefix, n, name) => {
    expect(bulkTableName(prefix, n)).toBe(name);
  });
});

describe('checkBulk', () => {
  it('lists the names for a valid range', () => {
    expect(checkBulk('T', 1, 4)).toEqual({ ok: true, count: 4, names: ['T1', 'T2', 'T3', 'T4'] });
  });
  it('rejects bad ranges, too many and too long names', () => {
    expect(checkBulk('T', 5, 1)).toEqual({ ok: false, reason: 'range' });
    expect(checkBulk('T', null, 3)).toEqual({ ok: false, reason: 'range' });
    expect(checkBulk('T', 1, 10000)).toEqual({ ok: false, reason: 'range' });
    expect(checkBulk('T', 1, 101)).toEqual({ ok: false, reason: 'tooMany' });
    expect(checkBulk('x'.repeat(39), 1, 10)).toEqual({ ok: false, reason: 'tooLong' });
  });
  it('previews short and long ranges', () => {
    expect(bulkPreviewText(['T1', 'T2', 'T3'])).toBe('T1, T2, T3');
    expect(bulkPreviewText(['T1', 'T2', 'T3', 'T4', 'T5', 'T12'])).toBe('T1, T2 … T12');
  });
  it('parses whole numbers only', () => {
    expect(parseWholeNumber(' 12 ')).toBe(12);
    expect(parseWholeNumber('1.5')).toBeNull();
    expect(parseWholeNumber('')).toBeNull();
  });
});

describe('grouping and zone filter', () => {
  const tables = [
    tb('a', 'T1', 0, 'Inside'),
    tb('b', 'T2', 1, 'terrace'),
    tb('c', 'Bar', 2),
    tb('d', 'T3', 3, 'Terrace'),
  ];
  it('groups by zone (case-insensitive), no-zone first, sort order kept', () => {
    expect(groupTablesByZone(tables).map((g) => [g.zone, g.tables.map((t) => t.name)])).toEqual([
      [null, ['Bar']],
      ['Inside', ['T1']],
      ['terrace', ['T2', 'T3']],
    ]);
    expect(tableZones(tables)).toEqual(['Inside', 'terrace']);
  });
  it('shows zone filters only above 12 tables with 2+ zones', () => {
    const many = Array.from({ length: 13 }, (_, i) => tb(`t${i}`, `T${i}`, i, i % 2 ? 'Inside' : 'Terrace'));
    expect(showZoneFilter(many)).toBe(true);
    expect(showZoneFilter(many.slice(0, 12))).toBe(false);
    expect(showZoneFilter(many.map((t) => ({ ...t, zone: 'Inside' })))).toBe(false);
  });
});

describe('picking a table', () => {
  const t5 = tb('t5', 'Table 5', 0, null, { active_orders: [{ id: 'o1', order_number: '4735', current_status: 'preparing' }] });
  it('finds a table by name ignoring case and spaces', () => {
    expect(findTableByName([t5], '  table   5 ')).toBe(t5);
    expect(findTableByName([t5], 'Table 6')).toBeNull();
    expect(busyOrderNumber(t5)).toBe('4735');
  });
  it('sends table_id for a chip, links typed text that matches, else free text', () => {
    expect(resolveTablePick({ kind: 'table', table: t5 }, '', [t5])).toEqual({ label: 'Table 5', tableId: 't5' });
    expect(resolveTablePick({ kind: 'other', text: 'table 5' }, '', [t5])).toEqual({ label: 'Table 5', tableId: 't5' });
    expect(resolveTablePick({ kind: 'other', text: ' Bar  2 ' }, '', [t5])).toEqual({ label: 'Bar 2', tableId: null });
    expect(resolveTablePick(null, 'T4', [])).toEqual({ label: 'T4', tableId: null });
    expect(resolveTablePick(null, '   ', [])).toBeNull();
  });
});

describe('moveTable', () => {
  const tables = [tb('a', 'A', 0), tb('b', 'B', 1), tb('c', 'C', 2)];
  it('swaps with the neighbour and ignores moves past the ends', () => {
    expect(moveTable(tables, 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveTable(tables, 'c', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('locationTableErrorCopy', () => {
  it('maps backend codes', () => {
    expect(locationTableErrorCopy('TABLE_NAME_TAKEN')?.key).toBe('business.tables.errors.nameTaken');
    expect(locationTableErrorCopy('TABLE_NOT_AT_LOCATION')?.key).toBe('business.tables.errors.notAtLocation');
    expect(locationTableErrorCopy('NOPE')).toBeNull();
  });
});
