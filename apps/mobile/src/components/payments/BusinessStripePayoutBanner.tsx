import React, { useCallback } from 'react';
import type { BusinessVerificationStatus } from '../../services/businessVerificationApi';
import { useStripeConnect } from '../../hooks/useStripeConnect';
import { useStripePayoutBlock } from '../../hooks/useStripePayoutBlock';
import { StripePayoutBanner } from './StripePayoutBanner';

type Props = {
  status: BusinessVerificationStatus | null | undefined;
  /** Called after the Stripe sheet closes so the status and banner update. */
  onRefreshStatus?: () => Promise<unknown> | void;
};

/** Home-screen wrapper: loads balances only when Stripe is known to be not ready. */
export function BusinessStripePayoutBanner({ status, onRefreshStatus }: Props) {
  const block = useStripePayoutBlock(status);
  // enabled=false: no /stripe-connect/status request; only the onboarding action.
  const { startOnboarding, actionLoading } = useStripeConnect(false);
  const onAction = useCallback(async () => {
    await startOnboarding();
    await onRefreshStatus?.();
  }, [startOnboarding, onRefreshStatus]);
  return <StripePayoutBanner block={block} onAction={() => void onAction()} loading={actionLoading} />;
}
