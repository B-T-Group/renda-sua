/**
 * Price math for business-facing previews and order breakdowns under Rendasua's
 * per-location commission pricing modes:
 *
 * - 'added_to_price': business enters its net price; buyer pays
 *   listed + round(listed * r), merchant receives listed.
 * - 'included_in_price': business enters the buyer-facing price; Rendasua deducts
 *   commission = round(listed * r), merchant receives listed - commission.
 *
 * Mirrors apps/backend/src/order-pricing/order-pricing.util.ts (flat formula).
 * Display only; the server decides the real price at checkout.
 */
const ZERO_DECIMAL = new Set(['XAF', 'XOF']);

export type CommissionPricingMode = 'added_to_price' | 'included_in_price';

export const COMMISSION_PRICING_MODE_ADDED: CommissionPricingMode = 'added_to_price';
export const COMMISSION_PRICING_MODE_INCLUDED: CommissionPricingMode = 'included_in_price';

/**
 * Default commission pricing mode for NEW business locations (Samuel, 2026-12-28).
 * Reading an existing location whose mode is missing still falls back to
 * added_to_price via normalizeCommissionPricingMode.
 */
export const NEW_LOCATION_COMMISSION_PRICING_MODE: CommissionPricingMode =
  COMMISSION_PRICING_MODE_INCLUDED;

/**
 * Mode for a new location being set up (signup, add business persona, drafts).
 * Keeps an explicit choice; anything missing or unknown becomes the new default.
 */
export function resolveNewLocationCommissionPricingMode(
  mode: string | null | undefined
): CommissionPricingMode {
  return mode === COMMISSION_PRICING_MODE_ADDED
    ? COMMISSION_PRICING_MODE_ADDED
    : NEW_LOCATION_COMMISSION_PRICING_MODE;
}

export function normalizeCommissionPricingMode(
  mode: string | null | undefined
): CommissionPricingMode {
  return mode === COMMISSION_PRICING_MODE_INCLUDED
    ? COMMISSION_PRICING_MODE_INCLUDED
    : COMMISSION_PRICING_MODE_ADDED;
}

export function currencyMinorFactor(currency: string | null | undefined): number {
  return ZERO_DECIMAL.has(String(currency ?? '').trim().toUpperCase()) ? 1 : 100;
}

export function roundToCurrencyMinor(
  amount: number,
  currency: string | null | undefined
): number {
  const factor = currencyMinorFactor(currency);
  return Math.round(amount * factor) / factor;
}

export interface PriceModeBreakdown {
  mode: CommissionPricingMode;
  listedPrice: number;
  buyerPrice: number;
  commissionAmount: number;
  merchantNet: number;
}

export function priceBreakdownForMode(
  listedPrice: number | null | undefined,
  commissionPercent: number | null | undefined,
  currency: string | null | undefined,
  mode?: string | null
): PriceModeBreakdown | null {
  if (listedPrice == null || !Number.isFinite(listedPrice) || listedPrice < 0) return null;
  if (commissionPercent == null || !Number.isFinite(commissionPercent)) return null;
  const resolvedMode = normalizeCommissionPricingMode(mode);
  const factor = currencyMinorFactor(currency);
  const bps = Math.min(Math.max(Math.round(commissionPercent * 100), 0), 9999);
  const listedMinor = Math.round(listedPrice * factor);
  const commissionMinor = Math.round((listedMinor * bps) / 10000);

  if (resolvedMode === COMMISSION_PRICING_MODE_INCLUDED) {
    return {
      mode: resolvedMode,
      listedPrice: listedMinor / factor,
      buyerPrice: listedMinor / factor,
      commissionAmount: commissionMinor / factor,
      merchantNet: Math.max(0, listedMinor - commissionMinor) / factor,
    };
  }

  return {
    mode: resolvedMode,
    listedPrice: listedMinor / factor,
    buyerPrice: (listedMinor + commissionMinor) / factor,
    commissionAmount: commissionMinor / factor,
    merchantNet: listedMinor / factor,
  };
}

export function buyerPriceFromMerchant(
  merchantPrice: number | null | undefined,
  commissionPercent: number | null | undefined,
  currency: string | null | undefined
): number | null {
  const breakdown = priceBreakdownForMode(
    merchantPrice,
    commissionPercent,
    currency,
    COMMISSION_PRICING_MODE_ADDED
  );
  return breakdown ? breakdown.buyerPrice : null;
}
