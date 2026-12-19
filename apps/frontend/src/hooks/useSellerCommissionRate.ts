import { useCommissionPercent } from './useCommissionPercent';

/**
 * The commission rate (percent) that applies to what buyers pay for this business's items:
 * the configured flat-markup rate for the business's country and location type (item vs restaurant).
 * null until the rate is known (forms then hide the buyer price).
 */
export function useSellerCommissionRate(): number | null {
  return useCommissionPercent();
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
