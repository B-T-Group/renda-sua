import { HttpException, HttpStatus } from '@nestjs/common';

/** Max characters for a free-text table (DB CHECK matches). */
export const ORDER_TABLE_LABEL_MAX_LENGTH = 40;

/**
 * Statuses where the business may assign or change a table after confirm.
 * The customer is still waiting or eating; once the order is complete,
 * cancelled, failed or refunded a table no longer means anything.
 */
export const ORDER_TABLE_EDITABLE_STATUSES = [
  'confirmed',
  'preparing',
  'ready_for_pickup',
] as const;

export type OrderTableOrder = {
  current_status?: string | null;
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
  table_label?: string | null;
};

export type OrderTableErrorCode =
  | 'TABLE_LABEL_TOO_LONG'
  | 'TABLE_LABEL_INVALID'
  | 'TABLE_NOT_EAT_IN'
  | 'TABLE_EAT_IN_UNAVAILABLE'
  | 'TABLE_ORDER_NOT_EDITABLE'
  | 'TABLE_ID_INVALID'
  | 'TABLE_NOT_AT_LOCATION';

const MESSAGES: Record<OrderTableErrorCode, string> = {
  TABLE_LABEL_TOO_LONG: `Table must be ${ORDER_TABLE_LABEL_MAX_LENGTH} characters or fewer.`,
  TABLE_LABEL_INVALID: 'Table must be plain text on one line.',
  TABLE_NOT_EAT_IN: 'A table can only be set when the customer chose to eat in.',
  TABLE_EAT_IN_UNAVAILABLE:
    'You said there is no table for this order, so a table cannot be set.',
  TABLE_ORDER_NOT_EDITABLE:
    'A table can only be set while the order is confirmed, preparing or ready.',
  TABLE_ID_INVALID: 'table_id must be a table id.',
  TABLE_NOT_AT_LOCATION:
    'That table is not an active table of the location this order belongs to.',
};

export function orderTableError(code: OrderTableErrorCode): HttpException {
  return new HttpException(
    { success: false, error: code, message: MESSAGES[code] },
    HttpStatus.BAD_REQUEST
  );
}

/**
 * Normalizes a requested table: trims and collapses whitespace (line breaks
 * become spaces).
 * Returns null for empty input (clear). Throws on too long or control chars.
 */
export function normalizeTableLabel(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw orderTableError('TABLE_LABEL_INVALID');
  const value = raw.trim().replace(/\s+/g, ' ');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    throw orderTableError('TABLE_LABEL_INVALID');
  }
  if (!value) return null;
  if ([...value].length > ORDER_TABLE_LABEL_MAX_LENGTH) {
    throw orderTableError('TABLE_LABEL_TOO_LONG');
  }
  return value;
}

/** Eat-in order the kitchen did not refuse a table for. */
export function assertOrderTakesTable(order: OrderTableOrder): void {
  if (order.eat_in !== true) throw orderTableError('TABLE_NOT_EAT_IN');
  if (order.eat_in_unavailable === true) {
    throw orderTableError('TABLE_EAT_IN_UNAVAILABLE');
  }
}

/** Guards for the later assign/change endpoint. */
export function assertTableEditable(order: OrderTableOrder): void {
  assertOrderTakesTable(order);
  const status = order.current_status ?? '';
  if (!(ORDER_TABLE_EDITABLE_STATUSES as readonly string[]).includes(status)) {
    throw orderTableError('TABLE_ORDER_NOT_EDITABLE');
  }
}

/** True when a (normalized) table should notify the client. */
export function tableChangeNeedsNotify(
  previous: string | null | undefined,
  next: string | null
): boolean {
  if (!next) return false;
  return (previous ?? null) !== next;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * table_id from a confirm or assign request. Absent, null or "" means "not
 * picking a location table" (free text or clear). Anything else must be a uuid.
 */
export function normalizeTableId(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || !UUID_RE.test(raw.trim())) {
    throw orderTableError('TABLE_ID_INVALID');
  }
  return raw.trim().toLowerCase();
}

export type LocationTableRef = {
  id: string;
  business_location_id: string;
  name: string;
  archived_at?: string | null;
};

/** A picked table must be an active table of the order's own location. */
export function assertTableAtOrderLocation(
  table: LocationTableRef | null | undefined,
  orderLocationId: string | null | undefined
): LocationTableRef {
  if (
    !table ||
    !orderLocationId ||
    table.business_location_id !== orderLocationId ||
    table.archived_at
  ) {
    throw orderTableError('TABLE_NOT_AT_LOCATION');
  }
  return table;
}

/** Escapes LIKE wildcards so free text matches a table name literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export type OrderTablePick = { label: string | null; tableId: string | null };
