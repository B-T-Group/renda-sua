import type { ExportOrderRow } from './export-orders.types';

function cents(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function recordedBalanceCents(order: ExportOrderRow): number {
  return (order.payments ?? [])
    .filter((p) => !p.voided_at && p.allocation === 'balance')
    .reduce((sum, p) => sum + cents(p.amount), 0);
}

export function dueBalanceCents(order: ExportOrderRow): number {
  const due = cents(order.balance_amount);
  return due > 0 ? due : 0;
}

/** True when recorded non-voided balance payments cover the remaining amount. */
export function hasRecordedBalance(order: ExportOrderRow): boolean {
  return recordedBalanceCents(order) >= dueBalanceCents(order);
}
