import { currencyDecimals } from '../orders/fee-percent.util';

/**
 * Ledger money helpers. account_transactions stores DECIMAL(18,2) and Stripe
 * transfers move whole minor units, so every amount we credit or pay out must
 * already be a whole number of minor units for its currency (2 decimals, or 0
 * for zero-decimal currencies such as XAF / XOF).
 */

function scale(amount: number, decimals: number): number {
  // Exponent notation avoids the float error of amount * 100 (1.005 * 100 = 100.4999…).
  return Number(`${amount}e${decimals}`);
}

/** Amount in whole minor units, half-up (away from zero for negatives). */
export function toMinor(amount: number | string, currency: string | null | undefined): number {
  const value = Number(amount);
  if (!Number.isFinite(value)) return 0;
  const decimals = currencyDecimals(currency);
  const scaled = scale(Math.abs(value), decimals);
  const minor = Math.round(scaled);
  return value < 0 ? -minor : minor;
}

export function fromMinor(minor: number, currency: string | null | undefined): number {
  const decimals = currencyDecimals(currency);
  return Number(`${minor}e-${decimals}`);
}

/** Round to the currency's minor unit, half-up. 5.9136 CAD -> 5.91, 7.876 CAD -> 7.88, 987.5 XAF -> 988. */
export function roundToMinor(amount: number | string, currency: string | null | undefined): number {
  return fromMinor(toMinor(amount, currency), currency);
}

/** Round down to the currency's minor unit (never more than the input). 5.919 -> 5.91, 987.9 XAF -> 987. */
export function floorToMinor(amount: number | string, currency: string | null | undefined): number {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const decimals = currencyDecimals(currency);
  // Tiny tolerance so 5.91 stored as 5.909999999 is still 5.91.
  const minor = Math.floor(scale(value, decimals) + 1e-6);
  return fromMinor(minor, currency);
}

/** percent% of a minor-unit total, half-up, in minor units. */
export function percentOfMinor(totalMinor: number, percent: number): number {
  if (!(totalMinor > 0) || !(percent > 0)) return 0;
  // toFixed(6) strips float noise (e.g. 7.4999999999) before the half-up round.
  return Math.round(Number(((totalMinor * percent) / 100).toFixed(6)));
}
