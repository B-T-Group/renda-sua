import { useMemo } from 'react';
import type { Account } from './useAccountInfo';
import {
  useBusinessVerification,
  type BusinessVerificationStatus,
} from './useBusinessVerification';
import {
  getStripePayoutBlock,
  needsPayoutBalanceCheck,
  type PayoutBlockAmount,
} from '../utils/stripePayoutBlock';

export interface UseStripePayoutBlockOptions {
  /** Verification status the screen already loaded (skips a lookup). */
  status?: BusinessVerificationStatus | null;
  /** Wallets the screen already loaded (skips the /accounts/info request). */
  accounts?: readonly Account[];
  accountsLoading?: boolean;
  enabled?: boolean;
}

export interface StripePayoutCheck {
  /** True when the merchant is on the Stripe rail and Connect is known not payout-ready. */
  check: boolean;
  paymentRail: 'stripe' | 'mobile_money' | null;
  payoutReady: boolean | null;
  /** True when the screen did not pass its wallets, so they must be loaded. */
  needsAccounts: boolean;
}

/**
 * Step 1: is this a Stripe-rail merchant whose Connect account is known not to be
 * payout-ready? Reads /business-verification/status (shared dashboard cache;
 * paymentRail and steps.stripeConnect.complete = charges AND payouts). Only hooks
 * that create no API client are used, so screens stay unchanged when hidden.
 */
export function useStripePayoutCheck({
  status: statusProp,
  accounts: accountsProp,
  enabled = true,
}: UseStripePayoutBlockOptions = {}): StripePayoutCheck {
  const ownStatus = useBusinessVerification(enabled && statusProp === undefined);
  const status = statusProp !== undefined ? statusProp : ownStatus.status;
  const paymentRail = status?.paymentRail ?? null;
  const payoutReady = status?.steps?.stripeConnect
    ? status.steps.stripeConnect.complete
    : null;
  const check = enabled && needsPayoutBalanceCheck({ paymentRail, payoutReady });
  return { check, paymentRail, payoutReady, needsAccounts: accountsProp === undefined };
}

/** Step 2 (pure): the waiting amounts from the location wallets, or null when hidden. */
export function useStripePayoutBlockFromAccounts(
  { check, paymentRail, payoutReady }: StripePayoutCheck,
  accounts: readonly Account[] | undefined,
  accountsLoading = false
): PayoutBlockAmount[] | null {
  return useMemo(
    () =>
      check && !accountsLoading
        ? getStripePayoutBlock({ paymentRail, payoutReady, accounts })
        : null,
    [check, accountsLoading, paymentRail, payoutReady, accounts]
  );
}
