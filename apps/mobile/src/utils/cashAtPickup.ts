import type { TFunction } from 'i18next';
import type {
  CheckoutBlocker,
  CheckoutPaymentMethod,
  FulfillmentMethod,
  ResolvedCheckoutConfig,
} from '../types/checkout';
import type { BuyerReliabilitySummary } from '../types/agent';

export const CASH_AT_PICKUP_PAYMENT_METHOD = 'cash_at_pickup' as const;
export const CASH_AT_PICKUP_DISPUTE_WINDOW_MS = 24 * 60 * 60 * 1000;

export const CASH_AT_PICKUP_BLOCKER_CODES = new Set<string>([
  'CASH_PICKUP_PHONE_UNVERIFIED',
  'CASH_PICKUP_MAX_OPEN_ORDERS',
  'CASH_PICKUP_COOLDOWN',
  'CASH_PICKUP_DISABLED',
  'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
  'CASH_ONLY_MARKET_PICKUP_ONLY',
  'CASH_AT_PICKUP_PICKUP_ONLY',
  'CASH_AT_PICKUP_NOT_ENABLED',
  'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED',
]);

export function isCashAtPickupOrder(
  order: { payment_method?: string | null } | null | undefined
): boolean {
  return order?.payment_method === CASH_AT_PICKUP_PAYMENT_METHOD;
}

export function isCashOnlyMarket(
  config: { cash_only_market?: boolean | null } | null | undefined
): boolean {
  return config?.cash_only_market === true;
}

export function isCashAtPickupBlockerCode(code: string | null | undefined): boolean {
  return Boolean(code && CASH_AT_PICKUP_BLOCKER_CODES.has(code));
}

export function resolveEffectivePaymentMethod(params: {
  fulfillment: FulfillmentMethod;
  config: ResolvedCheckoutConfig | null | undefined;
  selectedMethod: CheckoutPaymentMethod;
}): CheckoutPaymentMethod {
  const { fulfillment, config, selectedMethod } = params;
  if (fulfillment !== 'pickup') return 'online';
  if (config?.cash_only_market) return 'cash_at_pickup';
  if (selectedMethod === 'cash_at_pickup') {
    if (config && config.cash_at_pickup_eligible === false) return 'online';
    return 'cash_at_pickup';
  }
  return 'online';
}

export function getCashAtPickupBlockerCopy(
  blocker: CheckoutBlocker | null | undefined,
  t: TFunction
): { title: string; body: string } | null {
  if (!blocker) return null;
  switch (blocker.code) {
    case 'CASH_PICKUP_PHONE_UNVERIFIED':
      return {
        title: t(
          'cashAtPickup.blockers.phoneUnverifiedTitle',
          'Verify your phone for Cash at Pickup'
        ),
        body: t(
          'cashAtPickup.blockers.phoneUnverifiedBody',
          'Confirm your phone number to place Cash at Pickup orders.'
        ),
      };
    case 'CASH_PICKUP_MAX_OPEN_ORDERS':
      return {
        title: t(
          'cashAtPickup.blockers.maxOpenOrdersTitle',
          'Active Cash at Pickup limit reached'
        ),
        body: t(
          'cashAtPickup.blockers.maxOpenOrdersBody',
          'You can have up to 2 open Cash at Pickup orders at a time. Complete or pick up an existing order first.'
        ),
      };
    case 'CASH_PICKUP_COOLDOWN':
      return {
        title: t(
          'cashAtPickup.blockers.cooldownTitle',
          'Cash at Pickup temporarily paused'
        ),
        body:
          blocker.message ||
          t(
            'cashAtPickup.blockers.cooldownBody',
            'Cash at Pickup is paused on your account for 14 days following recent no-shows.'
          ),
      };
    case 'CASH_PICKUP_DISABLED':
      return {
        title: t(
          'cashAtPickup.blockers.disabledTitle',
          'Cash at Pickup unavailable'
        ),
        body: t(
          'cashAtPickup.blockers.disabledBody',
          'Cash at Pickup is disabled on your account after repeated no-shows. You can still pay online where available.'
        ),
      };
    case 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED':
      return {
        title: t(
          'cashAtPickup.blockers.maxAmountTitle',
          'Order exceeds store cash limit'
        ),
        body:
          blocker.message ||
          t(
            'cashAtPickup.blockers.maxAmountBody',
            'This store sets a maximum amount for Cash at Pickup orders. Reduce your cart or pay online.'
          ),
      };
    case 'CASH_ONLY_MARKET_PICKUP_ONLY':
      return {
        title: t(
          'cashAtPickup.blockers.cashOnlyPickupOnlyTitle',
          'Store pickup required in this market'
        ),
        body: t(
          'cashAtPickup.blockers.cashOnlyPickupOnlyBody',
          'Online delivery payment is not yet available here. Choose Store Pickup or Eat-In with Cash at Pickup (free, $0 fee).'
        ),
      };
    case 'CASH_AT_PICKUP_PICKUP_ONLY':
      return {
        title: t(
          'cashAtPickup.blockers.pickupOnlyTitle',
          'Cash at Pickup is for pickup orders'
        ),
        body: t(
          'cashAtPickup.blockers.pickupOnlyBody',
          'Switch to Store Pickup or Eat-In to pay cash at the store.'
        ),
      };
    case 'CASH_AT_PICKUP_NOT_ENABLED':
      return {
        title: t(
          'cashAtPickup.blockers.notEnabledTitle',
          'Cash at Pickup not accepted here'
        ),
        body:
          blocker.message ||
          t(
            'cashAtPickup.blockers.notEnabledBody',
            'This store does not accept Cash at Pickup. Choose online payment to continue.'
          ),
      };
    case 'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED':
      return {
        title: t(
          'cashAtPickup.blockers.diasporaTitle',
          'Cash at Pickup not available for cross-border orders'
        ),
        body: t(
          'cashAtPickup.blockers.diasporaBody',
          'Use online payment when ordering from abroad.'
        ),
      };
    default:
      return null;
  }
}

export type BuyerReliabilityTone = 'verified' | 'new' | 'caution';

export interface BuyerReliabilityBadgeModel {
  tone: BuyerReliabilityTone;
  labelKey: string;
  defaultLabel: string;
  count?: number;
}

export function resolveBuyerReliabilityBadge(
  reliability: BuyerReliabilitySummary | null | undefined
): BuyerReliabilityBadgeModel | null {
  if (!reliability) return null;
  if (reliability.noshow_strikes_90d > 0) {
    return {
      tone: 'caution',
      labelKey:
        reliability.noshow_strikes_90d === 1
          ? 'cashAtPickup.reliability.priorNoShowOne'
          : 'cashAtPickup.reliability.priorNoShowMany',
      defaultLabel:
        reliability.noshow_strikes_90d === 1
          ? '1 prior no-show'
          : String(reliability.noshow_strikes_90d) + ' prior no-shows',
      count: reliability.noshow_strikes_90d,
    };
  }
  if (reliability.completed_orders_count > 0) {
    return {
      tone: 'verified',
      labelKey:
        reliability.completed_orders_count === 1
          ? 'cashAtPickup.reliability.verifiedOne'
          : 'cashAtPickup.reliability.verifiedMany',
      defaultLabel:
        reliability.completed_orders_count === 1
          ? 'Verified · 1 order'
          : 'Verified · ' + String(reliability.completed_orders_count) + ' orders',
      count: reliability.completed_orders_count,
    };
  }
  if (reliability.is_new_buyer) {
    return {
      tone: 'new',
      labelKey: 'cashAtPickup.reliability.newBuyer',
      defaultLabel: 'New buyer',
    };
  }
  return null;
}

export function formatNoshowCountdown(
  opensAt: string | null | undefined,
  nowMs: number = Date.now()
): string | null {
  if (!opensAt) return null;
  const targetMs = Date.parse(opensAt);
  if (!Number.isFinite(targetMs)) return null;
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) return null;
  const totalMinutes = Math.ceil(remainingMs / 60000);
  if (totalMinutes < 60) {
    return String(totalMinutes) + ' min';
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? String(hours) + 'h ' + String(mins) + 'm' : String(hours) + 'h';
}

export function canDisputeCashStrike(
  order: {
    payment_method?: string | null;
    current_status?: string | null;
    updated_at?: string | null;
    cash_pickup_strike?: {
      created_at?: string | null;
      disputed_at?: string | null;
      status?: string | null;
    } | null;
  } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!order || !isCashAtPickupOrder(order)) return false;
  if (order.current_status !== 'cancelled') return false;
  if (order.cash_pickup_strike?.disputed_at) return false;
  if (
    order.cash_pickup_strike?.status === 'disputed' ||
    order.cash_pickup_strike?.status === 'forgiven'
  ) {
    return false;
  }
  const ts = order.cash_pickup_strike?.created_at ?? order.updated_at;
  if (!ts) return true;
  const recordedMs = Date.parse(ts);
  if (!Number.isFinite(recordedMs)) return true;
  return nowMs - recordedMs <= CASH_AT_PICKUP_DISPUTE_WINDOW_MS;
}

/**
 * Merchant-facing cash amount to collect at pickup.
 * NEVER includes client service_fee (which is $0 on Cash at Pickup anyway).
 */
export function resolveMerchantCashCollectAmount(order: {
  business_net_total?: number | null;
  subtotal?: number | null;
  total_amount?: number | null;
}): number {
  if (
    typeof order.business_net_total === 'number' &&
    Number.isFinite(order.business_net_total) &&
    order.business_net_total > 0
  ) {
    return order.business_net_total;
  }
  if (
    typeof order.subtotal === 'number' &&
    Number.isFinite(order.subtotal) &&
    order.subtotal > 0
  ) {
    return order.subtotal;
  }
  return Number(order.total_amount ?? 0);
}
