/**
 * Business Account Type & Commission Defaults — single source of truth for default
 * item and restaurant commission rates.
 *
 * Selectable business tiers (PREMIUM / ELITE) are retired: every business starts as
 * STANDARD and climbs automatically based on sales (future).
 *
 * Default configurable commission rates (flat markup on business price, all fulfillment types):
 *   - Non-restaurant items: 12 % in Canada (CA) / default; 7 % in Africa markets
 *     (CM, GA, TG, BJ, CI, CG, CD).
 *   - Restaurant locations (all items sold by a restaurant, incl. drinks): 5 % everywhere.
 *
 * Runtime rates are read from application_configurations (item_commission_percentage /
 * restaurant_commission_percentage) via CommissionConfigService (and mirrored in SQL
 * public.rendasua_commission_bps_for). These defaults are the fallback when no DB row
 * is present or in pure unit calculations.
 */

export const ITEM_COMMISSION_CONFIG_KEY = 'item_commission_percentage';
export const RESTAURANT_COMMISSION_CONFIG_KEY = 'restaurant_commission_percentage';

export const DEFAULT_ITEM_COMMISSION_PERCENT = 12;
export const AFRICA_ITEM_COMMISSION_PERCENT = 7;
export const DEFAULT_RESTAURANT_COMMISSION_PERCENT = 5;

export const AFRICA_COMMISSION_COUNTRIES = new Set([
  'CM',
  'GA',
  'TG',
  'BJ',
  'CI',
  'CG',
  'CD',
  'SN',
  'KE',
  'GH',
  'NG',
  'RW',
  'UG',
  'TZ',
]);

export const BusinessAccountType = {
  STANDARD: 'STANDARD',
  PREMIUM: 'PREMIUM',
  ELITE: 'ELITE',
} as const;

export type BusinessAccountType =
  (typeof BusinessAccountType)[keyof typeof BusinessAccountType];

export const BUSINESS_ACCOUNT_TYPE_VALUES = Object.values(
  BusinessAccountType
) as BusinessAccountType[];

/** Normalize free-text or ISO country codes used for commission lookups. */
export function normalizeBusinessCountryCode(
  countryCode?: string | null
): string | null {
  if (!countryCode) return null;
  const raw = countryCode.trim().toUpperCase();
  if (raw.length === 2) return raw;
  if (raw === 'CAMEROON') return 'CM';
  if (raw === 'GABON') return 'GA';
  if (raw === 'TOGO') return 'TG';
  if (raw === 'BENIN') return 'BJ';
  if (
    raw === "COTE D'IVOIRE" ||
    raw === "COTE D'IVOIRE (IVORY COAST)" ||
    raw === 'IVORY COAST'
  ) {
    return 'CI';
  }
  if (
    raw === 'CONGO' ||
    raw === 'REPUBLIC OF THE CONGO' ||
    raw === 'REPUBLIC OF CONGO' ||
    raw === 'CONGO-BRAZZAVILLE'
  ) {
    return 'CG';
  }
  if (
    raw === 'DEMOCRATIC REPUBLIC OF THE CONGO' ||
    raw === 'DEMOCRATIC REPUBLIC OF CONGO' ||
    raw === 'DR CONGO' ||
    raw === 'DRC' ||
    raw === 'RDC' ||
    raw === 'RDC CONGO'
  ) {
    return 'CD';
  }
  if (raw === 'SENEGAL' || raw === 'SÉNÉGAL') return 'SN';
  if (raw === 'KENYA') return 'KE';
  if (raw === 'GHANA') return 'GH';
  if (raw === 'UNITED KINGDOM' || raw === 'UK') return 'GB';
  if (raw === 'CANADA') return 'CA';
  return raw;
}

/** Default item commission percent for a country (7% Africa markets, 12% CA/default). */
export function getDefaultItemCommissionPercent(
  countryCode?: string | null
): number {
  const code = normalizeBusinessCountryCode(countryCode);
  if (code && AFRICA_COMMISSION_COUNTRIES.has(code)) {
    return AFRICA_ITEM_COMMISSION_PERCENT;
  }
  return DEFAULT_ITEM_COMMISSION_PERCENT;
}

/** Default restaurant commission percent (5% everywhere). */
export function getDefaultRestaurantCommissionPercent(): number {
  return DEFAULT_RESTAURANT_COMMISSION_PERCENT;
}

/**
 * Legacy compatibility map — every tier resolves to the country's Standard item rate.
 */
export function getCommissionMapForCountry(
  countryCode?: string | null,
  itemRateOverride?: number | null
): Record<BusinessAccountType, number> {
  const rate =
    itemRateOverride != null && Number.isFinite(itemRateOverride)
      ? itemRateOverride
      : getDefaultItemCommissionPercent(countryCode);
  return {
    STANDARD: rate,
    PREMIUM: rate,
    ELITE: rate,
  };
}

/**
 * Returns the single Standard plan definition for backward-compatible API payloads.
 */
export function getAccountTypePlansForCountry(
  countryCode?: string | null,
  itemRateOverride?: number | null
): Array<{ id: BusinessAccountType; commissionPercent: number }> {
  const rate =
    itemRateOverride != null && Number.isFinite(itemRateOverride)
      ? itemRateOverride
      : getDefaultItemCommissionPercent(countryCode);
  return [{ id: BusinessAccountType.STANDARD, commissionPercent: rate }];
}

/**
 * Legacy compatibility wrapper — account tier no longer affects commission.
 */
export function getCommissionForBusinessAccountType(
  _accountType?: string | null,
  countryCode?: string | null
): number {
  return getDefaultItemCommissionPercent(countryCode);
}

/** How an order is fulfilled. All fulfillment types share the same item/restaurant rate. */
export type CommissionFulfillment = 'delivery' | 'shipping' | 'pickup' | 'eat_in';

/**
 * Pure default item commission resolver (all fulfillment types, all tiers = Standard).
 * Restaurant locations pay the restaurant rate (default 5%); non-restaurant stores pay
 * the country item rate (default 7% Africa, 12% CA/other).
 */
export function getItemCommissionPercent(params: {
  accountType?: string | null;
  country?: string | null;
  fulfillment?: string | null;
  isRestaurant?: boolean | null;
  itemRateOverride?: number | null;
  restaurantRateOverride?: number | null;
}): number {
  if (params.isRestaurant) {
    return params.restaurantRateOverride != null &&
      Number.isFinite(params.restaurantRateOverride)
      ? params.restaurantRateOverride
      : DEFAULT_RESTAURANT_COMMISSION_PERCENT;
  }
  return params.itemRateOverride != null &&
    Number.isFinite(params.itemRateOverride)
    ? params.itemRateOverride
    : getDefaultItemCommissionPercent(params.country);
}

/** getItemCommissionPercent in basis points (7 -> 700, 5 -> 500, 12 -> 1200). */
export function getItemCommissionBps(params: {
  accountType?: string | null;
  country?: string | null;
  fulfillment?: string | null;
  isRestaurant?: boolean | null;
  itemRateOverride?: number | null;
  restaurantRateOverride?: number | null;
}): number {
  return Math.round(getItemCommissionPercent(params) * 100);
}

/**
 * Commission (bps) for a listing row that already carries its Hasura computed field
 * commission_bps (location-aware item or restaurant rate). All fulfillment types share
 * the same rate.
 */
export function listingCommissionBpsFor(
  deliveryBps: number | string | null | undefined,
  _fulfillment?: string | null
): number {
  const n = Number(deliveryBps);
  return Number.isFinite(n) ? n : 0;
}
