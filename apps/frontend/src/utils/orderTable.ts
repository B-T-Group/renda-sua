/** Mirrors backend `order-table.util.ts`. */
export const ORDER_TABLE_MAX_LENGTH = 40;

const EDITABLE_STATUSES = new Set(['confirmed', 'preparing', 'ready_for_pickup']);

export type OrderTableLike = {
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
  current_status?: string | null;
  table_label?: string | null;
};

/** Eat-in order the kitchen has not refused a table for. */
export function orderTakesTable(order: OrderTableLike | null | undefined): boolean {
  return order?.eat_in === true && order.eat_in_unavailable !== true;
}

/** Business may assign or change the table from order details. */
export function canAssignOrderTable(order: OrderTableLike | null | undefined): boolean {
  return orderTakesTable(order) && EDITABLE_STATUSES.has(order?.current_status ?? '');
}

/** Show the table card on business order details. */
export function showBusinessTableCard(order: OrderTableLike | null | undefined): boolean {
  if (!orderTakesTable(order)) return false;
  return canAssignOrderTable(order) || Boolean(order?.table_label?.trim());
}

/** Table the client should see, or null. */
export function clientTableLabel(order: OrderTableLike | null | undefined): string | null {
  if (order?.eat_in !== true) return null;
  const value = order.table_label?.trim();
  return value ? value : null;
}

/** Trim and collapse spaces the way the backend stores it. Empty → null. */
export function normalizeTableInput(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim().replace(/\s+/g, ' ');
  return value ? value : null;
}

const TABLE_ERRORS: Record<string, { key: string; fallback: string }> = {
  TABLE_LABEL_TOO_LONG: {
    key: 'orders.eatInTable.errors.tooLong',
    fallback: 'Use 40 characters or fewer.',
  },
  TABLE_LABEL_INVALID: {
    key: 'orders.eatInTable.errors.invalid',
    fallback: 'Use plain text on one line.',
  },
  TABLE_NOT_EAT_IN: {
    key: 'orders.eatInTable.errors.notEatIn',
    fallback: 'The customer did not choose to eat in.',
  },
  TABLE_EAT_IN_UNAVAILABLE: {
    key: 'orders.eatInTable.errors.noTable',
    fallback: 'You said there is no table for this order.',
  },
  TABLE_ORDER_NOT_EDITABLE: {
    key: 'orders.eatInTable.errors.closed',
    fallback: 'This order is closed. The table can no longer change.',
  },
};

/** i18n key + fallback for a backend table error code, or null. */
export function tableErrorCopy(
  code: string | null | undefined
): { key: string; fallback: string } | null {
  if (!code) return null;
  return TABLE_ERRORS[code] ?? null;
}
