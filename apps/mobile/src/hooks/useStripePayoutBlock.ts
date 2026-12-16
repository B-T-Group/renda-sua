import { useEffect, useMemo, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';
import type { AccountInfoRow } from '../types/accountWallet';
import { shareInflight } from '../utils/dashboardDataCache';
import {
  getStripePayoutBlock,
  needsPayoutBalanceCheck,
  type PayoutBlockAmount,
} from '../utils/stripePayoutBlock';

/**
 * Money waiting in a Stripe-rail merchant's location wallets while their Connect
 * account is not payout-ready, or null when nothing should be shown.
 *
 * Data: the verification status the screen already holds (paymentRail and
 * steps.stripeConnect.complete = charges AND payouts), then /accounts/info only
 * when Stripe is known to be not ready (shared in-flight request).
 */
export function useStripePayoutBlock(
  status: BusinessVerificationStatus | null | undefined,
  enabled = true
): PayoutBlockAmount[] | null {
  const paymentRail = status?.paymentRail ?? null;
  const payoutReady = status?.steps?.stripeConnect ? status.steps.stripeConnect.complete : null;
  const check = enabled && needsPayoutBalanceCheck({ paymentRail, payoutReady });
  const [accounts, setAccounts] = useState<AccountInfoRow[] | null>(null);

  useEffect(() => {
    if (!check) return;
    let cancelled = false;
    void shareInflight('agent:accountsInfo', () => agentApi.accounts.getInfo())
      .then((res) => {
        if (!cancelled && res.success && res.data?.accounts) setAccounts(res.data.accounts);
      })
      .catch(() => {
        // The banner is optional: stay hidden if balances cannot be read.
      });
    return () => {
      cancelled = true;
    };
  }, [check]);

  return useMemo(
    () => (check ? getStripePayoutBlock({ paymentRail, payoutReady, accounts }) : null),
    [check, paymentRail, payoutReady, accounts]
  );
}
