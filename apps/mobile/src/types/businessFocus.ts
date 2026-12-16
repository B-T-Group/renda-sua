/** What a business does. `both` gets one Home with Sell | Rent tabs. */
export const BUSINESS_FOCUS_VALUES = ['sell_items', 'rent_items', 'both'] as const;

export type BusinessFocus = (typeof BUSINESS_FOCUS_VALUES)[number];

/** Unknown or missing values fall back to the column default (sell_items). */
export function normalizeBusinessFocus(value: unknown): BusinessFocus {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'sell_items' || raw === 'rent_items' || raw === 'both') return raw;
  return 'sell_items';
}

/** Sell chrome (orders, items) for sell_items and both. */
export function sellsItems(focus: unknown): boolean {
  return normalizeBusinessFocus(focus) !== 'rent_items';
}

/** Rent chrome (requests, rentals) for rent_items and both. */
export function rentsItems(focus: unknown): boolean {
  const f = normalizeBusinessFocus(focus);
  return f === 'rent_items' || f === 'both';
}
