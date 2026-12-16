import type { TFunction } from 'i18next';
import type { RestaurantRow } from '../types/restaurants';

type Translate = TFunction | ((key: string, fallback: string, opts?: Record<string, unknown>) => string);

/** "Open · Closes 22:00", "Closed · Opens 11:00", "Closed · Opens Mon 11:00" or null when hours are unknown. */
export function restaurantOpenLabel(
  r: Pick<RestaurantRow, 'is_open_now' | 'next_change'>,
  t: Translate,
  language: string
): { open: boolean; text: string; detail: string | null } | null {
  if (r.is_open_now == null) return null;
  const tr = t as (k: string, f: string, o?: Record<string, unknown>) => string;
  const next = r.next_change;
  let detail: string | null = null;
  if (next?.local_time) {
    if (r.is_open_now) {
      detail = tr('restaurants.closesAt', 'Closes {{time}}', { time: next.local_time });
    } else if (next.is_today) {
      detail = tr('restaurants.opensAt', 'Opens {{time}}', { time: next.local_time });
    } else {
      const day = weekdayShort(next.day, language);
      detail = tr('restaurants.opensDayAt', 'Opens {{day}} {{time}}', {
        day,
        time: next.local_time,
      });
    }
  }
  return {
    open: r.is_open_now,
    text: r.is_open_now ? tr('restaurants.open', 'Open') : tr('restaurants.closed', 'Closed'),
    detail,
  };
}

const DAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export function weekdayShort(day: string | null | undefined, language: string): string {
  const idx = DAY_INDEX[(day ?? '').toLowerCase()];
  if (idx == null) return day ?? '';
  // 2024-01-07 is a Sunday.
  const date = new Date(Date.UTC(2024, 0, 7 + idx));
  try {
    return new Intl.DateTimeFormat(language || 'en', { weekday: 'short', timeZone: 'UTC' }).format(date);
  } catch {
    return day ?? '';
  }
}

export function weekdayLong(day: string, language: string): string {
  const idx = DAY_INDEX[day.toLowerCase()];
  if (idx == null) return day;
  const date = new Date(Date.UTC(2024, 0, 7 + idx));
  try {
    const label = new Intl.DateTimeFormat(language || 'en', { weekday: 'long', timeZone: 'UTC' }).format(date);
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return day;
  }
}
