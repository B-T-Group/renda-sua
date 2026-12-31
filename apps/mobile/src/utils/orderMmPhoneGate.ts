/** True when a MoMo-rail merchant must confirm their location payout number before accepting. */
export interface MmPhoneGateOrder {
  /** `cash_at_pickup` for Cash at Pickup orders. */
  payment_method?: string | null;
  /** `cash` for Cash at Pickup orders. */
  payment_source?: string | null;
  business_location?: {
    mobile_payment_phone?: { is_verified?: boolean } | null;
  } | null;
}

/**
 * Cash orders (Cash at Pickup) are paid in cash to the store, so the merchant's
 * Mobile Money payout number is not needed to accept them.
 */
export function isCashOrderForMmPhoneGate(
  order: Pick<MmPhoneGateOrder, 'payment_method' | 'payment_source'> | null | undefined
): boolean {
  if (!order) return false;
  const method = String(order.payment_method ?? '').trim().toLowerCase();
  const source = String(order.payment_source ?? '').trim().toLowerCase();
  return method === 'cash_at_pickup' || method === 'cash_at_delivery' || method === 'cash' || source === 'cash';
}

export function orderNeedsMmPhoneBeforeConfirm(
  order: MmPhoneGateOrder,
  isStripeRail: boolean,
  isKnownMobileMoneyRail: boolean
): boolean {
  if (isCashOrderForMmPhoneGate(order)) return false;
  if (isStripeRail) return false;
  // Unknown rail (still loading, request failed, or fetched before sign-in)
  // must not be treated as Mobile Money: Stripe-rail merchants have no
  // verified payout phone and would be blocked by this prompt.
  if (!isKnownMobileMoneyRail) return false;
  return order.business_location?.mobile_payment_phone?.is_verified !== true;
}

export const MOBILE_MONEY_PHONE_UNCONFIRMED = 'MOBILE_MONEY_PHONE_UNCONFIRMED';

/**
 * Whether a failed confirm should open the "Confirm mobile money number" prompt.
 * Never for a Stripe-rail merchant, even if the API answered
 * MOBILE_MONEY_PHONE_UNCONFIRMED.
 */
export function shouldOpenMmPhoneGateOnConfirmError(
  error: unknown,
  isStripeRail: boolean,
  order?: Pick<MmPhoneGateOrder, 'payment_method' | 'payment_source'> | null
): boolean {
  if (isCashOrderForMmPhoneGate(order)) return false;
  return !isStripeRail && isMmPhoneUnconfirmedError(error);
}

export function isMmPhoneUnconfirmedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  if (code === MOBILE_MONEY_PHONE_UNCONFIRMED) return true;
  const message = (error as { message?: string }).message ?? '';
  return message.includes(MOBILE_MONEY_PHONE_UNCONFIRMED);
}
