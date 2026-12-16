/** Price handling for the "Review AI suggestions" screen (sale items). */

/** Parses what a seller typed ("12 500", "12,5", "12.50"). Null when not a positive number. */
export function parsePriceInput(text: string): number | null {
  const cleaned = text.replace(/[\s\u00A0]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 && n <= 99999999 ? n : null;
}

export function priceToInput(price: number | string | null | undefined): string {
  if (price == null || price === '') return '';
  const n = Number(price);
  return Number.isFinite(n) ? String(n) : '';
}

export type PriceChoice =
  | { kind: 'keep' }
  | { kind: 'invalid' }
  | { kind: 'change'; price: number };

/** Keep the current price unless the seller typed a different, valid one. */
export function resolvePriceChoice(
  text: string,
  current: number | string | null | undefined
): PriceChoice {
  const parsed = parsePriceInput(text);
  if (parsed == null) {
    return text.trim() === '' && current == null ? { kind: 'keep' } : { kind: 'invalid' };
  }
  return current != null && Number(current) === parsed
    ? { kind: 'keep' }
    : { kind: 'change', price: parsed };
}

/** Code shown after the amount in the input; FCFA for XAF/XOF. */
export function priceCurrencyLabel(currency: string | null | undefined): string {
  const code = (currency || 'XAF').trim().toUpperCase();
  return code === 'XAF' || code === 'XOF' ? 'FCFA' : code;
}
