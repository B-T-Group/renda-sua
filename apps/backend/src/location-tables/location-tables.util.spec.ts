import {
  bulkTableName,
  expandBulkTables,
  MAX_BULK_TABLES,
  normalizeTableName,
  normalizeTableSeats,
  normalizeTableZone,
  validateReorder,
} from './location-tables.util';

function code(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (e: any) {
    return e.getResponse().error;
  }
}

describe('bulkTableName', () => {
  it.each([
    ['T', 4, 'T4'],
    ['Terrace', 4, 'Terrace 4'],
    ['T-', 4, 'T-4'],
    ['Table ', 4, 'Table 4'],
    ['', 4, '4'],
    ['Étage', 2, 'Étage 2'],
    ['B2', 1, 'B2 1'],
  ])('%p + %p = %p', (prefix, n, name) => {
    expect(bulkTableName(prefix as string, n as number)).toBe(name);
  });
});

describe('expandBulkTables', () => {
  it('expands a range with shared zone and seats', () => {
    expect(expandBulkTables({ prefix: 'T', from: 1, to: 3, zone: ' Terrace ', seats: '4' })).toEqual([
      { name: 'T1', zone: 'Terrace', seats: 4 },
      { name: 'T2', zone: 'Terrace', seats: 4 },
      { name: 'T3', zone: 'Terrace', seats: 4 },
    ]);
  });
  it('accepts numeric strings and a one-table range', () => {
    expect(expandBulkTables({ prefix: 'Table', from: '7', to: '7' })).toEqual([
      { name: 'Table 7', zone: null, seats: null },
    ]);
  });
  it.each([
    [{ from: 3, to: 1 }],
    [{ from: -1, to: 2 }],
    [{ from: 1, to: 10000 }],
    [{ from: 1.5, to: 3 }],
    [{ from: 'a', to: 3 }],
    [{ to: 3 }],
  ])('rejects range %p', (input) => {
    expect(code(() => expandBulkTables(input))).toBe('TABLE_BULK_RANGE_INVALID');
  });
  it(`allows ${MAX_BULK_TABLES} tables and rejects one more`, () => {
    expect(expandBulkTables({ prefix: 'T', from: 1, to: MAX_BULK_TABLES })).toHaveLength(MAX_BULK_TABLES);
    expect(code(() => expandBulkTables({ prefix: 'T', from: 1, to: MAX_BULK_TABLES + 1 }))).toBe(
      'TABLE_BULK_TOO_MANY'
    );
  });
  it('rejects names that would be too long, bad prefixes, bad seats or zones', () => {
    expect(code(() => expandBulkTables({ prefix: 'x'.repeat(39), from: 1, to: 10 }))).toBe(
      'TABLE_NAME_TOO_LONG'
    );
    expect(code(() => expandBulkTables({ prefix: 5, from: 1, to: 2 }))).toBe('TABLE_NAME_INVALID');
    expect(code(() => expandBulkTables({ prefix: 'T', from: 1, to: 2, seats: 0 }))).toBe(
      'TABLE_SEATS_INVALID'
    );
    expect(code(() => expandBulkTables({ prefix: 'T', from: 1, to: 2, zone: 'z'.repeat(31) }))).toBe(
      'TABLE_ZONE_INVALID'
    );
  });
});

describe('normalizers', () => {
  it('names: trimmed, collapsed, 1–40 characters', () => {
    expect(normalizeTableName('  Table \n 5 ')).toBe('Table 5');
    expect(code(() => normalizeTableName('   '))).toBe('TABLE_NAME_REQUIRED');
    expect(code(() => normalizeTableName(undefined))).toBe('TABLE_NAME_REQUIRED');
    expect(normalizeTableName('x'.repeat(40))).toHaveLength(40);
    expect(code(() => normalizeTableName('x'.repeat(41)))).toBe('TABLE_NAME_TOO_LONG');
    expect(code(() => normalizeTableName('T\u00005'))).toBe('TABLE_NAME_INVALID');
  });
  it('zone: empty clears it', () => {
    expect(normalizeTableZone('')).toBeNull();
    expect(normalizeTableZone(null)).toBeNull();
    expect(normalizeTableZone(' Inside ')).toBe('Inside');
  });
  it('seats: whole numbers 1–50, empty clears', () => {
    expect(normalizeTableSeats(null)).toBeNull();
    expect(normalizeTableSeats('')).toBeNull();
    expect(normalizeTableSeats(50)).toBe(50);
    expect(code(() => normalizeTableSeats(51))).toBe('TABLE_SEATS_INVALID');
    expect(code(() => normalizeTableSeats(2.5))).toBe('TABLE_SEATS_INVALID');
  });
});

describe('validateReorder', () => {
  const active = ['a', 'b', 'c'];
  it('returns the new order when every active id is there once', () => {
    expect(validateReorder(['c', 'a', 'b'], active)).toEqual(['c', 'a', 'b']);
  });
  it.each([[['a', 'b']], [['a', 'b', 'b']], [['a', 'b', 'x']], [['a', 'b', 'c', 'd']], ['a,b,c'], [[1, 2, 3]]])(
    'rejects %p',
    (ids) => {
      expect(code(() => validateReorder(ids, active))).toBe('TABLE_REORDER_MISMATCH');
    }
  );
});
