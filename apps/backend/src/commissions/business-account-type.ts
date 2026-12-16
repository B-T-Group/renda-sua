/**
 * Business Account Type — single source of truth for plan tier and item commission.
 *
 * Default / CA commissions:
 *   STANDARD → 12 %
 *   PREMIUM  → 15 %
 *   ELITE    → 20 %
 *
 * CM / GA / TG / BJ / CI / CG / CD commissions:
 *   STANDARD → 7 %
 *   PREMIUM  → 12 %
 *   ELITE    → 15 %
 *
 * Those are the DELIVERY (and carrier shipping) rates. Store pickup and eat-in orders pay
 * PICKUP_COMMISSION_PERCENT (6 %) for every tier and country (Samuel 2026-12-13).
 *
 * Every order commission calculation in the system MUST go through
 * getItemCommissionPercent({ accountType, country, fulfillment }). Do not hardcode
 * percentages elsewhere. The 0 % launch promo is applied on top by the caller and wins.
 */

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

/** Number of days a plan selection is locked after a self-serve change. */
export const ACCOUNT_TYPE_LOCK_DAYS = 30;

const DEFAULT_COMMISSION_MAP: Record<BusinessAccountType, number> = {
  STANDARD: 12,
  PREMIUM: 15,
  ELITE: 20,
};

const AFRICA_COMMISSION_MAP: Record<BusinessAccountType, number> = {
  STANDARD: 7,
  PREMIUM: 12,
  ELITE: 15,
};

const COUNTRY_COMMISSION_MAPS: Record<
  string,
  Record<BusinessAccountType, number>
> = {
  CM: AFRICA_COMMISSION_MAP,
  GA: AFRICA_COMMISSION_MAP,
  TG: AFRICA_COMMISSION_MAP,
  BJ: AFRICA_COMMISSION_MAP,
  CI: AFRICA_COMMISSION_MAP,
  CG: AFRICA_COMMISSION_MAP,
  CD: AFRICA_COMMISSION_MAP,
};

/** Normalize free-text or ISO country codes used for commission maps. */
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
  if (raw === 'CANADA') return 'CA';
  return raw;
}

/**
 * Returns the commission map for a country (defaults to CA/global rates).
 */
export function getCommissionMapForCountry(
  countryCode?: string | null
): Record<BusinessAccountType, number> {
  const code = normalizeBusinessCountryCode(countryCode);
  if (code && COUNTRY_COMMISSION_MAPS[code]) {
    return COUNTRY_COMMISSION_MAPS[code];
  }
  return DEFAULT_COMMISSION_MAP;
}

/**
 * Returns plan definitions with commission percentages for a country.
 */
export function getAccountTypePlansForCountry(
  countryCode?: string | null
): Array<{ id: BusinessAccountType; commissionPercent: number }> {
  const map = getCommissionMapForCountry(countryCode);
  return BUSINESS_ACCOUNT_TYPE_VALUES.map((id) => ({
    id,
    commissionPercent: map[id],
  }));
}

/**
 * Returns the item commission percentage for a given business account type
 * and country. Falls back to STANDARD rate for any unknown or missing value.
 */
export function getCommissionForBusinessAccountType(
  accountType?: string | null,
  countryCode?: string | null
): number {
  const map = getCommissionMapForCountry(countryCode);
  return (
    map[accountType as BusinessAccountType] ?? map[BusinessAccountType.STANDARD]
  );
}

/**
 * Item commission for store pickup and eat-in orders, in whole percent, for every account
 * tier and country (Samuel 2026-12-13). A code constant on purpose: no DB setting, no flag.
 * SQL mirror: public.rendasua_pickup_commission_bps() (migration
 * 20261214015000_business_inventory_client_pickup_price), checked by
 * order-pricing-sql-parity.spec.ts.
 */
export const PICKUP_COMMISSION_PERCENT = 6;

/** How an order is fulfilled, as far as the item commission is concerned. */
export type CommissionFulfillment = 'delivery' | 'shipping' | 'pickup' | 'eat_in';

/**
 * True when an order type pays the pickup commission: store pickup, and eat-in (which is a
 * pickup order with orders.eat_in = true). Delivery, shipping and unknown values pay the
 * plan rate.
 */
export function usesPickupCommission(fulfillment?: string | null): boolean {
  return fulfillment === 'pickup' || fulfillment === 'eat_in';
}

/**
 * THE item commission resolver. Delivery and shipping (and a missing fulfillment) keep the
 * plan x country rate of getCommissionForBusinessAccountType; pickup and eat-in pay
 * PICKUP_COMMISSION_PERCENT whatever the plan or country. The launch promo (0 %) is not
 * decided here: callers zero the commission when it applies, so it wins over both rates.
 */
export function getItemCommissionPercent(params: {
  accountType?: string | null;
  country?: string | null;
  fulfillment?: string | null;
}): number {
  if (usesPickupCommission(params.fulfillment)) return PICKUP_COMMISSION_PERCENT;
  return getCommissionForBusinessAccountType(params.accountType, params.country);
}

/** getItemCommissionPercent in basis points (6 -> 600). */
export function getItemCommissionBps(params: {
  accountType?: string | null;
  country?: string | null;
  fulfillment?: string | null;
}): number {
  return Math.round(getItemCommissionPercent(params) * 100);
}

/**
 * Commission (bps) for a listing row that already carries its plan rate (the Hasura
 * computed field commission_bps, i.e. the delivery rate from rendasua_item_commission_bps):
 * pickup and eat-in get the pickup rate through getItemCommissionPercent, anything else keeps
 * the row's rate. Preflight and the inventory API use this so they price pickup exactly as
 * order creation does.
 */
export function listingCommissionBpsFor(
  deliveryBps: number | string | null | undefined,
  fulfillment?: string | null
): number {
  if (usesPickupCommission(fulfillment)) return getItemCommissionBps({ fulfillment });
  const n = Number(deliveryBps);
  return Number.isFinite(n) ? n : 0;
}
