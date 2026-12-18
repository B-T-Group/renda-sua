import { isFoodCategoryName } from './food-item-availability.mapper';

/**
 * Helpers for the durable cooked-food item flag (items.is_cooked_food).
 * Prefer this over category-name checks for payment and stock behavior.
 */

export function isCookedFoodItem(item: {
  is_cooked_food?: boolean | null;
} | null | undefined): boolean {
  return item?.is_cooked_food === true;
}

export type CookedFoodLine = {
  is_cooked_food?: boolean | null;
  item_sub_category?: {
    item_category?: { name?: string | null } | null;
  } | null;
} | null | undefined;

/**
 * True when a line is cooked food. Food category wins over an explicit
 * `is_cooked_food: false` (same rule as stock) so mis-flagged dishes still
 * skip reservation deposits and use pay-after-confirm.
 */
export function lineIsCookedFood(line: CookedFoodLine): boolean {
  if (!line) return false;
  if (line.is_cooked_food === true) return true;
  if (isFoodCategoryName(line.item_sub_category?.item_category?.name)) {
    return true;
  }
  return false;
}

/** True when every line is cooked food (empty list is false). */
export function everyLineIsCookedFood(lines: CookedFoodLine[]): boolean {
  if (!lines.length) return false;
  return lines.every((line) => lineIsCookedFood(line));
}

/**
 * True when any line is cooked food (flag preferred; category is legacy
 * fallback when the flag is unset or wrongly false).
 */
export function anyLineIsCookedFood(lines: CookedFoodLine[]): boolean {
  return lines.some((line) => lineIsCookedFood(line));
}

/**
 * Checkout snapshot: delivery or pickup where every catalog line is cooked food.
 * Used for MoMo pay-after-merchant-confirm and to skip reservation deposits.
 */
export function isCookedFoodFulfillmentOrder(params: {
  fulfillmentMethod?: string | null;
  itemFlags: Array<CookedFoodLine>;
}): boolean {
  const method = params.fulfillmentMethod;
  if (method !== 'pickup' && method !== 'delivery') return false;
  return everyLineIsCookedFood(params.itemFlags);
}

/**
 * Checkout snapshot: ASAP pickup where every catalog line is cooked food.
 * Callers pass fulfillment_method === 'pickup' and the item flags from the cart.
 * Keeps is_cooked_food_pickup / no-PIN complete path pickup-only.
 */
export function isCookedFoodPickupOrder(params: {
  fulfillmentMethod?: string | null;
  itemFlags: Array<CookedFoodLine>;
}): boolean {
  if (params.fulfillmentMethod !== 'pickup') return false;
  return everyLineIsCookedFood(params.itemFlags);
}

/** A checkout line plus the restaurant setting of the location that sells it. */
export type EatInLine =
  | CookedFoodLine
  | (NonNullable<CookedFoodLine> & {
      location_is_restaurant?: boolean | null;
    });

/**
 * Eat-in lines: every line is cooked food, or every line is sold by a location
 * marked as a restaurant (business_locations.is_restaurant). Restaurant menus
 * also sell shop-lane drinks and alcohol, which are not cooked food but are
 * ordered to a table together with the dishes. Empty list is false.
 */
export function linesAllowEatIn(lines: Array<EatInLine>): boolean {
  if (!lines.length) return false;
  if (everyLineIsCookedFood(lines as CookedFoodLine[])) return true;
  return lines.every(
    (line) =>
      !!line &&
      (line as { location_is_restaurant?: boolean | null })
        .location_is_restaurant === true
  );
}

/**
 * True when a requested eat-in flag is allowed to be stored: pickup, and the
 * lines are cooked food or all come from restaurant locations.
 */
export function eatInRequestAllowed(params: {
  requested?: boolean | null;
  fulfillmentMethod?: string | null;
  itemFlags: Array<EatInLine>;
}): boolean {
  if (params.requested !== true) return true;
  if (params.fulfillmentMethod !== 'pickup') return false;
  return linesAllowEatIn(params.itemFlags);
}

/** Kitchen refused a table and the customer has not paid yet. */
export function shouldClearEatInForTakeOut(order: {
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
}): boolean {
  return order.eat_in === true && order.eat_in_unavailable === true;
}

/**
 * Post-create cooked-food check from the ORDER snapshot only (never the location).
 *
 * - `is_cooked_food_pickup` wins (durable pickup snapshot).
 * - When order lines carry the `order_items.is_cooked_food` snapshot (#383), the order is
 *   cooked only if every line is.
 * - When lines are not loaded, fall back to the pre-location-flag invariant: every
 *   `pay_after_merchant_confirm` order was a cooked-food order.
 *
 * Use this (not `pay_after_merchant_confirm`) for cooked-only behaviour: ready-in prompt,
 * auto-prepare / auto-mark-ready, the business-cancel block and fail-pickup.
 */
export function isCookedFoodOrderSnapshot(order: {
  is_cooked_food_pickup?: boolean | null;
  pay_after_merchant_confirm?: boolean | null;
  order_items?: Array<{ is_cooked_food?: boolean | null }> | null;
}): boolean {
  if (order.is_cooked_food_pickup === true) return true;
  const lines = order.order_items;
  if (
    Array.isArray(lines) &&
    lines.length > 0 &&
    lines.every((l) => typeof l?.is_cooked_food === 'boolean')
  ) {
    return lines.every((l) => l.is_cooked_food === true);
  }
  return order.pay_after_merchant_confirm === true;
}
