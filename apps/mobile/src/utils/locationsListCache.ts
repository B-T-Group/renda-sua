import type { BusinessLocation } from '../types/business/locations';
import type { CommissionPricingMode } from './buyerPrice';
import { sortLocations } from './businessLocationStats';

type LocationsCache = {
  value: BusinessLocation[];
  primaryAddressCountry: string | null;
  updatedAt: number;
};

const FRESH_MS = 10_000;
let locationsCache: LocationsCache | null = null;

export function readLocationsCache(): BusinessLocation[] | null {
  return locationsCache?.value ?? null;
}

export function readPrimaryAddressCountry(): string | null {
  return locationsCache?.primaryAddressCountry ?? null;
}

export function writeLocationsCache(
  locations: BusinessLocation[],
  primaryAddressCountry: string | null = null
): void {
  locationsCache = {
    value: sortLocations(locations),
    primaryAddressCountry,
    updatedAt: Date.now(),
  };
}

export function invalidateLocationsCache(): void {
  locationsCache = null;
}

export function isLocationsCacheFresh(): boolean {
  return !!locationsCache && Date.now() - locationsCache.updatedAt < FRESH_MS;
}

export function cachedLocationsSnapshot(): LocationsCache | null {
  return locationsCache;
}

export type LocationPricingChange = {
  locationId: string;
  mode: CommissionPricingMode;
};

let pricingRevision = 0;
let pricingChanges: Array<LocationPricingChange & { revision: number }> = [];
const pricingListeners = new Set<(change: LocationPricingChange) => void>();

export function getLocationPricingRevision(): number {
  return pricingRevision;
}

export function onLocationPricingChanged(
  listener: (change: LocationPricingChange) => void
): () => void {
  pricingListeners.add(listener);
  return () => {
    pricingListeners.delete(listener);
  };
}

export function applyLocationPricingChange<
  T extends { id: string; commission_pricing_mode?: CommissionPricingMode },
>(locations: T[], change: LocationPricingChange): T[] {
  return locations.map((location) =>
    location.id === change.locationId
      ? { ...location, commission_pricing_mode: change.mode }
      : location
  );
}

/** Keep responses that started before a save from restoring the previous pricing model. */
export function reconcileLocationPricing<
  T extends { id: string; commission_pricing_mode?: CommissionPricingMode },
>(locations: T[], sinceRevision: number): T[] {
  let result = locations;
  for (const change of pricingChanges) {
    if (change.revision > sinceRevision) result = applyLocationPricingChange(result, change);
  }
  return result;
}

/** Update the shared locations cache without another request and notify mounted screens. */
export function publishLocationPricingChange(
  change: LocationPricingChange,
  fallbackLocations: BusinessLocation[],
  fallbackCountry: string | null = null
): void {
  pricingRevision += 1;
  pricingChanges.push({ ...change, revision: pricingRevision });
  if (pricingChanges.length > 50) pricingChanges = pricingChanges.slice(-50);
  const source = locationsCache?.value ?? fallbackLocations;
  const country = locationsCache ? locationsCache.primaryAddressCountry : fallbackCountry;
  if (source.length > 0) {
    const hadCache = locationsCache !== null;
    writeLocationsCache(applyLocationPricingChange(source, change), country);
    // Fallback data may be older; keep it for price previews but reload on next focus.
    if (!hadCache && locationsCache) locationsCache.updatedAt = 0;
  }
  pricingListeners.forEach((listener) => listener(change));
}
