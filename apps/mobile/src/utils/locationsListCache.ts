import type { BusinessLocation } from '../types/business/locations';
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
