import { listingNowMs } from '../rentalDayHoursPicker';

/**
 * Pickup window and return buffer. A booking accepted with the
 * buffers carries frozen pickup_window_hours / pickup_deadline_at / return_buffer_hours;
 * pickup_window_hours null means a legacy booking with the old start and overtime rules.
 * Booking times are listing wall clock written as UTC components; renter_reported_returned_at
 * is a real instant.
 */

const HOUR_MS = 3_600_000;
const FAR_PAST = '2000-01-01T00:00:00.000Z';
const FAR_FUTURE = '2100-01-01T00:00:00.000Z';

export interface ListingBuffers {
  pickupWindowHours: number;
  returnBufferHours: number;
  /** Units out on a started rental, held on every date until the return is confirmed. */
  ongoingUnits: number;
}

export interface BookedWindowRow {
  startAt: string;
  endAt: string;
  blockedEndAt?: string;
  unitsBooked?: number;
}

export interface HourlyRateSource {
  rental_pricing_snapshot?: unknown;
  base_price_per_hour?: number | string | null;
  rental_location_listing?: object | null;
}

export interface BufferBookingFields extends HourlyRateSource {
  end_at?: string | null;
  return_due_at?: string | null;
  pickup_window_hours?: number | null;
  pickup_deadline_at?: string | null;
  return_buffer_hours?: number | null;
  renter_reported_returned_at?: string | null;
}

export type ReturnGraceState = 'due' | 'grace' | 'overdue';

export type ReportedReturnTiming =
  | { kind: 'onTime' }
  | { kind: 'inGrace'; hours: number }
  | { kind: 'pastGrace'; hours: number };

/**
 * Windows the pickers can test with plain overlap: a booking blocks until its buffer ends,
 * a new booking needs its own buffer before the next one starts, and ongoing units are
 * held on every date. If the buffer settings are unknown the server's blocked end is still used.
 */
export function availabilityWindows<T extends BookedWindowRow>(
  windows: T[],
  buffers: ListingBuffers | null | undefined
): BookedWindowRow[] {
  if (!buffers) return windows.map((w) => ({ startAt: w.startAt, endAt: w.blockedEndAt || w.endAt, unitsBooked: w.unitsBooked }));
  const lead = Math.max(0, buffers.returnBufferHours) * HOUR_MS;
  const rows: BookedWindowRow[] = windows.map((w) => ({
    startAt: shiftIso(w.startAt, -lead),
    endAt: w.blockedEndAt || w.endAt,
    unitsBooked: w.unitsBooked,
  }));
  if (buffers.ongoingUnits > 0) {
    rows.push({ startAt: FAR_PAST, endAt: FAR_FUTURE, unitsBooked: buffers.ongoingUnits });
  }
  return rows;
}

/** The card authorization must also cover the return buffer, so the last card end moves earlier. */
export function bufferedCardEnd(latestIso: string | null, buffers: ListingBuffers | null | undefined): string | null {
  if (!latestIso || !buffers?.returnBufferHours) return latestIso;
  return shiftIso(latestIso, -buffers.returnBufferHours * HOUR_MS);
}

export function hasFrozenBuffers(booking: BufferBookingFields | null | undefined): boolean {
  return booking?.pickup_window_hours != null;
}

export function pickupDeadlineOf(booking: BufferBookingFields | null | undefined): string | null {
  return hasFrozenBuffers(booking) ? booking?.pickup_deadline_at ?? null : null;
}

export function returnGraceHours(booking: BufferBookingFields | null | undefined): number {
  if (!hasFrozenBuffers(booking)) return 0;
  return Math.max(0, Number(booking?.return_buffer_hours) || 0);
}

/** End of the no-fee return grace on the listing clock; null without a frozen buffer. */
export function graceEndIso(booking: BufferBookingFields | null | undefined): string | null {
  const hours = returnGraceHours(booking);
  const due = dueMs(booking);
  if (!hours || due == null) return null;
  return new Date(due + hours * HOUR_MS).toISOString();
}

export function returnGraceState(
  booking: BufferBookingFields | null | undefined,
  nowMs: number,
  timeZone?: string | null
): ReturnGraceState | null {
  const due = dueMs(booking);
  if (!hasFrozenBuffers(booking) || due == null) return null;
  const now = listingNowMs(nowMs, timeZone);
  if (now <= due) return 'due';
  return now <= due + returnGraceHours(booking) * HOUR_MS ? 'grace' : 'overdue';
}

/** How the renter's own return report sits against due and the grace end (business view). */
export function reportedReturnTiming(
  booking: BufferBookingFields | null | undefined,
  timeZone?: string | null
): ReportedReturnTiming | null {
  const due = dueMs(booking);
  const reported = Date.parse(String(booking?.renter_reported_returned_at ?? ''));
  if (!hasFrozenBuffers(booking) || due == null || !Number.isFinite(reported)) return null;
  const at = listingNowMs(reported, timeZone);
  if (at <= due) return { kind: 'onTime' };
  const graceEnd = due + returnGraceHours(booking) * HOUR_MS;
  if (at <= graceEnd) return { kind: 'inGrace', hours: returnGraceHours(booking) };
  return { kind: 'pastGrace', hours: Math.ceil((at - graceEnd) / HOUR_MS) };
}

function dueMs(booking: BufferBookingFields | null | undefined): number | null {
  const ms = Date.parse(String(booking?.return_due_at || booking?.end_at || ''));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Late fees are hourly only: a daily-only listing never bills overtime. True when the
 * pricing snapshot or the listing carries an hourly rate; unknown means no fee wording.
 */
export function hasHourlyLateFees(source: HourlyRateSource | null | undefined): boolean {
  const snap = source?.rental_pricing_snapshot as
    | { ratePerHour?: unknown; lines?: Array<{ kind?: string; ratePerHour?: unknown }> }
    | null
    | undefined;
  const line = (snap?.lines ?? []).find((l) => l?.kind === 'hourly');
  if (Number(line?.ratePerHour) > 0 || Number(snap?.ratePerHour) > 0) return true;
  const listing = source?.rental_location_listing as { base_price_per_hour?: number | string | null } | null | undefined;
  return Number(listing?.base_price_per_hour ?? source?.base_price_per_hour) > 0;
}

function shiftIso(iso: string, deltaMs: number): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + deltaMs).toISOString() : iso;
}
