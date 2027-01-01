/**
 * Localized buyer-facing copy for checkout blocker codes.
 * Keep the codes in sync with the backend checkout preflight service.
 */
export const CHECKOUT_BLOCKER_MESSAGES = {
  MERCHANT_PAUSED:
    'This merchant is temporarily not accepting orders. Please try again later.',
  MERCHANT_NOT_ACCEPTING_ORDERS:
    'This merchant is currently completing account setup and is not yet accepting orders.',
  MERCHANT_CLOSED:
    'This merchant is closed right now. Choose a delivery or pickup time when they are open.',
  INVENTORY_FETCH_FAILED:
    'Could not load product information. Please try again.',
  INVENTORY_NOT_FOUND: 'One or more items are not available.',
  ITEM_NOT_FOUND: 'One or more items were not found or are unavailable.',
  ITEM_UNAVAILABLE: 'One or more items are not currently available.',
  EXPORT_AVAILABLE_ITEM:
    'This item cannot be purchased. Submit interest instead.',
  LOCATION_PAYMENTS_COMING_SOON:
    'This item is not available for purchase yet. Payments at this location are coming soon.',
  FOOD_ITEM_CLOSED: 'One or more dishes are not being served right now.',
  FOOD_ITEM_SOLD_OUT: 'One or more dishes are sold out for today.',
  COOKED_FOOD_STORE_CLOSED:
    'This merchant is closed right now. Choose a delivery or pickup time when they are open.',
  UNSUPPORTED_COUNTRY_COMBINATION:
    'The selected items are not available for delivery in your shopping country.',
  MIXED_COUNTRY_CART:
    'Your cart contains items from different countries. Please check out items from one country at a time.',
  RECIPIENT_ADDRESS_REQUIRED:
    'Select or enter the recipient address in the destination country.',
  DIASPORA_REQUIRES_PAY_NOW:
    'Orders paid from abroad must be paid online at checkout.',
  MIXED_PAYMENT_RAILS:
    'Your cart contains items from sellers that use different payment methods. Please check out items from one seller at a time.',
  MIXED_COMMISSION_PRICING_MODES:
    'Your cart contains items from locations with different pricing models. Please place separate orders for each location.',
  CASH_AT_PICKUP_PICKUP_ONLY:
    'Cash at Pickup is only available for store pickup and eat-in orders.',
  CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED:
    'Cash at Pickup is not available for orders sent to someone else abroad.',
  CASH_AT_PICKUP_NOT_ENABLED:
    'This store does not accept Cash at Pickup for this order.',
  CASH_ONLY_MARKET_PICKUP_ONLY:
    'Online delivery payment is not yet available here. Choose Store Pickup or Eat-In with Cash at Pickup.',
  CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED:
    'This order exceeds this store’s Cash at Pickup limit. Pay online or reduce the order amount.',
  CASH_PICKUP_MAX_OPEN_ORDERS:
    'You already have the maximum number of open Cash at Pickup orders.',
  CASH_PICKUP_COOLDOWN:
    'Cash at Pickup is temporarily paused on your account due to missed pickups.',
  CASH_PICKUP_DISABLED:
    'Cash at Pickup is disabled on your account after repeated no-shows. You can still pay online where available.',
  NO_PAYMENT_TIMING_AVAILABLE:
    'No payment options are available for these items. Please contact support.',
  PAY_AT_DELIVERY_UNAVAILABLE:
    'Pay at delivery is not available for all items in this order.',
  PAY_AT_PICKUP_UNAVAILABLE:
    'Pay at pickup is not available for all items in this order.',
  PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED:
    'Pay at delivery is not supported for card payment sellers.',
  PAY_AT_PICKUP_STRIPE_NOT_SUPPORTED:
    'Pay at pickup is not supported for card payment sellers. Pay online when placing your order.',
  PICKUP_UNAVAILABLE:
    'Store pickup is not available for all items in this order.',
  SHIPPING_UNAVAILABLE:
    'Carrier shipping is not available for all items in this order.',
  SHIPPING_REQUIRES_PAY_NOW:
    'Carrier shipping requires payment at checkout (pay online).',
  INSUFFICIENT_STOCK:
    'There is not enough stock for one or more items. Reduce the quantity or remove those items.',
  MOBILE_MONEY_PHONE_UNSUPPORTED:
    'The phone number provided is not supported for Mobile Money payments in this country.',
  ITEM_VARIANT_INVALID:
    'The selected option is invalid for this product. Please choose another option.',
  ITEM_VARIANT_MISMATCH:
    'The selected option is invalid for this product. Please choose another option.',
  RECIPIENT_CONTACT_REQUIRED:
    'A recipient name and phone number are required when sending to someone else.',
  RECIPIENT_PHONE_INVALID_FOR_COUNTRY:
    'The recipient phone number is not valid for the delivery country.',
  RECIPIENT_PHONE_COUNTRY_MISMATCH:
    'The recipient phone number must be a local number in the country where the order is delivered or picked up.',
  DELIVERY_COUNTRY_MISMATCH:
    'Your delivery address is not in a country where these items are available. Please use another address or change the items in your cart.',
  ITEMS_REQUIRED: 'Add at least one item to continue checkout.',
  MAX_ORDER_QUANTITY_EXCEEDED:
    'You exceeded the maximum order quantity for one or more items. Please reduce the quantity.',
  CASH_AT_DELIVERY_NO_INTERNAL_AGENT:
    "Cash at Delivery is currently unavailable because no eligible delivery agent is available nearby.",
  CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED:
    "This order exceeds the limit for Cash at Delivery. Choose another payment method or reduce your order.",
  CASH_AT_DELIVERY_DELIVERY_ONLY:
    "Cash at Delivery is only available for delivery orders.",
  CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED:
    "Cash at Delivery is not available for diaspora orders paid from abroad.",
  CASH_AT_DELIVERY_BLOCKED:
    "Cash at Delivery is not available for your account.",
  CHECKOUT_BLOCKED:
    'Checkout could not proceed. Please review your order and try again.',
} as const;

// Method syntax keeps this compatible with i18next's overloaded TFunction
// and with simpler translators used by existing checkout code.
export type CheckoutTranslate = {
  translate(
    key: string,
    defaultValue: string,
    options?: Record<string, unknown>
  ): unknown;
}['translate'];

function tr(
  t: CheckoutTranslate,
  key: string,
  defaultValue: string,
  options?: Record<string, unknown>
): string {
  const value = options ? t(key, defaultValue, options) : t(key, defaultValue);
  return typeof value === 'string' ? value : defaultValue;
}

/** Returns localized copy for a known blocker code, otherwise null. */
export function translateCheckoutBlocker(
  code: string | null | undefined,
  t: CheckoutTranslate,
  merchantName?: string | null
): string | null {
  if (!code) return null;
  const name = merchantName?.trim();
  if (name && code === 'MERCHANT_PAUSED') {
    return tr(
      t,
      'checkoutBlockers.merchantPausedNamed',
      '{{name}} is temporarily not accepting orders. Please try again later.',
      { name }
    );
  }
  if (name && code === 'MERCHANT_NOT_ACCEPTING_ORDERS') {
    return tr(
      t,
      'checkoutBlockers.merchantNotAcceptingNamed',
      '{{name}} is currently completing account setup and is not yet accepting orders.',
      { name }
    );
  }
  if (!Object.prototype.hasOwnProperty.call(CHECKOUT_BLOCKER_MESSAGES, code)) {
    return null;
  }
  const known = code as keyof typeof CHECKOUT_BLOCKER_MESSAGES;
  return tr(t, 'checkoutBlockers.' + known, CHECKOUT_BLOCKER_MESSAGES[known]);
}

/** Display copy for a preflight blocker. Unknown future codes get a generic localized message. */
export function preflightBlockerText(
  blocker: { code?: string | null; message?: string | null } | null | undefined,
  t: CheckoutTranslate,
  merchantName?: string | null
): string | null {
  if (!blocker) return null;
  return (
    translateCheckoutBlocker(blocker.code, t, merchantName) ??
    tr(
      t,
      'checkoutBlockers.CHECKOUT_BLOCKED',
      CHECKOUT_BLOCKER_MESSAGES.CHECKOUT_BLOCKED
    )
  );
}
