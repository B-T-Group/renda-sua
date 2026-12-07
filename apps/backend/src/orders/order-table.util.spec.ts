import {
  assertOrderTakesTable,
  assertTableEditable,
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
