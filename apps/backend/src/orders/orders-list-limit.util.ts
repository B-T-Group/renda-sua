/** Largest page a client may ask GET /orders for. */
export const MAX_ORDERS_LIST_LIMIT = 200;

/**
 * Optional `limit` on GET /orders. Missing or invalid means the full list
 * (unchanged behaviour); a number is clamped to 1..MAX_ORDERS_LIST_LIMIT.
 */
export function parseOrdersListLimit(raw?: string | null): number | undefined {
  if (raw == null || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(MAX_ORDERS_LIST_LIMIT, Math.max(1, Math.floor(value)));
}
