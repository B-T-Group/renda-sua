/**
 * Orders tab layout, from the window width (not the device), so it follows rotation,
 * split-screen and web resizing:
 * - compact (< 700): slim two-line rows with the main action on the right.
 * - table (700 to 999): one dense row per order with columns, like iPad portrait.
 * - wide (1000+): the same table with the extra detail columns (area, what you earn).
 */
export type OrdersListLayout = 'compact' | 'table' | 'wide';

export const ORDERS_TABLE_MIN_WIDTH = 700;
export const ORDERS_WIDE_MIN_WIDTH = 1000;

export function ordersListLayoutFor(width: number): OrdersListLayout {
  if (!Number.isFinite(width) || width < ORDERS_TABLE_MIN_WIDTH) return 'compact';
  return width >= ORDERS_WIDE_MIN_WIDTH ? 'wide' : 'table';
}
