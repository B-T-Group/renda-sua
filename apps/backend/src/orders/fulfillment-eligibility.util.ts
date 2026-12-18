import { linesAllowEatIn, type EatInLine } from '../food/cooked-food-flag.util';

/**
 * Shared fulfilment-eligibility rules. Checkout preflight evaluates them per
 * cart group; the public store header evaluates them per store ("is there at
 * least one item a shopper could order this way?"). Keep both on these helpers
 * so the store page never promises a method checkout would refuse.
 */

export type PaymentRailForEligibility = 'stripe' | 'mobile_money';

export type PickupLine = { pay_at_pickup_enabled?: boolean | null } | null | undefined;

/** Pickup is offered only when every line allows pay at pickup (createOrder rule). */
export function linesPickupEligible(lines: PickupLine[]): boolean {
  return lines.every((line) => line?.pay_at_pickup_enabled === true);
}

/** Eat in = a pickup-eligible order whose lines allow eat-in (eatInRequestAllowed). */
export function linesEatInEligible(
  lines: Array<PickupLine & EatInLine>
): boolean {
  return (
    lines.length > 0 && linesPickupEligible(lines) && linesAllowEatIn(lines)
  );
}

/**
 * Does delivery have ANY payable method? Card rail, MoMo pay-now (market flag
 * or flagged location), pay at delivery on every line, or a cooked-food /
 * pay-after-confirm group (which keeps its own pay-after path).
 */
export function deliveryHasPayableMethod(params: {
  rail: PaymentRailForEligibility;
  momoPayNowDeliveryEnabled: boolean;
  locationPayAfter: boolean;
  allPayOnDelivery: boolean;
  cookedFoodOrPayAfter: boolean;
}): boolean {
  return (
    params.rail === 'stripe' ||
    params.momoPayNowDeliveryEnabled ||
    params.locationPayAfter ||
    params.allPayOnDelivery ||
    params.cookedFoodOrPayAfter
  );
}

export interface StoreFulfillmentSummary {
  delivery: boolean;
  pickup: boolean;
  eat_in: boolean;
}

/**
 * Store-level summary: a method is offered when at least one visible item could
 * be checked out with it on its own (single-line cart through the same rules).
 */
export function storeFulfillmentSummary(params: {
  rail: PaymentRailForEligibility;
  momoPayNowDeliveryEnabled: boolean;
  locationPayAfter: boolean;
  hasItems: boolean;
  anyPayOnDeliveryItem: boolean;
  anyCookedFoodItem: boolean;
  anyPickupItem: boolean;
  anyCookedFoodPickupItem: boolean;
  /** business_locations.is_restaurant of the store. */
  locationIsRestaurant?: boolean | null;
}): StoreFulfillmentSummary {
  if (!params.hasItems) return { delivery: false, pickup: false, eat_in: false };
  return {
    delivery: deliveryHasPayableMethod({
      rail: params.rail,
      momoPayNowDeliveryEnabled: params.momoPayNowDeliveryEnabled,
      locationPayAfter: params.locationPayAfter,
      allPayOnDelivery: params.anyPayOnDeliveryItem,
      cookedFoodOrPayAfter: params.anyCookedFoodItem,
    }),
    pickup: params.anyPickupItem,
    // Restaurant locations offer eat-in on any pickup item (drinks included).
    eat_in:
      params.anyPickupItem &&
      (params.anyCookedFoodPickupItem || params.locationIsRestaurant === true),
  };
}
