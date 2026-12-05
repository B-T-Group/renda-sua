import { rentsItems, sellsItems } from './businessFocus';

/** Per-location stats from GET /dashboard/location-aggregates. */
export interface LocationAggregate {
  locationId: string;
  itemCount: number;
  sales30dAmount: number;
  sales30dCount: number;
  salesTodayAmount: number;
  salesTodayCount: number;
  openOrderCount: number;
  lowStockCount: number;
  views7d: number;
  rentalListingCount: number;
  pendingRentalRequestCount: number;
  activeRentalCount: number;
  rentalHandoversToday: number;
}

export function emptyLocationAggregate(locationId: string): LocationAggregate {
  return {
    locationId,
    itemCount: 0,
    sales30dAmount: 0,
    sales30dCount: 0,
    salesTodayAmount: 0,
    salesTodayCount: 0,
    openOrderCount: 0,
    lowStockCount: 0,
    views7d: 0,
    rentalListingCount: 0,
    pendingRentalRequestCount: 0,
    activeRentalCount: 0,
    rentalHandoversToday: 0,
  };
}

export type LocationChipKind =
  | 'openOrders'
  | 'lowStock'
  | 'pendingRequests'
  | 'handovers';
export type LocationChipTone = 'info' | 'error' | 'warning';

export interface LocationChip {
  kind: LocationChipKind;
  count: number;
  tone: LocationChipTone;
}

/**
 * Badges on a location card: only things that need the owner, only for what
 * the business does, and nothing when the count is zero.
 */
export function locationChips(
  stats: LocationAggregate | null | undefined,
  focus: unknown
): LocationChip[] {
  if (!stats) return [];
  const out: LocationChip[] = [];
  if (sellsItems(focus)) {
    if (stats.openOrderCount > 0) {
      out.push({
        kind: 'openOrders',
        count: stats.openOrderCount,
        tone: 'info',
      });
    }
    if (stats.lowStockCount > 0) {
      out.push({ kind: 'lowStock', count: stats.lowStockCount, tone: 'error' });
    }
  }
  if (rentsItems(focus)) {
    if (stats.pendingRentalRequestCount > 0) {
      out.push({
        kind: 'pendingRequests',
        count: stats.pendingRentalRequestCount,
        tone: 'warning',
      });
    }
    if (stats.rentalHandoversToday > 0) {
      out.push({
        kind: 'handovers',
        count: stats.rentalHandoversToday,
        tone: 'info',
      });
    }
  }
  return out;
}

/** Orders page location scope from `?location=<id>`; blank means all locations. */
export function ordersLocationFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get('location')?.trim();
  return id ? id : null;
}

/** Orders list filters with the location scope applied. */
export function withLocationFilter<T extends Record<string, unknown>>(
  filters: T,
  locationId: string | null | undefined
): T & { business_location_id?: string } {
  const id = locationId?.trim();
  return id ? { ...filters, business_location_id: id } : filters;
}

export function ordersPathForLocation(locationId: string): string {
  return `/orders?location=${encodeURIComponent(locationId)}`;
}

export function previewStorePathForLocation(locationId: string): string {
  return `/store/${encodeURIComponent(locationId)}?preview=1`;
}
