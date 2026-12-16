import { useBusinessVerification } from './useBusinessVerification';
import { useCommissionPercent } from './useCommissionPercent';

/**
 * The commission rate (percent) that applies to what buyers pay for this business's items:
 * the account-type rate, or 0 while the business's launch promo still has zero-commission
 * orders left. null until the rate is known (forms then hide the buyer price). Both requests
 * are shared/cached with the rest of the business area.
 */
export function useSellerCommissionRate(): number | null {
  const percent = useCommissionPercent();
  const { status } = useBusinessVerification();
  if (percent == null) return null;
  const promo = status?.launchPromo;
  const promoActive =
    !!promo && (promo.status === 'claimed' || promo.status === 'confirmed') && promo.ordersRemaining > 0;
  return promoActive ? 0 : percent;
}

/** Parses a typed amount ("17,60") into a number, or null when empty or invalid. */
export function parsePriceInput(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = value.replace(/\s/g, '').replace(',', '.');
  if (!text || !/^\d*\.?\d*$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}
