/** What a business does: sell products, rent items, or both. */
export const BUSINESS_MAIN_INTERESTS = ['sell_items', 'rent_items', 'both'] as const;

export type BusinessMainInterest = (typeof BUSINESS_MAIN_INTERESTS)[number];

export function isBusinessMainInterest(value: unknown): value is BusinessMainInterest {
  return (
    value === 'sell_items' || value === 'rent_items' || value === 'both'
  );
}

/** Unknown or missing values fall back to the column default (sell_items). */
export function normalizeBusinessMainInterest(value: unknown): BusinessMainInterest {
  return isBusinessMainInterest(value) ? value : 'sell_items';
}

/** Sell chrome (orders, items) applies to sell_items and both. */
export function sellsItems(value: unknown): boolean {
  return normalizeBusinessMainInterest(value) !== 'rent_items';
}

/** Rent chrome (requests, rentals) applies to rent_items and both. */
export function rentsItems(value: unknown): boolean {
  const mi = normalizeBusinessMainInterest(value);
  return mi === 'rent_items' || mi === 'both';
}

/**
 * Timestamp for businesses.main_interest_confirmed_at when the business
 * explicitly chose a focus; null when the value is missing or invalid (the
 * column default applies, and the app asks once on Home).
 */
export function explicitMainInterestConfirmedAt(
  raw: unknown,
  now: Date = new Date()
): string | null {
  return isBusinessMainInterest(raw) ? now.toISOString() : null;
}
