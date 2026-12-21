import { useCommissionPercent, usePickupCommissionPercent } from './useCommissionPercent';

/**
 * The commission rate (percent) that applies to what buyers pay for this business's items:
 * the configured flat-markup rate for the business's country and location type (item vs restaurant).
 * null until the rate is known (screens hide the buyer price).
 */
export function useSellerCommissionRate(): number | null {
  return useCommissionPercent();
}

/**
 * The commission rate for store pickup / eat-in orders (same flat rate as delivery).
 * null until known.
 */
export function useSellerPickupCommissionRate(): number | null {
  // Both hooks must run on every render: `a ?? useB()` would skip useB() once `a`
  // is known, which crashes with "Rendered fewer hooks than expected".
  const pickup = usePickupCommissionPercent();
  const delivery = useCommissionPercent();
  return pickup ?? delivery;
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
