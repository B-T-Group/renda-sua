import { DateTime } from 'luxon';
import {
  type DayName,
  getDayNameForIndex,
  minutesUntilClose,
  nextOpenAt,
  normalizeOperatingHours,
} from './operating-hours.util';

export interface StoreNextChange {
  type: 'opens' | 'closes';
  /** UTC instant of the change. */
  at: string;
  /** Store-local wall time, HH:mm (e.g. "21:00"). */
  local_time: string;
  /** Store-local weekday of the change. */
  day: DayName;
  /** True when the change happens on the store's current local day. */
  is_today: boolean;
}

export interface StoreOpeningStatus {
  /** Null when the store has no usable hours (unknown, not "always open"). */
  is_open_now: boolean | null;
  next_change: StoreNextChange | null;
  timezone: string;
}

function toChange(
  type: 'opens' | 'closes',
  at: DateTime,
  nowLocal: DateTime
): StoreNextChange {
  const weekday = at.weekday === 7 ? 0 : at.weekday;
  return {
    type,
    at: at.toUTC().toISO() ?? at.toUTC().toString(),
    local_time: at.toFormat('HH:mm'),
    day: getDayNameForIndex(weekday),
    is_today: at.hasSame(nowLocal, 'day'),
  };
}

/**
 * Open-now and next change for a store, evaluated in the STORE's time zone
 * (from its country), never the device's. Uses the same hours helpers as the
 * ASAP checkout promise.
 */
export function storeOpeningStatus(
  operatingHours: unknown,
  timezone: string,
  now: Date = new Date()
): StoreOpeningStatus {
  const unknown: StoreOpeningStatus = {
    is_open_now: null,
    next_change: null,
    timezone,
  };
  if (!normalizeOperatingHours(operatingHours)) return unknown;
  const nowLocal = DateTime.fromJSDate(now, { zone: timezone });
  if (!nowLocal.isValid) return unknown;
  const untilClose = minutesUntilClose(operatingHours, now, timezone);
  if (untilClose == null) return unknown;
  if (untilClose > 0) {
    const closes = nowLocal.startOf('minute').plus({ minutes: untilClose });
    return {
      is_open_now: true,
      next_change: toChange('closes', closes, nowLocal),
      timezone,
    };
  }
  const opens = nextOpenAt(operatingHours, now, timezone);
  return {
    is_open_now: false,
    next_change: opens
      ? toChange('opens', DateTime.fromJSDate(opens, { zone: timezone }), nowLocal)
      : null,
    timezone,
  };
}
