import {
  assertOrderTakesTable,
  assertTableAtOrderLocation,
  assertTableEditable,
  escapeLike,
  normalizeTableId,
  normalizeTableLabel,
  tableChangeNeedsNotify,
} from './order-table.util';

function code(fn: () => unknown): string | undefined {
  try {
    fn();
    return undefined;
  } catch (e: any) {
    return e.getResponse?.().error;
  }
}

describe('normalizeTableLabel', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeTableLabel('  Table   4 ')).toBe('Table 4');
    expect(normalizeTableLabel('Terrasse\n2')).toBe('Terrasse 2');
  });
  it('treats empty / missing as clear', () => {
    expect(normalizeTableLabel('   ')).toBeNull();
    expect(normalizeTableLabel(undefined)).toBeNull();
    expect(normalizeTableLabel(null)).toBeNull();
  });
  it('allows 40 characters and rejects 41', () => {
    expect(normalizeTableLabel('a'.repeat(40))).toHaveLength(40);
    expect(code(() => normalizeTableLabel('a'.repeat(41)))).toBe('TABLE_LABEL_TOO_LONG');
  });
  it('counts accented and emoji characters once', () => {
    expect(normalizeTableLabel('é'.repeat(40))).toHaveLength(40);
  });
  it('rejects non-strings and control characters', () => {
    expect(code(() => normalizeTableLabel(4))).toBe('TABLE_LABEL_INVALID');
    expect(code(() => normalizeTableLabel('T\u00004'))).toBe('TABLE_LABEL_INVALID');
  });
});

describe('table guards', () => {
  it('needs an eat-in order the kitchen did not refuse', () => {
    expect(code(() => assertOrderTakesTable({ eat_in: false }))).toBe('TABLE_NOT_EAT_IN');
    expect(
      code(() => assertOrderTakesTable({ eat_in: true, eat_in_unavailable: true }))
    ).toBe('TABLE_EAT_IN_UNAVAILABLE');
    expect(code(() => assertOrderTakesTable({ eat_in: true }))).toBeUndefined();
  });
  it.each(['confirmed', 'preparing', 'ready_for_pickup'])('allows %s', (s) => {
    expect(code(() => assertTableEditable({ eat_in: true, current_status: s }))).toBeUndefined();
  });
  it.each(['pending', 'complete', 'cancelled', 'failed', 'refunded'])('blocks %s', (s) => {
    expect(code(() => assertTableEditable({ eat_in: true, current_status: s }))).toBe(
      'TABLE_ORDER_NOT_EDITABLE'
    );
  });
});

describe('tableChangeNeedsNotify', () => {
  it('notifies on new or changed tables only', () => {
    expect(tableChangeNeedsNotify(null, 'T4')).toBe(true);
    expect(tableChangeNeedsNotify('T4', 'T5')).toBe(true);
    expect(tableChangeNeedsNotify('T4', 'T4')).toBe(false);
    expect(tableChangeNeedsNotify('T4', null)).toBe(false);
  });
});

describe('normalizeTableId', () => {
  const id = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAA5';
  it('treats empty / missing as "no table picked"', () => {
    expect(normalizeTableId(undefined)).toBeNull();
    expect(normalizeTableId(null)).toBeNull();
    expect(normalizeTableId('')).toBeNull();
  });
  it('lower-cases a uuid', () => {
    expect(normalizeTableId(` ${id} `)).toBe(id.toLowerCase());
  });
  it.each([['T5'], [5], [{}], ['aaaaaaaa-aaaa-4aaa-8aaa']])('rejects %p', (raw) => {
    expect(() => normalizeTableId(raw)).toThrow(expect.objectContaining({ status: 400 }));
    try {
      normalizeTableId(raw);
    } catch (e: any) {
      expect(e.getResponse().error).toBe('TABLE_ID_INVALID');
    }
  });
});

describe('assertTableAtOrderLocation', () => {
  const table = { id: 't', business_location_id: 'L1', name: 'T5', archived_at: null };
  const code = (fn: () => unknown) => {
    try {
      fn();
      return null;
    } catch (e: any) {
      return e.getResponse().error;
    }
  };
  it('accepts an active table of the same location', () => {
    expect(assertTableAtOrderLocation(table, 'L1')).toBe(table);
  });
  it('rejects another location, archived, missing table or missing location', () => {
    expect(code(() => assertTableAtOrderLocation(table, 'L2'))).toBe('TABLE_NOT_AT_LOCATION');
    expect(code(() => assertTableAtOrderLocation({ ...table, archived_at: 'x' }, 'L1'))).toBe(
      'TABLE_NOT_AT_LOCATION'
    );
    expect(code(() => assertTableAtOrderLocation(null, 'L1'))).toBe('TABLE_NOT_AT_LOCATION');
    expect(code(() => assertTableAtOrderLocation(table, null))).toBe('TABLE_NOT_AT_LOCATION');
  });
});

describe('escapeLike', () => {
  it('escapes %, _ and backslash', () => {
    expect(escapeLike('T_5%\\')).toBe('T\\_5\\%\\\\');
    expect(escapeLike('Table 5')).toBe('Table 5');
  });
});
