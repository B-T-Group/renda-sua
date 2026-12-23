import type { BusinessLocation, LocationAccountSummary } from '../types/business/locations';
import type { LocationAggregate } from '../types/business/locationAggregates';
import { rentsItems, sellsItems } from '../types/businessFocus';

/** A location with its stats and wallet, ready to render. */
export interface LocationOverview {
  location: BusinessLocation;
  stats: LocationAggregate | null;
  account: LocationAccountSummary | null;
}

/** Stats used when the endpoint has no row yet (new location). */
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

/** Primary first, then by name, so the list order is stable. */
export function sortLocations(locations: BusinessLocation[]): BusinessLocation[] {
  return [...locations].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function buildLocationOverviews(
  locations: BusinessLocation[],
  aggregates: LocationAggregate[],
  accountFor: (locationId: string) => LocationAccountSummary | null
): LocationOverview[] {
  const byId = new Map(aggregates.map((row) => [row.locationId, row]));
  return sortLocations(locations).map((location) => ({
    location,
    stats: byId.get(location.id) ?? null,
    account: accountFor(location.id),
  }));
}

/** Locations always opens the list, including when there is one location. */
export function shouldOpenDetailDirectly(_count: number): boolean {
  return false;
}

export type LocationChipKind =
  | 'openOrders'
  | 'lowStock'
  | 'pendingRequests'
  | 'handovers';
export type LocationChipTone = 'info' | 'danger' | 'warning';

export interface LocationChip {
  kind: LocationChipKind;
  count: number;
  tone: LocationChipTone;
}

/**
 * Badges on a list card: only things that need the owner, only for what the
 * business does. Hidden when zero so a calm location stays calm.
 */
export function locationChips(
  stats: LocationAggregate | null | undefined,
  focus: unknown
): LocationChip[] {
  if (!stats) return [];
  const out: LocationChip[] = [];
  if (sellsItems(focus)) {
    if (stats.openOrderCount > 0) {
      out.push({ kind: 'openOrders', count: stats.openOrderCount, tone: 'info' });
    }
    if (stats.lowStockCount > 0) {
      out.push({ kind: 'lowStock', count: stats.lowStockCount, tone: 'danger' });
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
      out.push({ kind: 'handovers', count: stats.rentalHandoversToday, tone: 'info' });
    }
  }
  return out;
}

export interface LocationFilterParam {
  locationId?: string;
}

/** Orders list filter for a location (the API ANDs it with persona scoping). */
export function orderFiltersForLocation(
  locationId: string | null | undefined,
  base?: Record<string, unknown>
): Record<string, unknown> | undefined {
  const id = locationId?.trim();
  if (!id) return base && Object.keys(base).length ? base : undefined;
  return { ...(base ?? {}), business_location_id: id };
}
