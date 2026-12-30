import { DateTime } from 'luxon';
import {
  DEFAULT_USER_TIMEZONE,
  isValidIanaTimezone,
} from '../users/user-timezone.util';

/**
 * Hasura numeric aggregates arrive as numbers, numeric strings, or null.
 * A missing or non-numeric value is 0 so a dashboard never renders NaN.
 */
export function finiteAggregate(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** [start, end) of the business owner's calendar day, as ISO instants. */
export function todayWindow(
  timezone: string | null | undefined,
  now: Date = new Date()
): { startIso: string; endIso: string; zone: string } {
  const zone =
    timezone && isValidIanaTimezone(timezone)
      ? timezone.trim()
      : DEFAULT_USER_TIMEZONE;
  const start = DateTime.fromJSDate(now).setZone(zone).startOf('day');
  const end = start.plus({ days: 1 });
  return {
    startIso: start.toUTC().toISO() as string,
    endIso: end.toUTC().toISO() as string,
    zone,
  };
}

/**
 * Orders that never became a sale: unpaid, cancelled, failed, or fully
 * refunded. Excluded from "Today" sales and order counts.
 */
export const NON_SALE_ORDER_STATUSES = [
  'pending_payment',
  'cancelled',
  'failed',
  'refunded',
  'refund_approved_full',
] as const;

/** Bookings whose hand-over (start) can still happen today. */
export const HANDOVER_BOOKING_STATUSES = ['confirmed', 'reserved'] as const;

/** Bookings whose return (end) can still happen today. */
export const RETURN_BOOKING_STATUSES = ['active', 'awaiting_return'] as const;

/** Number of calendar days in the "last 7 days" window, today included. */
export const LAST_7_DAYS = 7;

/**
 * [start, end) of the last 7 calendar days including today, in the owner's
 * time zone. Same window as the Orders screen "7 days" period
 * (salesPeriodWindow('7d')), so Home and Orders show the same totals.
 */
export function last7DaysWindow(
  timezone: string | null | undefined,
  now: Date = new Date()
): { startIso: string; endIso: string; todayStartIso: string; zone: string } {
  const today = todayWindow(timezone, now);
  const start = DateTime.fromISO(today.startIso)
    .setZone(today.zone)
    .minus({ days: LAST_7_DAYS - 1 })
    .startOf('day');
  return {
    startIso: start.toUTC().toISO() as string,
    endIso: today.endIso,
    todayStartIso: today.startIso,
    zone: today.zone,
  };
}
