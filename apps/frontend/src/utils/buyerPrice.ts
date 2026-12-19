/**
 * What a buyer pays for an item whose business price (without Rendasua's commission) is
 * `merchantPrice`. Mirrors the backend flat-markup rule (apps/backend/src/order-pricing/
 * order-pricing.util.ts, COMMISSION_FORMULA = 'flat'): commission = price × r,
 * buyer_price = price × (1 + r), rounded to the currency's minor unit (whole units for XAF/XOF).
 * Display only; the server decides the real price at checkout.
 */
const ZERO_DECIMAL = new Set(['XAF', 'XOF']);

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
