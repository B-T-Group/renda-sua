import { useMemo } from 'react';
import { readLocationsCache } from '../../utils/locationsListCache';
import {
  normalizeCommissionPricingMode,
  resolveLocationPricingMode,
  type CommissionPricingMode,
  type LocationWithPricingMode,
} from '../../utils/buyerPrice';

/**
 * Resolves the commission pricing mode for a location without issuing any extra network request.
 * Checks an explicit locations array first, then falls back to the in-memory locations cache.
 */
export function useLocationCommissionPricingMode(
  locationId?: string | null,
  locations?: ReadonlyArray<LocationWithPricingMode> | null
): CommissionPricingMode {
  return useMemo(() => {
    const source = locations && locations.length > 0 ? locations : readLocationsCache();
    return resolveLocationPricingMode(source, locationId);
  }, [locationId, locations]);
}

/**
 * Resolves the commission pricing mode for a catalog item's location(s) without extra requests.
 * Prefers the mode embedded on inventory rows, falling back to the in-memory locations cache.
 */
export function resolveItemLocationPricingMode(
  inventories:
    | ReadonlyArray<{
        business_location_id?: string | null;
        business_location?: {
          id?: string;
          is_primary?: boolean | null;
          commission_pricing_mode?: CommissionPricingMode | string | null;
        } | null;
      }>
    | null
    | undefined,
  locationId?: string | null
): CommissionPricingMode {
  const rows = inventories ?? [];
  if (locationId) {
    const inv = rows.find(
      (r) => r.business_location_id === locationId || r.business_location?.id === locationId
    );
    if (inv?.business_location?.commission_pricing_mode) {
      return normalizeCommissionPricingMode(inv.business_location.commission_pricing_mode);
    }
    return resolveLocationPricingMode(readLocationsCache(), locationId);
  }
  const primaryInv =
    rows.find((r) => r.business_location?.is_primary) ?? rows[0];
  if (primaryInv?.business_location?.commission_pricing_mode) {
    return normalizeCommissionPricingMode(primaryInv.business_location.commission_pricing_mode);
  }
  const fallbackLocId = primaryInv?.business_location_id ?? primaryInv?.business_location?.id ?? null;
  return resolveLocationPricingMode(readLocationsCache(), fallbackLocId);
}
