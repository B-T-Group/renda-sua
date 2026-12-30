export const CASH_AT_PICKUP_PAYMENT_METHOD = 'cash_at_pickup' as const;
export type CheckoutPaymentMethodChoice = 'online' | 'cash_at_pickup';

export const CASH_AT_PICKUP_DISPUTE_WINDOW_HOURS = 24;

export const CASH_PICKUP_BLOCKER_CODES = new Set<string>([
  'CASH_PICKUP_PHONE_UNVERIFIED',
  'CASH_PICKUP_MAX_OPEN_ORDERS',
  'CASH_PICKUP_COOLDOWN',
  'CASH_PICKUP_DISABLED',
  'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
  'CASH_ONLY_MARKET_PICKUP_ONLY',
  'CASH_AT_PICKUP_NOT_ENABLED',
  'CASH_AT_PICKUP_PICKUP_ONLY',
  'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED',
]);

export interface CashPickupBlockerLike {
  code: string;
  message: string;
}

export interface BuyerReliabilitySummary {
  completed_orders_count: number;
  noshow_strikes_90d: number;
  is_new_buyer: boolean;
}

export function isCashAtPickupOrder(
  order: { payment_method?: string | null } | null | undefined
): boolean {
  return order?.payment_method === CASH_AT_PICKUP_PAYMENT_METHOD;
}

export function isCashOnlyVerificationStatus(
  status:
    | {
        paymentRail?: string | null;
        cashOnlyMarket?: boolean | null;
        hasActiveOnlineRail?: boolean | null;
      }
    | null
    | undefined
): boolean {
  if (!status) return false;
  return (
    status.paymentRail === 'cash_only' ||
    status.cashOnlyMarket === true ||
    status.hasActiveOnlineRail === false
  );
}

/**
 * Resolves the effective payment method sent to preflight and order creation.
 * - Delivery orders always use online payment (Cash at Pickup is pickup / eat-in only).
 * - In cash-only markets (no active online rail), pickup / eat-in orders always use cash_at_pickup.
 * - In online-ready markets, honors the buyer's toggle when Cash at Pickup is eligible.
 */
export function resolveCheckoutPaymentMethodChoice(params: {
  fulfillment: 'delivery' | 'pickup';
  selected: CheckoutPaymentMethodChoice;
  cashOnlyMarket?: boolean;
  hasActiveOnlineRail?: boolean;
  cashAtPickupEligible?: boolean;
}): CheckoutPaymentMethodChoice {
  if (params.fulfillment !== 'pickup') {
    return 'online';
  }
  if (params.cashOnlyMarket === true || params.hasActiveOnlineRail === false) {
    return 'cash_at_pickup';
  }
  if (params.selected === 'cash_at_pickup' && params.cashAtPickupEligible !== false) {
    return 'cash_at_pickup';
  }
  return 'online';
}

export function findCashPickupBlocker(
  blockingErrors: readonly CashPickupBlockerLike[] | null | undefined
): CashPickupBlockerLike | null {
  if (!blockingErrors || blockingErrors.length === 0) return null;
  return (
    blockingErrors.find((b) => CASH_PICKUP_BLOCKER_CODES.has(b.code)) ?? null
  );
}

export function formatCashPickupBlockerMessage(
  blocker: CashPickupBlockerLike,
  t: (key: string, defaultValue: string, options?: Record<string, unknown>) => string
): string {
  switch (blocker.code) {
    case 'CASH_PICKUP_PHONE_UNVERIFIED':
      return t(
        'checkout.cashAtPickup.blockers.phoneUnverified',
        'Verify your phone number to place Cash at Pickup orders.'
      );
    case 'CASH_PICKUP_MAX_OPEN_ORDERS':
      return t(
        'checkout.cashAtPickup.blockers.maxOpenOrders',
        'You already have 2 open Cash at Pickup orders. Complete or cancel an existing order before placing another.'
      );
    case 'CASH_PICKUP_COOLDOWN':
      return t(
        'checkout.cashAtPickup.blockers.cooldown',
        'Cash at Pickup is temporarily paused on your account due to missed pickups.'
      );
    case 'CASH_PICKUP_DISABLED':
      return t(
        'checkout.cashAtPickup.blockers.disabled',
        'Cash at Pickup is disabled on your account due to repeated missed pickups. You can still pay online where available.'
      );
    case 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED':
      return t(
        'checkout.cashAtPickup.blockers.maxAmountExceeded',
        'This order exceeds this store’s Cash at Pickup limit. Pay online or reduce the order amount.'
      );
    case 'CASH_ONLY_MARKET_PICKUP_ONLY':
      return t(
        'checkout.cashAtPickup.blockers.cashOnlyPickupOnly',
        'Online payments are coming soon in this market. Switch to Store Pickup to pay cash at the store.'
      );
    case 'CASH_AT_PICKUP_NOT_ENABLED':
      return t(
        'checkout.cashAtPickup.blockers.notEnabled',
        'This store does not accept Cash at Pickup for this order.'
      );
    case 'CASH_AT_PICKUP_PICKUP_ONLY':
      return t(
        'checkout.cashAtPickup.blockers.pickupOnly',
        'Cash at Pickup is only available for store pickup and eat-in orders.'
      );
    case 'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED':
      return t(
        'checkoutBlockers.CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED',
        'Cash at Pickup is not available for orders sent to someone else abroad.'
      );
    default:
      return t(
        'checkoutBlockers.CHECKOUT_BLOCKED',
        'Checkout could not proceed. Please review your order and try again.'
      );
  }
}

export interface BuyerReliabilityBadge {
  label: string;
  color: 'success' | 'info' | 'warning' | 'error';
}

export function getBuyerReliabilityBadge(
  reliability: BuyerReliabilitySummary | null | undefined,
  t: (key: string, defaultValue: string, options?: Record<string, unknown>) => string
): BuyerReliabilityBadge | null {
  if (!reliability) return null;
  const strikes = Number(reliability.noshow_strikes_90d) || 0;
  const completed = Number(reliability.completed_orders_count) || 0;

  if (strikes >= 2) {
    return {
      label: t(
        'orders.cashAtPickup.reliability.multipleNoShows',
        '{{count}} no-shows (90d)',
        { count: strikes }
      ),
      color: 'error',
    };
  }
  if (strikes === 1) {
    return {
      label: t(
        'orders.cashAtPickup.reliability.oneNoShow',
        '1 no-show (90d)'
      ),
      color: 'warning',
    };
  }
  if (reliability.is_new_buyer || completed === 0) {
    return {
      label: t('orders.cashAtPickup.reliability.newBuyer', 'New buyer'),
      color: 'info',
    };
  }
  return {
    label: t(
      'orders.cashAtPickup.reliability.reliable',
      'Reliable buyer · {{count}} completed',
      { count: completed }
    ),
    color: 'success',
  };
}

export function isWithinStrikeDisputeWindow(
  recordedAtIso: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!recordedAtIso) return false;
  const recordedMs = Date.parse(recordedAtIso);
  if (!Number.isFinite(recordedMs)) return false;
  const diffMs = now.getTime() - recordedMs;
  return (
    diffMs >= 0 &&
    diffMs <= CASH_AT_PICKUP_DISPUTE_WINDOW_HOURS * 60 * 60 * 1000
  );
}
