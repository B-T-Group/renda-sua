/**
 * Single source of truth for deferred Pay Now + Delivery payment timing
 * (orders.pay_after_agent_assigned):
 *
 * For Mobile Money Pay Now + Delivery orders from non-restaurant locations,
 * payment is NOT initiated at order placement, merchant confirm, or READY.
 * Payment is initiated only after:
 *   1. Merchant confirms and marks READY
 *   2. A delivery agent explicitly accepts/claims and is assigned
 *
 * Scope exclusions (unchanged behaviour):
 * - Restaurant locations (business_locations.is_restaurant === true)
 * - Cooked-food orders (keep existing pay-after-merchant-confirm / placement flow)
 * - Stripe / card rail (keeps authorize-at-placement, capture-at-pickup)
 * - Wallet-covered clients & zero-amount orders (paid immediately)
 * - Diaspora orders, store pickup, carrier shipping
 * - Unified Pay on Delivery (cash_at_delivery) & legacy pay-at-delivery / cash-at-pickup
 * - Clients who have reached the repeat non-payer miss threshold (default 3)
 */

export const PAY_AFTER_AGENT_WINDOW_MINUTES_KEY =
  'pay_after_agent_assigned_window_minutes';
export const DEFAULT_PAY_AFTER_AGENT_WINDOW_MINUTES = 15;

export const PAY_AFTER_AGENT_MAX_MISSES_KEY =
  'pay_after_agent_assigned_max_misses';
export const DEFAULT_PAY_AFTER_AGENT_MAX_MISSES = 3;

export interface ResolvePayAfterAgentAssignedInput {
  fulfillment: 'delivery' | 'pickup' | 'shipping' | string;
  paymentTiming: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup' | string;
  rail: 'mobile_money' | 'stripe' | 'wallet' | string;
  isDiaspora?: boolean;
  canPayWithWallet: boolean;
  isZeroOrder: boolean;
  isCashAtDelivery?: boolean;
  isCashAtPickup?: boolean;
  payAfterMerchantConfirm: boolean;
  isRestaurantLocation: boolean;
  cookedFoodFulfillment: boolean;
  unpaidMissCount: number;
  maxMisses?: number;
}

export function isPayAfterAgentAssignedCandidate(
  input: Omit<ResolvePayAfterAgentAssignedInput, 'unpaidMissCount' | 'maxMisses'>
): boolean {
  if (input.fulfillment !== 'delivery') return false;
  if (input.paymentTiming !== 'pay_now') return false;
  if (input.rail !== 'mobile_money') return false;
  if (input.isDiaspora === true) return false;
  if (input.canPayWithWallet || input.isZeroOrder) return false;
  if (input.isCashAtDelivery || input.isCashAtPickup) return false;
  if (input.payAfterMerchantConfirm) return false;
  if (input.isRestaurantLocation) return false;
  if (input.cookedFoodFulfillment) return false;
  return true;
}

export function resolvePayAfterAgentAssigned(
  input: ResolvePayAfterAgentAssignedInput
): boolean {
  if (!isPayAfterAgentAssignedCandidate(input)) return false;
  const maxMisses =
    typeof input.maxMisses === 'number' && input.maxMisses > 0
      ? input.maxMisses
      : DEFAULT_PAY_AFTER_AGENT_MAX_MISSES;
  return (input.unpaidMissCount ?? 0) < maxMisses;
}

export function isOrderPaymentSettledOrAuthorized(
  order?: { payment_status?: string | null } | null
): boolean {
  const s = String(order?.payment_status ?? '').toLowerCase();
  return s === 'paid' || s === 'authorized';
}

export function isPayAfterAgentAssignedOrder(
  order?: { pay_after_agent_assigned?: boolean | null } | null
): boolean {
  return order?.pay_after_agent_assigned === true;
}

export function isPayAfterAgentAssignedUnpaid(
  order?: {
    pay_after_agent_assigned?: boolean | null;
    payment_status?: string | null;
  } | null
): boolean {
  return (
    isPayAfterAgentAssignedOrder(order) &&
    !isOrderPaymentSettledOrAuthorized(order)
  );
}

/**
 * Returns a publicly fetchable HTTPS image URL for rich push notifications, or null.
 */
export function sanitizePublicPushImageUrl(
  url?: string | null
): string | null {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.local')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isUniqueConstraintError(error: unknown): boolean {
  const msg = String(
    (error as { message?: string })?.message ?? error ?? ''
  ).toLowerCase();
  return (
    msg.includes('uniqueness violation') ||
    msg.includes('duplicate key') ||
    msg.includes('23505') ||
    msg.includes('mobile_payment_transactions_one_pending_order_uidx') ||
    msg.includes('mobile_payment_transactions_entity_idempotency_uidx')
  );
}
