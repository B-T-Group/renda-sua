import { describe, expect, it } from 'vitest';
import {
  canAssignOrderTable,
  clientTableLabel,
  normalizeTableInput,
  orderTakesTable,
  showBusinessTableCard,
} from './orderTable';

describe('orderTable', () => {
  it('only eat-in orders without a "no table" answer take a table', () => {
    expect(orderTakesTable({ eat_in: true })).toBe(true);
    expect(orderTakesTable({ eat_in: false })).toBe(false);
    expect(orderTakesTable({ eat_in: true, eat_in_unavailable: true })).toBe(false);
    expect(orderTakesTable(null)).toBe(false);
  });

  it.each(['confirmed', 'preparing', 'ready_for_pickup'])('assignable while %s', (s) => {
    expect(canAssignOrderTable({ eat_in: true, current_status: s })).toBe(true);
  });

  it.each(['pending', 'complete', 'cancelled'])('not assignable while %s', (s) => {
    expect(canAssignOrderTable({ eat_in: true, current_status: s })).toBe(false);
  });

  it('keeps showing a past table read-only on business details', () => {
    expect(
      showBusinessTableCard({ eat_in: true, current_status: 'complete', table_label: 'T4' })
    ).toBe(true);
    expect(showBusinessTableCard({ eat_in: true, current_status: 'complete' })).toBe(false);
    expect(showBusinessTableCard({ eat_in: false, current_status: 'confirmed' })).toBe(false);
  });

  it('shows the client table only on eat-in orders', () => {
    expect(clientTableLabel({ eat_in: true, table_label: ' T4 ' })).toBe('T4');
    expect(clientTableLabel({ eat_in: true, table_label: '' })).toBeNull();
    expect(clientTableLabel({ eat_in: false, table_label: 'T4' })).toBeNull();
  });

  it('normalizes input', () => {
    expect(normalizeTableInput('  Terrasse   2 ')).toBe('Terrasse 2');
    expect(normalizeTableInput('   ')).toBeNull();
    expect(normalizeTableInput(undefined)).toBeNull();
  });
});

describe('tableErrorCopy', () => {
  it('maps backend codes to copy and ignores others', async () => {
    const { tableErrorCopy } = await import('./orderTable');
    expect(tableErrorCopy('TABLE_LABEL_TOO_LONG')?.key).toBe('orders.eatInTable.errors.tooLong');
    expect(tableErrorCopy('TABLE_ORDER_NOT_EDITABLE')?.key).toBe('orders.eatInTable.errors.closed');
    expect(tableErrorCopy('MERCHANT_CLOSED')).toBeNull();
    expect(tableErrorCopy(undefined)).toBeNull();
  });
});
