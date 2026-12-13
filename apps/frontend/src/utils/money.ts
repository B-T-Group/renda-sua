/**
 * One money style for the whole app.
 * FCFA (XAF, XOF): the amount first, then FCFA. English groups with commas (`12,000 FCFA`),
 * French with a non-breaking space (`12 000 FCFA`).
 * CAD and USD: `25.00 CAD` / `25.00 USD` in English (amount first, 2026-12-12); in French `25,00 $CA` for CAD
 * and `25,00 $` for USD.
 * Any other code: `25.00 EUR`.
 */
import i18n from 'i18next';

export const NBSP = '\u00A0';

function currentLanguage(): string {
  return (i18n && typeof i18n.language === 'string' && i18n.language) || 'en';
}

export type MoneyParts = {
  /** Digits only, grouped, no sign. */
  amount: string;
  /** FCFA, $, or the ISO code. */
  unit: string;
  /** Always false now: every unit follows the amount. */
  unitFirst: boolean;
  negative: boolean;
  /** The whole label, for plain text and screen readers. */
  text: string;
};

export function isFcfaCurrency(currency?: string | null): boolean {
  const code = (currency || 'XAF').trim().toUpperCase();
  return code === 'XAF' || code === 'XOF' || code === 'FCFA';
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const n = Number(value.replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function group(intDigits: string, sep: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

export function moneyParts(
  amount: number | string | null | undefined,
  currency?: string | null,
  locale = currentLanguage()
): MoneyParts {
  const value = toNumber(amount);
  const negative = value < 0;
  const abs = Math.abs(value);
  const sign = negative ? '-' : '';
  const fr = (locale || '').toLowerCase().startsWith('fr');

  if (isFcfaCurrency(currency)) {
    const digits = group(String(Math.round(abs)), fr ? NBSP : ',');
    return { amount: digits, unit: 'FCFA', unitFirst: false, negative, text: `${sign}${digits}${NBSP}FCFA` };
  }

  const code = (currency || '').trim().toUpperCase();
  const [int, dec] = abs.toFixed(2).split('.');
  if (code === 'CAD' || code === 'USD') {
    if (fr) {
      const digits = `${group(int, NBSP)},${dec}`;
      const unit = code === 'CAD' ? '$CA' : '$';
      return { amount: digits, unit, unitFirst: false, negative, text: `${sign}${digits}${NBSP}${unit}` };
    }
    // English: amount first, then the code (Samuel 2026-12-12): "100.00 CAD".
    const digits = `${group(int, ',')}.${dec}`;
    return { amount: digits, unit: code, unitFirst: false, negative, text: `${sign}${digits}${NBSP}${code}` };
  }
  const digits = fr ? `${group(int, NBSP)},${dec}` : `${group(int, ',')}.${dec}`;
  return { amount: digits, unit: code || 'XAF', unitFirst: false, negative, text: `${sign}${digits}${NBSP}${code}` };
}

export function formatMoney(
  amount: number | string | null | undefined,
  currency?: string | null,
  locale = currentLanguage()
): string {
  return moneyParts(amount, currency, locale).text;
}

/** Placeholder to pass as `{{price}}` so a translated sentence can host a styled amount. */
export const MONEY_SLOT = '\u2063MONEY\u2063';

export function splitMoneyTemplate(template: string): [string, string] | null {
  const i = template.indexOf(MONEY_SLOT);
  if (i < 0) return null;
  return [template.slice(0, i), template.slice(i + MONEY_SLOT.length)];
}
