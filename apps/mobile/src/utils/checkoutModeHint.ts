import type { CartLine } from '../types/cart';

export type CheckoutModeHint = {
  locationId: string;
  mode: 'delivery' | 'pickup' | 'eat_in';
} | null;

/**
 * The restaurant page's order mode to preselect at cart checkout, or null.
 * Only when the cart holds just that restaurant's dishes (a mixed cart keeps the
 * checkout default). A method passed in the route (reorder) always wins.
 */
export function checkoutPrefillFromHint(
  hint: CheckoutModeHint,
  lines: Pick<CartLine, 'businessLocationId'>[],
  routeFulfillmentMethod?: string
): { fulfillment: 'delivery' | 'pickup'; eatIn: boolean } | null {
  if (routeFulfillmentMethod || !hint || lines.length === 0) return null;
  if (!lines.every((l) => l.businessLocationId === hint.locationId)) return null;
  if (hint.mode === 'delivery') return { fulfillment: 'delivery', eatIn: false };
  return { fulfillment: 'pickup', eatIn: hint.mode === 'eat_in' };
}
