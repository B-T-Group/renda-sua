import { HttpException, HttpStatus } from '@nestjs/common';

/** Same limit as orders.table_label (the name is copied there). */
export const TABLE_NAME_MAX_LENGTH = 40;
export const TABLE_ZONE_MAX_LENGTH = 30;
export const TABLE_SEATS_MIN = 1;
export const TABLE_SEATS_MAX = 50;
/** Active tables one location may have. */
export const MAX_TABLES_PER_LOCATION = 200;
/** Tables one bulk call may create. */
export const MAX_BULK_TABLES = 100;
/** Highest number a bulk range may reach. */
export const MAX_BULK_NUMBER = 9999;

/** Order statuses where a table counts as in use (busy marks). */
export const TABLE_IN_USE_STATUSES = [
  'confirmed',
  'preparing',
  'ready_for_pickup',
] as const;

export type LocationTableErrorCode =
  | 'TABLE_NAME_REQUIRED'
  | 'TABLE_NAME_TOO_LONG'
  | 'TABLE_NAME_INVALID'
  | 'TABLE_NAME_TAKEN'
  | 'TABLE_ZONE_INVALID'
  | 'TABLE_SEATS_INVALID'
  | 'TABLE_BULK_RANGE_INVALID'
  | 'TABLE_BULK_TOO_MANY'
  | 'TABLE_LIMIT_REACHED'
  | 'TABLE_NOT_FOUND'
  | 'TABLE_REORDER_MISMATCH';

const MESSAGES: Record<LocationTableErrorCode, string> = {
  TABLE_NAME_REQUIRED: 'Give the table a name.',
  TABLE_NAME_TOO_LONG: `Table names must be ${TABLE_NAME_MAX_LENGTH} characters or fewer.`,
  TABLE_NAME_INVALID: 'Table names must be plain text on one line.',
  TABLE_NAME_TAKEN: 'This location already has a table with that name.',
  TABLE_ZONE_INVALID: `Zones must be plain text, ${TABLE_ZONE_MAX_LENGTH} characters or fewer.`,
  TABLE_SEATS_INVALID: `Seats must be a whole number from ${TABLE_SEATS_MIN} to ${TABLE_SEATS_MAX}.`,
  TABLE_BULK_RANGE_INVALID: `Use whole numbers from 0 to ${MAX_BULK_NUMBER}, with "from" no bigger than "to".`,
  TABLE_BULK_TOO_MANY: `Add at most ${MAX_BULK_TABLES} tables at a time.`,
  TABLE_LIMIT_REACHED: `A location can have at most ${MAX_TABLES_PER_LOCATION} tables.`,
  TABLE_NOT_FOUND: 'Table not found at this location.',
  TABLE_REORDER_MISMATCH: 'Send every active table of this location exactly once.',
};

const STATUS: Partial<Record<LocationTableErrorCode, HttpStatus>> = {
  TABLE_NAME_TAKEN: HttpStatus.CONFLICT,
  TABLE_NOT_FOUND: HttpStatus.NOT_FOUND,
};

export function locationTableError(code: LocationTableErrorCode): HttpException {
  return new HttpException(
    { success: false, error: code, message: MESSAGES[code] },
    STATUS[code] ?? HttpStatus.BAD_REQUEST
  );
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Trims and collapses whitespace (line breaks and tabs become spaces). */
function cleanText(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Trims and collapses whitespace. Required, 1–40 characters, no control characters. */
export function normalizeTableName(raw: unknown): string {
  if (typeof raw !== 'string') throw locationTableError('TABLE_NAME_REQUIRED');
  const value = cleanText(raw);
  if (CONTROL.test(value)) throw locationTableError('TABLE_NAME_INVALID');
  if (!value) throw locationTableError('TABLE_NAME_REQUIRED');
  if ([...value].length > TABLE_NAME_MAX_LENGTH) {
    throw locationTableError('TABLE_NAME_TOO_LONG');
  }
  return value;
}

/** Optional zone ("Inside", "Terrace"). Empty or null clears it. */
export function normalizeTableZone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw locationTableError('TABLE_ZONE_INVALID');
  const value = cleanText(raw);
  if (CONTROL.test(value)) throw locationTableError('TABLE_ZONE_INVALID');
  if (!value) return null;
  if ([...value].length > TABLE_ZONE_MAX_LENGTH) {
    throw locationTableError('TABLE_ZONE_INVALID');
  }
  return value;
}

/** Optional seats, 1–50. Null clears it. */
export function normalizeTableSeats(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (
    typeof n !== 'number' ||
    !Number.isInteger(n) ||
    n < TABLE_SEATS_MIN ||
    n > TABLE_SEATS_MAX
  ) {
    throw locationTableError('TABLE_SEATS_INVALID');
  }
  return n;
}

function toWholeNumber(raw: unknown): number | null {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isInteger(n) ? n : null;
}

/**
 * Joins a bulk prefix and a number. A one-character prefix sticks to the
 * number ("T" + 4 = "T4"); a longer word gets a space ("Terrace" + 4 =
 * "Terrace 4"); a prefix that already ends in a space, dash or similar is
 * kept as typed ("T-" + 4 = "T-4"). No prefix gives "4".
 */
export function bulkTableName(prefix: string, n: number): string {
  if (!prefix) return String(n);
  const needsSpace = [...prefix].length > 1 && /[\p{L}\p{N}]$/u.test(prefix);
  return `${prefix}${needsSpace ? ' ' : ''}${n}`;
}

export type BulkTablesInput = {
  prefix?: unknown;
  from?: unknown;
  to?: unknown;
  zone?: unknown;
  seats?: unknown;
};

export type NewTable = { name: string; zone: string | null; seats: number | null };

/** Expands prefix + from–to into table rows (validated, in order, no duplicates). */
export function expandBulkTables(input: BulkTablesInput): NewTable[] {
  const rawPrefix = input.prefix ?? '';
  if (typeof rawPrefix !== 'string') throw locationTableError('TABLE_NAME_INVALID');
  const prefix = rawPrefix.replace(/\s+/g, ' ').trimStart();
  if (CONTROL.test(prefix)) throw locationTableError('TABLE_NAME_INVALID');
  const from = toWholeNumber(input.from);
  const to = toWholeNumber(input.to);
  if (
    from === null ||
    to === null ||
    from < 0 ||
    to > MAX_BULK_NUMBER ||
    from > to
  ) {
    throw locationTableError('TABLE_BULK_RANGE_INVALID');
  }
  if (to - from + 1 > MAX_BULK_TABLES) {
    throw locationTableError('TABLE_BULK_TOO_MANY');
  }
  const zone = normalizeTableZone(input.zone);
  const seats = normalizeTableSeats(input.seats);
  const out: NewTable[] = [];
  for (let n = from; n <= to; n += 1) {
    out.push({ name: normalizeTableName(bulkTableName(prefix, n)), zone, seats });
  }
  return out;
}

/** Lower-case key used by the unique index (business_location_id, lower(name)). */
export function tableNameKey(name: string): string {
  return name.toLowerCase();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * Validates a reorder request: every active table id exactly once.
 * Returns the ids in the requested order.
 */
export function validateReorder(requested: unknown, activeIds: string[]): string[] {
  if (!Array.isArray(requested)) throw locationTableError('TABLE_REORDER_MISMATCH');
  const ids = requested.filter((x): x is string => typeof x === 'string');
  const unique = new Set(ids);
  const active = new Set(activeIds);
  if (
    ids.length !== requested.length ||
    unique.size !== ids.length ||
    unique.size !== active.size ||
    ids.some((id) => !active.has(id))
  ) {
    throw locationTableError('TABLE_REORDER_MISMATCH');
  }
  return ids;
}
