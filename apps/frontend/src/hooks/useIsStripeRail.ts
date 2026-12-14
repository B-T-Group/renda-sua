import { StripeConnectStatus, useStripeConnect } from './useStripeConnect';

export interface UseIsStripeRailResult {
  /** True when the user's country routes payments through Stripe. */
  isStripeRail: boolean;
  /** True when the connected Stripe account is active and ready for payouts. */
  stripeReady: boolean;
  loading: boolean;
  /** False until the first status fetch has finished (or we know it will not run). */
  settled: boolean;
  error: string | null;
  /**
   * True only when the loaded status says mobile money. isStripeRail is false
   * while loading or after an error, so Mobile Money-only UI must check this
   * instead of !isStripeRail.
   */
  isKnownMobileMoneyRail: boolean;
  status: StripeConnectStatus | null;
}

/**
 * Convenience wrapper around {@link useStripeConnect} that exposes whether the
 * current user is on the Stripe payment rail (vs mobile money) and whether
 * their Connect account is ready for payouts.
 */
export function useIsStripeRail(enabled = true): UseIsStripeRailResult {
  const { status, loading, settled, error } = useStripeConnect(enabled);

  const isStripeRail = status?.paymentRail === 'stripe';
  const isKnownMobileMoneyRail = status?.paymentRail === 'mobile_money';
  const stripeReady =
    !!status?.connected &&
    (status?.status === 'active' ||
      (!!status?.chargesEnabled && !!status?.payoutsEnabled));

  return {
    isStripeRail,
    stripeReady,
    loading,
    settled,
    error,
    isKnownMobileMoneyRail,
    status,
  };
}
