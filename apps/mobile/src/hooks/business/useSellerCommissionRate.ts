import { useBusinessVerificationStatus } from '../useBusinessVerificationStatus';
import { useCommissionPercent, usePickupCommissionPercent } from './useCommissionPercent';

/**
 * The commission rate (percent) that applies to what buyers pay for this business's items.
 * It is the account-type rate, or 0 while the business's launch promo still has
 * zero-commission orders left. null until the rate is known (screens hide the buyer price).
 * The rate is shared per session; the promo status reuses the cached verification status.
 */
export function useSellerCommissionRate(): number | null {
  const percent = useCommissionPercent();
  const { status } = useBusinessVerificationStatus();
  if (percent == null) return null;
  const promo = status?.launchPromo;
  const promoActive =
    !!promo && (promo.status === 'claimed' || promo.status === 'confirmed') && promo.ordersRemaining > 0;
  return promoActive ? 0 : percent;
}

/**
 * The commission rate for store pickup / eat-in orders (lower than delivery), or 0 while the
 * launch promo has orders left (the promo wins over every rate). null until known.
 */
export function useSellerPickupCommissionRate(): number | null {
  const percent = usePickupCommissionPercent();
  const { status } = useBusinessVerificationStatus();
  if (percent == null) return null;
  const promo = status?.launchPromo;
  const promoActive =
    !!promo && (promo.status === 'claimed' || promo.status === 'confirmed') && promo.ordersRemaining > 0;
  return promoActive ? 0 : percent;
}

/** Parses a typed amount ("17,60", "1 200") into a number, or null when empty or invalid. */
export function parsePriceInput(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = value.replace(/\s/g, '').replace(',', '.');
  if (!text || !/^\d*\.?\d*$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}
