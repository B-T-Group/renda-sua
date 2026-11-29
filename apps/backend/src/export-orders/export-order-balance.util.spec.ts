import {
  dueBalanceCents,
  hasRecordedBalance,
  recordedBalanceCents,
} from './export-order-balance.util';
import type { ExportOrderRow } from './export-orders.types';

function order(patch: Partial<ExportOrderRow> = {}): ExportOrderRow {
  return {
    id: 'order-1',
    balance_amount: 600,
    payments: [],
    ...patch,
  } as ExportOrderRow;
}

function pay(
  amount: number,
  patch: { allocation?: string; voided_at?: string | null } = {}
) {
  return {
    id: `p-${amount}`,
    amount,
    currency: 'CAD',
    method: 'wire',
    reference: null,
    value_date: '2026-11-29',
    allocation: patch.allocation ?? 'balance',
    receipt_document_id: null,
    voided_at: patch.voided_at ?? null,
    created_at: '2026-11-29T00:00:00.000Z',
  };
}

describe('export-order-balance.util', () => {
  it('ignores voided and non-balance rows when summing', () => {
    const row = order({
      payments: [
        pay(600, { allocation: 'deposit' }),
        pay(100, { voided_at: '2026-11-01T00:00:00.000Z' }),
        pay(250.5),
        pay(349.5),
      ],
    });
    expect(recordedBalanceCents(row)).toBe(60000);
    expect(dueBalanceCents(row)).toBe(60000);
    expect(hasRecordedBalance(row)).toBe(true);
  });

  it('does not treat a click or a short payment as paid', () => {
    expect(hasRecordedBalance(order())).toBe(false);
    expect(hasRecordedBalance(order({ payments: [pay(0.01)] }))).toBe(false);
    expect(hasRecordedBalance(order({ payments: [pay(599.99)] }))).toBe(false);
  });

  it('treats a zero remaining balance as already covered', () => {
    expect(hasRecordedBalance(order({ balance_amount: 0 }))).toBe(true);
    expect(hasRecordedBalance(order({ balance_amount: null }))).toBe(true);
  });
});
