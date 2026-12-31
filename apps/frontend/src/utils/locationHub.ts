import type { BusinessLocation } from '../hooks/useBusinessLocations';
import type { OperatingHours } from './operatingHours';
import { DEFAULT_OPERATING_HOURS, type DayName } from './operatingHours';

export type LocationSettingId =
  | 'hours'
  | 'commission-pricing'
  | 'visibility'
  | 'alerts'
  | 'address'
  | 'identity'
  | 'restaurant'
  | 'tables'
  | 'payments'
  | 'customer-pay'
  | 'dedicated-agents'
  | 'manage'
  | 'stats';

const SETTINGS = new Set<LocationSettingId>([
  'hours',
  'commission-pricing',
  'visibility',
  'alerts',
  'address',
  'identity',
  'restaurant',
  'tables',
  'payments',
  'customer-pay',
  'dedicated-agents',
  'manage',
  'stats',
]);

const DAY_ORDER: DayName[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export function isLocationSettingId(value: string | undefined): value is LocationSettingId {
  return Boolean(value && SETTINGS.has(value as LocationSettingId));
}

export function locationOverviewPath(locationId: string, search = ''): string {
  return `/business/locations/${locationId}${search}`;
}

const SETTING_TITLES: Record<LocationSettingId, [string, string]> = {
  'commission-pricing': [
    'business.locations.commissionMode.title',
    'Commission pricing model',
  ],
  hours: ['business.locations.openClosed.hoursTitle', 'Opening hours'],
  visibility: ['business.locations.hub.visibility', 'Store visibility'],
  alerts: ['business.locations.hub.alerts', 'Order alerts'],
  address: ['business.locations.address', 'Address'],
  identity: ['business.locations.hub.identity', 'Name & logo'],
  restaurant: ['business.locations.hub.restaurant', 'Restaurant & cuisine'],
  tables: ['business.locations.hub.tables', 'Tables'],
  payments: ['business.locations.gettingPaid.title', 'Getting paid'],
  'customer-pay': ['business.locations.payAfter.section', 'How customers pay'],
  'dedicated-agents': ['business.locations.hub.dedicatedAgents', 'Dedicated agents'],
  manage: ['business.locations.hub.manage', 'Manage location'],
  stats: ['business.locations.hub.moreStats', 'View more stats'],
};

export function locationSettingTitle(
  section: LocationSettingId,
  t: (key: string, fallback: string) => string
): string {
  const [key, fallback] = SETTING_TITLES[section];
  return t(key, fallback);
}

export function locationSettingPath(
  locationId: string,
  section: LocationSettingId,
  search = ''
): string {
  return `/business/locations/${locationId}/${section}${search}`;
}

export function sortLocations<T extends { is_primary: boolean; name: string }>(
  locations: T[]
): T[] {
  return [...locations].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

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
