/** True when a MoMo-rail merchant must confirm their location payout number before accepting. */
export function orderNeedsMmPhoneBeforeConfirm(
  order: {
    business_location?: {
      mobile_payment_phone?: { is_verified?: boolean } | null;
    } | null;
  },
  isStripeRail: boolean,
  isKnownMobileMoneyRail: boolean
): boolean {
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
  isStripeRail: boolean
): boolean {
  return !isStripeRail && isMmPhoneUnconfirmedError(error);
}

export function isMmPhoneUnconfirmedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  if (code === MOBILE_MONEY_PHONE_UNCONFIRMED) return true;
  const message = (error as { message?: string }).message ?? '';
  return message.includes(MOBILE_MONEY_PHONE_UNCONFIRMED);
}
