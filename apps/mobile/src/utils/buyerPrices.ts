/**
 * What a client sees is always the buyer price (business price + Rendasua commission).
 *
 * The API keeps the merchant fields (selling_price, original_price, discounted_price, variant
 * price) unchanged and adds client_price, client_original_price and client_discounted_price next
 * to them. Client screens render selling_price / original_price / discounted_price, so every
 * API response is passed through this adapter once, at the HTTP boundary: where a row carries a
 * buyer price, the displayed field takes its value. Business screens use other endpoints that
 * never carry client_* fields, so they keep showing the merchant price.
 */
const MAX_DEPTH = 9;

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Swaps merchant prices for buyer prices in place wherever the API sent a client_price. */
export function applyBuyerPrices<T>(value: T, depth = 0): T {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (const entry of value) applyBuyerPrices(entry, depth + 1);
    return value;
  }
  const row = value as Record<string, unknown>;
  const client = finite(row.client_price);
  if (client !== null) {
    // Listing rows and location overrides carry selling_price; catalog variants carry price.
    if ('selling_price' in row) row.selling_price = client;
    else if ('price' in row) row.price = client;
    const original = finite(row.client_original_price);
    if (original !== null && 'original_price' in row) row.original_price = original;
    const discounted = finite(row.client_discounted_price);
    if (discounted !== null && 'discounted_price' in row) row.discounted_price = discounted;
  }
  for (const key of Object.keys(row)) {
    const child = row[key];
    if (child !== null && typeof child === 'object') applyBuyerPrices(child, depth + 1);
  }
  return value;
}
