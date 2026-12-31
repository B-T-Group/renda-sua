import {
  type OperatingHours,
  parseAndValidateOperatingHours,
} from '../../common/operating-hours.util';
import {
  COMMISSION_PRICING_MODES,
  type CommissionPricingMode,
} from '../../order-pricing/order-pricing.util';

export interface NormalizedSignupAddress {
  address_line_1: string;
  country: string;
  city: string;
  state: string;
  postal_code: string;
  latitude?: number;
  longitude?: number;
  /** True when only country was provided (no street/city) — timezone/currency seed. */
  countryOnly: boolean;
  /** First location should be created as a restaurant. */
  is_restaurant?: boolean;
  /** Optional commission pricing mode for the first location. */
  commission_pricing_mode?: CommissionPricingMode;
  /** Optional validated operating hours for the first location (implies hours_confirmed = true). */
  operating_hours?: OperatingHours;
  /** Explicit store_setup_completed flag (false for identity-last business signups). */
  store_setup_completed?: boolean;
}

export interface SignupAddressInput {
  country?: string;
  store_location?: {
    street: string;
    city: string;
    region: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
    is_restaurant?: boolean;
    commission_pricing_mode?: CommissionPricingMode;
    operating_hours?: OperatingHours;
    store_setup_completed?: boolean;
  };
  /** @deprecated legacy mobile / in-flight shape */
  address?: {
    address_line_1: string;
    country: string;
    city: string;
    state: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
  };
}

function resolveCountryCode(input: SignupAddressInput): string {
  return (
    input.country?.trim().toUpperCase() ||
    input.address?.country?.trim().toUpperCase() ||
    ''
  );
}

/**
 * Prefer `store_location` + resolvable country (top-level or legacy address.country);
 * fall back to legacy `address`. Country-only (empty street/city) is preserved for
 * agent/client timezone seeding.
 */
export function normalizeSignupAddress(
  input: SignupAddressInput
): NormalizedSignupAddress | undefined {
  const country = resolveCountryCode(input);

  if (input.store_location && country) {
    const isRestaurant = input.store_location.is_restaurant === true;
    const rawMode = input.store_location.commission_pricing_mode;
    const commissionPricingMode =
      typeof rawMode === 'string' &&
      (COMMISSION_PRICING_MODES as readonly string[]).includes(rawMode)
        ? (rawMode as CommissionPricingMode)
        : undefined;
    const parsedHours =
      input.store_location.operating_hours !== undefined
        ? parseAndValidateOperatingHours(input.store_location.operating_hours, {
            requireOpenDay: isRestaurant,
          })
        : null;

    return {
      address_line_1: input.store_location.street.trim(),
      country,
      city: input.store_location.city.trim(),
      state: input.store_location.region.trim(),
      postal_code: (input.store_location.postal_code || '').trim(),
      latitude: input.store_location.latitude,
      longitude: input.store_location.longitude,
      countryOnly: false,
      is_restaurant: isRestaurant,
      ...(commissionPricingMode !== undefined
        ? { commission_pricing_mode: commissionPricingMode }
        : {}),
      ...(parsedHours && parsedHours.ok
        ? { operating_hours: parsedHours.value }
        : {}),
      ...(typeof input.store_location.store_setup_completed === 'boolean'
        ? { store_setup_completed: input.store_location.store_setup_completed }
        : {}),
    };
  }

  if (input.address) {
    const addressCountry = input.address.country.trim().toUpperCase();
    const line1 = (input.address.address_line_1 || '').trim();
    const city = (input.address.city || '').trim();
    const state = (input.address.state || '').trim();
    const countryOnly = !line1 && !city;
    return {
      address_line_1: line1,
      country: addressCountry,
      city,
      state,
      postal_code: (input.address.postal_code || '').trim(),
      latitude: input.address.latitude,
      longitude: input.address.longitude,
      countryOnly,
    };
  }

  if (country) {
    return {
      address_line_1: '',
      country,
      city: '',
      state: '',
      postal_code: '',
      countryOnly: true,
    };
  }

  return undefined;
}
