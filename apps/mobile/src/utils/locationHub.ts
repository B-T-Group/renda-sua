import type { BusinessLocation } from '../types/business/locations';
import type { OperatingHours } from './operatingHours';
import { DEFAULT_OPERATING_HOURS, type DayName } from './operatingHours';

export type LocationSettingId =
  | 'hours'
  | 'visibility'
  | 'alerts'
  | 'address'
  | 'identity'
  | 'restaurant'
  | 'tables'
  | 'commission-pricing'
  | 'payments'
  | 'customer-pay'
  | 'dedicated-agents'
  | 'manage'
  | 'stats';

const DAY_ORDER: DayName[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export function shortLocationAddress(
  address: BusinessLocation['address'] | undefined
): string {
  if (!address) return '';
  return [address.address_line_1, address.city].filter(Boolean).join(', ');
}

export function matchesLocationSearch(
  location: Pick<BusinessLocation, 'name' | 'address'>,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const hay = [location.name, location.address?.city, location.address?.address_line_1]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(needle);
}

export function todayHoursLabel(
  hours: OperatingHours | null | undefined,
  t: (key: string, fallback: string) => string
): string {
  const source = hours ?? DEFAULT_OPERATING_HOURS;
  const day = DAY_ORDER[new Date().getDay()];
  const row = source[day];
  if (!row || row.closed || !row.open || !row.close) {
    return t('business.locations.hub.todayClosed', 'Today closed');
  }
  return t('business.locations.hub.todayHours', 'Today {{open}}–{{close}}')
    .replace('{{open}}', row.open)
    .replace('{{close}}', row.close);
}

export function locationInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
