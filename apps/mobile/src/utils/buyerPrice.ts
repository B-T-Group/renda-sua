/**
 * Pricing helpers for business price entry and live buyer-price previews.
 *
 * Mirrors apps/backend/src/order-pricing/order-pricing.util.ts (COMMISSION_FORMULA = 'flat'):
 * - 'added_to_price': business enters its net price; commission = round(price * r),
 *   buyer_price = price + commission, merchant_net = price.
 * - 'included_in_price': business enters the buyer price; commission = round(price * r),
 *   buyer_price = price, merchant_net = price - commission.
 *
 * Display only; the server decides the real price at checkout.
 */
const ZERO_DECIMAL = new Set(['XAF', 'XOF']);

export type CommissionPricingMode = 'added_to_price' | 'included_in_price';

/** Fallback when READING an existing location whose mode is missing (legacy rows were added_to_price). */
export const DEFAULT_COMMISSION_PRICING_MODE: CommissionPricingMode = 'added_to_price';

/** Default commission pricing mode for NEW business locations (Samuel, 2026-12-28). */
export const NEW_LOCATION_COMMISSION_PRICING_MODE: CommissionPricingMode = 'included_in_price';

/**
 * Mode for a new location being set up (signup, add business persona, drafts).
 * Keeps an explicit choice; anything missing or unknown becomes the new default.
 */
export function resolveNewLocationCommissionPricingMode(
  mode: unknown
): CommissionPricingMode {
  return mode === 'added_to_price' ? 'added_to_price' : NEW_LOCATION_COMMISSION_PRICING_MODE;
}

export function normalizeCommissionPricingMode(mode: unknown): CommissionPricingMode {
  return mode === 'included_in_price' ? 'included_in_price' : 'added_to_price';
}

export function currencyMinorFactor(currency: string | null | undefined): number {
  return ZERO_DECIMAL.has(String(currency ?? '').trim().toUpperCase()) ? 1 : 100;
}

export function buyerPriceFromMerchant(
  merchantPrice: number | null | undefined,
  commissionPercent: number | null | undefined,
  currency: string | null | undefined
): number | null {
  if (merchantPrice == null || !Number.isFinite(merchantPrice) || merchantPrice < 0) return null;
  if (commissionPercent == null || !Number.isFinite(commissionPercent)) return null;
  const factor = currencyMinorFactor(currency);
  const bps = Math.min(Math.max(Math.round(commissionPercent * 100), 0), 9999);
  const merchantMinor = Math.round(merchantPrice * factor);
  const commissionMinor = Math.round((merchantMinor * bps) / 10000);
  return (merchantMinor + commissionMinor) / factor;
}

export interface PriceEntryBreakdown {
  mode: CommissionPricingMode;
  listedPrice: number;
  buyerPrice: number;
  commissionAmount: number;
  merchantNet: number;
}

/**
 * Computes buyer price, Rendasua commission, and merchant payout for an entered price under
 * either 'added_to_price' or 'included_in_price' mode.
 */
export function computePriceEntryBreakdown(
  enteredPrice: number | null | undefined,
  commissionPercent: number | null | undefined,
  currency: string | null | undefined,
  mode?: CommissionPricingMode | null
): PriceEntryBreakdown | null {
  if (enteredPrice == null || !Number.isFinite(enteredPrice) || enteredPrice < 0) return null;
  if (commissionPercent == null || !Number.isFinite(commissionPercent)) return null;
  const resolvedMode = normalizeCommissionPricingMode(mode);
  const factor = currencyMinorFactor(currency);
  const enteredMinor = Math.round(enteredPrice * factor);

  if (resolvedMode === 'included_in_price') {
    const bps = Math.min(Math.max(Math.round(commissionPercent * 100), 0), 10000);
    const commissionMinor = Math.round((enteredMinor * bps) / 10000);
    const merchantNetMinor = Math.max(0, enteredMinor - commissionMinor);
    return {
      mode: resolvedMode,
      listedPrice: enteredMinor / factor,
      buyerPrice: enteredMinor / factor,
      commissionAmount: commissionMinor / factor,
      merchantNet: merchantNetMinor / factor,
    };
  }

  const bps = Math.min(Math.max(Math.round(commissionPercent * 100), 0), 9999);
  const commissionMinor = Math.round((enteredMinor * bps) / 10000);
  return {
    mode: resolvedMode,
    listedPrice: enteredMinor / factor,
    buyerPrice: (enteredMinor + commissionMinor) / factor,
    commissionAmount: commissionMinor / factor,
    merchantNet: enteredMinor / factor,
  };
}

export interface LocationWithPricingMode {
  id: string;
  is_primary?: boolean | null;
  commission_pricing_mode?: CommissionPricingMode | string | null;
}

/**
 * Resolves the commission pricing mode for a given locationId from a list of locations
 * (falling back to the primary location, then the first location, then 'added_to_price').
 */
export function resolveLocationPricingMode(
  locations: ReadonlyArray<LocationWithPricingMode> | null | undefined,
  locationId?: string | null
): CommissionPricingMode {
  if (!locations || locations.length === 0) return DEFAULT_COMMISSION_PRICING_MODE;
  if (locationId) {
    const match = locations.find((l) => l.id === locationId);
    if (match) return normalizeCommissionPricingMode(match.commission_pricing_mode);
  }
  const primary = locations.find((l) => l.is_primary) ?? locations[0];
  return normalizeCommissionPricingMode(primary?.commission_pricing_mode);
}
