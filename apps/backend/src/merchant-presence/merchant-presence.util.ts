import { DateTime } from 'luxon';
import { DEFAULT_USER_TIMEZONE } from '../users/user-timezone.util';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const PRESENCE_ONLINE_MS = 5 * MINUTE;
export const PRESENCE_RECENT_MS = 30 * MINUTE;
export const PRESENCE_HIDE_MS = 7 * DAY;
export const PRESENCE_WRITE_INTERVAL_MS = MINUTE;

export const PRESENCE_DELAY_NOTE_DAYS_KEY = 'merchant_presence_delay_note_days';
export const DEFAULT_PRESENCE_DELAY_NOTE_DAYS = 3;
export const MIN_PRESENCE_DELAY_NOTE_DAYS = 1;
export const MAX_PRESENCE_DELAY_NOTE_DAYS = 90;

export interface MerchantPresenceRow {
  business_id: string;
  business_location_id: string | null;
  last_active_at: string | null;
  hidden: boolean;
}

export type MerchantPresenceState = 'online' | 'recent' | 'offline';
export type MerchantPresenceUnit = 'now' | 'minutes' | 'hours' | 'yesterday' | 'days';

/** Buyer-facing presence. Coarse buckets only, never a timestamp. */
export interface MerchantPresence {
  state: MerchantPresenceState;
  last_active: { unit: MerchantPresenceUnit; value: number | null };
}

/**
 * `may_delay_confirmation` sits beside `presence` so the note survives when
 * presence itself is hidden after 7 days.
 */
export interface StorePresenceFields {
  presence: MerchantPresence | null;
  may_delay_confirmation: boolean;
}

export const NO_PRESENCE: StorePresenceFields = {
  presence: null,
  may_delay_confirmation: false,
};

export function resolveDelayNoteDays(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') {
    return DEFAULT_PRESENCE_DELAY_NOTE_DAYS;
  }
  const days = Number(raw);
  return Number.isFinite(days) &&
    days >= MIN_PRESENCE_DELAY_NOTE_DAYS &&
    days <= MAX_PRESENCE_DELAY_NOTE_DAYS
    ? days
    : DEFAULT_PRESENCE_DELAY_NOTE_DAYS;
}

/** Latest activity for one store: the business-wide row or that location's row. */
export function effectiveLastActive(
  rows: MerchantPresenceRow[],
  businessId: string,
  locationId: string | null | undefined
): number | null {
  let latest: number | null = null;
  for (const row of rows) {
    if (row.business_id !== businessId) continue;
    if (!row.business_location_id && row.hidden) return null;
    if (row.business_location_id && row.business_location_id !== locationId) continue;
    if (!row.last_active_at) continue;
    const at = Date.parse(row.last_active_at);
    if (Number.isFinite(at) && (latest === null || at > latest)) latest = at;
  }
  return latest;
}

function calendarDaysBetween(from: number, to: number, timezone?: string | null): number {
  const day = (ms: number) => {
    let dt = DateTime.fromMillis(ms, { zone: timezone || DEFAULT_USER_TIMEZONE });
    if (!dt.isValid) dt = DateTime.fromMillis(ms, { zone: DEFAULT_USER_TIMEZONE });
    return Date.UTC(dt.year, dt.month - 1, dt.day);
  };
  return Math.round((day(to) - day(from)) / DAY);
}

export function presenceForAge(
  lastActive: number,
  now: number,
  timezone?: string | null
): MerchantPresence | null {
  const age = Math.max(0, now - lastActive);
  if (age >= PRESENCE_HIDE_MS) return null;
  if (age < PRESENCE_ONLINE_MS) {
    return { state: 'online', last_active: { unit: 'now', value: null } };
  }
  const minutes = Math.floor(age / MINUTE);
  if (age < PRESENCE_RECENT_MS) {
    return {
      state: 'recent',
      last_active: { unit: 'minutes', value: Math.floor(minutes / 5) * 5 },
    };
  }
  if (age < HOUR) {
    return {
      state: 'offline',
      last_active: { unit: 'minutes', value: Math.floor(minutes / 15) * 15 },
    };
  }
  if (age < DAY) {
    return {
      state: 'offline',
      last_active: { unit: 'hours', value: Math.floor(age / HOUR) },
    };
  }
  const days = calendarDaysBetween(lastActive, now, timezone);
  return days <= 1
    ? { state: 'offline', last_active: { unit: 'yesterday', value: null } }
    : { state: 'offline', last_active: { unit: 'days', value: days } };
}

/**
 * Independent of order availability: paused or closed stores still report presence.
 */
export function computePresence(params: {
  rows: MerchantPresenceRow[];
  businessId: string;
  locationId: string | null | undefined;
  now: number;
  timezone?: string | null;
  delayNoteDays?: number;
}): StorePresenceFields {
  const lastActive = effectiveLastActive(params.rows, params.businessId, params.locationId);
  if (lastActive === null) return { ...NO_PRESENCE };
  const delayMs = resolveDelayNoteDays(params.delayNoteDays) * DAY;
  return {
    presence: presenceForAge(lastActive, params.now, params.timezone),
    may_delay_confirmation: params.now - lastActive > delayMs,
  };
}

/** Item pages only show online / recently active. */
export function activePresenceOnly(presence: MerchantPresence | null): MerchantPresence | null {
  return presence && presence.state !== 'offline' ? presence : null;
}
