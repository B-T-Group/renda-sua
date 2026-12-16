import type { CatalogStore, StoreHeaderAddress } from '../types/stores';

export const STORE_WEEK: string[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

/** "21:00" -> "21 h" (fr) / "9 PM" (en). "21:30" -> "21 h 30" / "9:30 PM". */
export function formatStoreTime(hhmm: string | null | undefined, lang: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return '';
  const h = Number(m[1]);
  const min = m[2];
  if (lang.startsWith('fr')) {
    return min === '00' ? `${h}\u00a0h` : `${h}\u00a0h\u00a0${min}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return min === '00' ? `${h12}\u00a0${suffix}` : `${h12}:${min}\u00a0${suffix}`;
}

export function storeAddressText(address: StoreHeaderAddress | null | undefined): string | null {
  if (!address) return null;
  const parts = [address.line, address.city].map((p) => p?.trim()).filter(Boolean) as string[];
  return parts.length ? parts.join(', ') : null;
}

/** Destination for directions: coordinates when known, else the address text. */
export function storeDirectionsTarget(address: StoreHeaderAddress | null | undefined): string | null {
  if (!address) return null;
  if (address.latitude != null && address.longitude != null) {
    return `${address.latitude},${address.longitude}`;
  }
  return storeAddressText(address);
}

export function storeTelUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/[^\d+]/g, '');
  return digits.length >= 6 ? `tel:${digits}` : null;
}

export function storeWhatsAppUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

export interface StoreHoursRow {
  day: string;
  closed: boolean;
  open: string | null;
  close: string | null;
  isToday: boolean;
}

/** Weekly rows Monday..Sunday. `todayDay` is the store-local weekday name. */
export function storeHoursRows(
  hours: CatalogStore['operating_hours'],
  todayDay: string | null | undefined
): StoreHoursRow[] {
  if (!hours || typeof hours !== 'object') return [];
  const rows = STORE_WEEK.map((day) => {
    const entry = hours[day];
    const open = entry?.open ?? null;
    const close = entry?.close ?? null;
    return {
      day,
      closed: !entry || entry.closed === true || !open || !close,
      open,
      close,
      isToday: day === todayDay,
    };
  });
  return rows.some((r) => !r.closed) ? rows : [];
}

/** Store-local weekday "today": from the next change when it is today, else from the device as a hint. */
export function storeTodayDay(store: Pick<CatalogStore, 'next_change' | 'timezone'>, now = new Date()): string | null {
  if (store.next_change?.is_today) return store.next_change.day;
  try {
    const name = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      timeZone: store.timezone ?? undefined,
    }).format(now);
    return name.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Known catalog category names (stored in English) -> i18n key. Unknown names
 * are shown as-is.
 */
const CATEGORY_KEYS: Record<string, string> = {
  'restaurant & cooked food': 'stores.categoryNames.cookedFood',
  'food & beverages': 'stores.categoryNames.foodBeverages',
  'retail & shopping': 'stores.categoryNames.retail',
  'health & beauty': 'stores.categoryNames.healthBeauty',
  'services': 'stores.categoryNames.services',
  'industrial & business': 'stores.categoryNames.industrial',
};

export function storeCategoryKey(name: string | null | undefined): string | null {
  return CATEGORY_KEYS[(name ?? '').trim().toLowerCase()] ?? null;
}
