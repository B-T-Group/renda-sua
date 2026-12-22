import { DateTime } from 'luxon';
import { todayWindow } from '../dashboard/dashboard-today.util';

export const SALES_PERIODS = ['today', 'yesterday', '7d', '30d'] as const;
export type SalesPeriod = (typeof SALES_PERIODS)[number];

export const SALES_STATUS_FILTERS = ['all', 'active', 'completed'] as const;
export type SalesStatusFilter = (typeof SALES_STATUS_FILTERS)[number];

/** Completed = the Orders summary "completed" group. */
export const SALES_COMPLETED_STATUSES = ['delivered', 'complete'] as const;

export function parseSalesPeriod(value: unknown): SalesPeriod | null {
  if (value === undefined || value === null || value === '') return 'today';
  return (SALES_PERIODS as readonly string[]).includes(String(value))
    ? (String(value) as SalesPeriod)
    : null;
}

export function parseSalesStatus(value: unknown): SalesStatusFilter | null {
  if (value === undefined || value === null || value === '') return 'all';
  return (SALES_STATUS_FILTERS as readonly string[]).includes(String(value))
    ? (String(value) as SalesStatusFilter)
    : null;
}

export interface SalesWindow {
  startIso: string;
  endIso: string;
  zone: string;
}

/**
 * Calendar window of a sales period in the owner's timezone, as [start, end).
 * "today" is exactly the dashboard todayWindow(), so totals match Home.
 * 7d / 30d are the last 7 / 30 calendar days including today. Day arithmetic
 * is done on the calendar (not in 24 h steps) so DST changes do not shift it.
 */
export function salesPeriodWindow(
  period: SalesPeriod,
  timezone: string | null | undefined,
  now: Date = new Date()
): SalesWindow {
  const today = todayWindow(timezone, now);
  const zone = today.zone;
  const startOfToday = DateTime.fromISO(today.startIso).setZone(zone);
  const endOfToday = DateTime.fromISO(today.endIso).setZone(zone);
  const iso = (d: DateTime) => d.toUTC().toISO() as string;
  switch (period) {
    case 'yesterday': {
      const start = startOfToday.minus({ days: 1 }).startOf('day');
      return {
        startIso: iso(start),
        endIso: iso(startOfToday),
        zone: today.zone,
      };
    }
    case '7d':
      return {
        startIso: iso(startOfToday.minus({ days: 6 }).startOf('day')),
        endIso: iso(endOfToday),
        zone: today.zone,
      };
    case '30d':
      return {
        startIso: iso(startOfToday.minus({ days: 29 }).startOf('day')),
        endIso: iso(endOfToday),
        zone: today.zone,
      };
    case 'today':
    default:
      return {
        startIso: today.startIso,
        endIso: today.endIso,
        zone: today.zone,
      };
  }
}
