/**
 * Pure helpers for Phase 2 item price negotiation (client & merchant views).
 * All currency rounding matches backend minor-unit rules (XAF/XOF/CDF integer, others 2 decimals).
 */

export const MAX_NEGOTIATION_COUNTERS = 3;

const ZERO_DECIMAL_CURRENCIES = new Set(['XAF', 'XOF', 'CDF', 'JPY', 'KRW', 'RWF', 'UGX', 'GNF']);

export function isZeroDecimalCurrency(currency?: string | null): boolean {
  return ZERO_DECIMAL_CURRENCIES.has((currency ?? '').trim().toUpperCase());
}

export function roundOfferAmount(amount: number, currency?: string | null): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (isZeroDecimalCurrency(currency)) {
    return Math.round(amount);
  }
  return Math.round(amount * 100) / 100;
}

export function formatNegotiationPrice(
  amount: number,
  currency?: string | null,
  locale?: string
): string {
  const cur = (currency ?? '').trim().toUpperCase();
  const isFr = (locale ?? '').toLowerCase().startsWith('fr');
  const zeroDec = isZeroDecimalCurrency(cur);
  const rounded = roundOfferAmount(amount, cur);
  const numStr = rounded.toLocaleString(isFr ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: zeroDec ? 0 : 2,
    maximumFractionDigits: zeroDec ? 0 : 2,
  });
  return cur ? `${numStr} ${cur}` : numStr;
}

export interface DiscountChipOption {
  percentOff: number;
  label: string;
  amount: number;
}

export function buildQuickOfferSuggestions(
  listedPrice: number,
  currency?: string | null,
  percents: readonly number[] = [10, 20, 25]
): DiscountChipOption[] {
  if (!Number.isFinite(listedPrice) || listedPrice <= 0) return [];
  const seen = new Set<number>();
  const out: DiscountChipOption[] = [];
  for (const pct of percents) {
    const raw = listedPrice * (1 - pct / 100);
    const amount = roundOfferAmount(raw, currency);
    if (amount > 0 && amount < listedPrice && !seen.has(amount)) {
      seen.add(amount);
      out.push({
        percentOff: pct,
        label: `-${pct}%`,
        amount,
      });
    }
  }
  return out;
}

export type OfferAmountValidation =
  | { valid: true; amount: number }
  | { valid: false; reason: 'empty' | 'non_positive' | 'exceeds_listed' };

export function parseAndValidateOfferAmount(
  rawInput: string,
  listedPrice: number,
  currency?: string | null
): OfferAmountValidation {
  const cleaned = rawInput.replace(/[\s,\u00a0\u202f]/g, '').trim();
  if (!cleaned) return { valid: false, reason: 'empty' };
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { valid: false, reason: 'non_positive' };
  }
  const normalized = roundOfferAmount(parsed, currency);
  const normalizedListed = roundOfferAmount(listedPrice, currency);
  if (normalized <= 0) {
    return { valid: false, reason: 'non_positive' };
  }
  if (normalizedListed > 0 && normalized > normalizedListed) {
    return { valid: false, reason: 'exceeds_listed' };
  }
  return { valid: true, amount: normalized };
}

export function computeDiscountPercent(
  offerAmount: number,
  listedPrice: number
): number | null {
  if (!Number.isFinite(offerAmount) || !Number.isFinite(listedPrice) || listedPrice <= 0) {
    return null;
  }
  if (offerAmount >= listedPrice) return null;
  const pct = Math.round(((listedPrice - offerAmount) / listedPrice) * 100);
  return pct > 0 ? pct : null;
}

/**
 * Formats remaining time until expiresAtIso as HH:MM:SS.
 * Returns null if already expired.
 */
export function formatHoldCountdown(
  expiresAtIso: string,
  nowMs: number = Date.now()
): string | null {
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) return null;
  const diffSec = Math.floor((expiresMs - nowMs) / 1000);
  if (diffSec <= 0) return null;
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function isNegotiatedPriceActive(
  hold: { status?: string; expiresAt?: string } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!hold || hold.status !== 'active' || !hold.expiresAt) return false;
  const ms = Date.parse(hold.expiresAt);
  return Number.isFinite(ms) && ms > nowMs;
}
