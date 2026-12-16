import type { LocationTable } from '../types/locationTables';

/** Mirrors backend location-tables.util.ts. */
export const TABLE_NAME_MAX_LENGTH = 40;
export const TABLE_ZONE_MAX_LENGTH = 30;
export const TABLE_SEATS_MAX = 50;
export const MAX_BULK_TABLES = 100;
export const MAX_BULK_NUMBER = 9999;
/** Above this many tables the picker shows zone filter chips. */
export const ZONE_FILTER_THRESHOLD = 12;

/**
 * Joins a bulk prefix and a number like the backend: a one-character prefix
 * sticks to the number ("T4"), a longer word gets a space ("Terrace 4"), a
 * prefix ending in a space or dash is kept as typed, no prefix gives "4".
 */
export function bulkTableName(prefix: string, n: number): string {
  const p = prefix.replace(/\s+/g, ' ').replace(/^\s+/, '');
  if (!p) return String(n);
  const needsSpace = [...p].length > 1 && /[\p{L}\p{N}]$/u.test(p);
  return `${p}${needsSpace ? ' ' : ''}${n}`;
}

export type BulkCheck =
  | { ok: true; count: number; names: string[] }
  | { ok: false; reason: 'range' | 'tooMany' | 'tooLong' };

/** Validates prefix + from–to the way the backend will, and lists the names. */
export function checkBulk(prefix: string, from: number | null, to: number | null): BulkCheck {
  if (
    from == null ||
    to == null ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to > MAX_BULK_NUMBER ||
    from > to
  ) {
    return { ok: false, reason: 'range' };
  }
  const count = to - from + 1;
  if (count > MAX_BULK_TABLES) return { ok: false, reason: 'tooMany' };
  const names: string[] = [];
  for (let n = from; n <= to; n += 1) names.push(bulkTableName(prefix, n));
  if (names.some((name) => [...name.trim()].length > TABLE_NAME_MAX_LENGTH)) {
    return { ok: false, reason: 'tooLong' };
  }
  return { ok: true, count, names };
}

/** "T1, T2, T3, T4" or "T1, T2 … T12" for the live preview. */
export function bulkPreviewText(names: string[], max = 4): string {
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max - 2).join(', ')} … ${names[names.length - 1]}`;
}

/** Whole number from a text field, or null. */
export function parseWholeNumber(raw: string): number | null {
  const v = raw.trim();
  if (!/^\d+$/.test(v)) return null;
  return Number(v);
}

export type TableZoneGroup = { zone: string | null; tables: LocationTable[] };

/**
 * Tables grouped by zone, keeping sort order inside each group. Zones come in
 * the order their first table appears; tables without a zone come first.
 */
export function groupTablesByZone(tables: LocationTable[]): TableZoneGroup[] {
  const sorted = [...tables].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  );
  const groups = new Map<string, TableZoneGroup>();
  const noZone: TableZoneGroup = { zone: null, tables: [] };
  for (const table of sorted) {
    const zone = table.zone?.trim() || null;
    if (!zone) {
      noZone.tables.push(table);
      continue;
    }
    const key = zone.toLowerCase();
    const group = groups.get(key) ?? { zone, tables: [] };
    group.tables.push(table);
    groups.set(key, group);
  }
  return [...(noZone.tables.length ? [noZone] : []), ...groups.values()];
}

/** Distinct zones in display order. */
export function tableZones(tables: LocationTable[]): string[] {
  return groupTablesByZone(tables)
    .map((g) => g.zone)
    .filter((z): z is string => !!z);
}

/** Zone filter chips only for long lists that actually have zones. */
export function showZoneFilter(tables: LocationTable[]): boolean {
  return tables.length > ZONE_FILTER_THRESHOLD && tableZones(tables).length > 1;
}

/** Order number of the first open order at this table, or null. */
export function busyOrderNumber(table: LocationTable): string | null {
  return table.active_orders?.[0]?.order_number ?? null;
}

/** An active table with this name (any case), or null. */
export function findTableByName(
  tables: LocationTable[],
  name: string | null | undefined
): LocationTable | null {
  const key = (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!key) return null;
  return tables.find((t) => t.name.toLowerCase() === key) ?? null;
}

/** New ids order after moving one table up or down inside the full list. */
export function moveTable(tables: LocationTable[], tableId: string, delta: -1 | 1): string[] {
  const ids = [...tables]
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((t) => t.id);
  const from = ids.indexOf(tableId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  return ids;
}

const ERRORS: Record<string, { key: string; fallback: string }> = {
  TABLE_NAME_REQUIRED: { key: 'business.tables.errors.nameRequired', fallback: 'Give the table a name.' },
  TABLE_NAME_TOO_LONG: { key: 'business.tables.errors.nameTooLong', fallback: 'Use 40 characters or fewer.' },
  TABLE_NAME_INVALID: { key: 'business.tables.errors.nameInvalid', fallback: 'Use plain text on one line.' },
  TABLE_NAME_TAKEN: { key: 'business.tables.errors.nameTaken', fallback: 'You already have a table with that name.' },
  TABLE_ZONE_INVALID: { key: 'business.tables.errors.zoneInvalid', fallback: 'Zones are 30 characters or fewer.' },
  TABLE_SEATS_INVALID: { key: 'business.tables.errors.seatsInvalid', fallback: 'Seats go from 1 to 50.' },
  TABLE_BULK_RANGE_INVALID: { key: 'business.tables.errors.range', fallback: 'Check the numbers: "From" can’t be bigger than "To".' },
  TABLE_BULK_TOO_MANY: { key: 'business.tables.errors.tooMany', fallback: 'Add up to 100 tables at a time.' },
  TABLE_LIMIT_REACHED: { key: 'business.tables.errors.limit', fallback: 'A location can have up to 200 tables.' },
  TABLE_NOT_FOUND: { key: 'business.tables.errors.notFound', fallback: 'This table was removed. Pull to refresh.' },
  TABLE_REORDER_MISMATCH: { key: 'business.tables.errors.reorder', fallback: 'The list changed. Pull to refresh and try again.' },
  TABLE_NOT_AT_LOCATION: { key: 'business.tables.errors.notAtLocation', fallback: 'That table is no longer in this location’s list. Pick another.' },
  TABLE_ID_INVALID: { key: 'business.tables.errors.notAtLocation', fallback: 'That table is no longer in this location’s list. Pick another.' },
};

/** i18n key + fallback for a backend TABLE_* code, or null. */
export function locationTableErrorCopy(
  code: string | null | undefined
): { key: string; fallback: string } | null {
  return code ? (ERRORS[code] ?? null) : null;
}

export type TablePick =
  | { kind: 'table'; table: LocationTable }
  | { kind: 'other'; text: string }
  | null;

/**
 * Label + table_id to send, from a picked chip, typed "Other…" text, or the
 * plain field when the location has no tables. Typed text that matches a
 * table name links that table.
 */
export function resolveTablePick(
  pick: TablePick,
  freeText: string,
  tables: LocationTable[]
): { label: string; tableId: string | null } | null {
  if (pick?.kind === 'table') return { label: pick.table.name, tableId: pick.table.id };
  const raw = pick?.kind === 'other' ? pick.text : freeText;
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  const match = findTableByName(tables, text);
  return match ? { label: match.name, tableId: match.id } : { label: text, tableId: null };
}
