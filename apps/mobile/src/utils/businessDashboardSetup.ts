import type { BusinessVerificationStatus } from '../services/businessVerificationApi';

export type DashboardSetupPayoutRail = 'stripe' | 'mobile_money';

export interface DashboardSetupState {
  visible: boolean;
  doneCount: number;
  totalCount: number;
  contract: {
    done: boolean;
    status: string | null;
    boldSignEnabled: boolean;
    hasError: boolean;
    inProgress: boolean;
  };
  payouts: {
    applicable: boolean;
    rail: DashboardSetupPayoutRail | null;
    done: boolean;
    inProgress: boolean;
  };
  /** Suppress the standalone StripePayoutBanner on the dashboard when this card already handles Stripe payouts. */
  suppressStripePayoutBanner: boolean;
}

const HIDDEN_STATE: DashboardSetupState = {
  visible: false,
  doneCount: 0,
  totalCount: 0,
  contract: {
    done: true,
    status: null,
    boldSignEnabled: false,
    hasError: false,
    inProgress: false,
  },
  payouts: {
    applicable: false,
    rail: null,
    done: true,
    inProgress: false,
  },
  suppressStripePayoutBanner: false,
};

/**
 * Pure state resolver for the prominent Business Dashboard operational setup card
 * (Sign contract + Set up payouts). Uses only `verificationStatus` already loaded
 * by the dashboard — no additional network requests.
 */
export function resolveDashboardSetupState(
  status: BusinessVerificationStatus | null | undefined
): DashboardSetupState {
  if (!status || status.lifecycle_status === 'suspended') {
    return HIDDEN_STATE;
  }

  const contractDone =
    status.steps?.agreement?.complete === true ||
    status.contract?.complete === true;
  const contractStatus =
    status.contract?.status ?? status.steps?.agreement?.status ?? null;
  const boldSignEnabled = status.contract?.boldSignEnabled === true;
  const contractHasError =
    !contractDone &&
    (contractStatus === 'declined' ||
      contractStatus === 'expired' ||
      contractStatus === 'failed');
  const contractInProgress =
    !contractDone &&
    boldSignEnabled &&
    (contractStatus === 'sent' || contractStatus === 'viewed');

  let payoutsApplicable = false;
  let payoutsRail: DashboardSetupPayoutRail | null = null;
  let payoutsDone = true;
  let payoutsInProgress = false;

  const isStripe =
    status.paymentRail === 'stripe' ||
    (status.paymentRail == null && status.steps?.stripeConnect != null);
  const isMobileMoney =
    !isStripe &&
    (status.paymentRail === 'mobile_money' ||
      (status.paymentRail == null && status.steps?.mobilePaymentPhone != null));

  if (isStripe) {
    payoutsApplicable = true;
    payoutsRail = 'stripe';
    payoutsDone = status.steps?.stripeConnect?.complete === true;
    const sc = status.steps?.stripeConnect;
    payoutsInProgress =
      !payoutsDone &&
      (sc?.connected === true ||
        (sc?.status != null && sc.status !== 'not_started'));
  } else if (isMobileMoney && status.steps?.mobilePaymentPhone != null) {
    payoutsApplicable = true;
    payoutsRail = 'mobile_money';
    payoutsDone = status.steps.mobilePaymentPhone.complete === true;
    payoutsInProgress = false;
  }

  const totalCount = 1 + (payoutsApplicable ? 1 : 0);
  const doneCount =
    (contractDone ? 1 : 0) + (payoutsApplicable && payoutsDone ? 1 : 0);
  const visible = doneCount < totalCount;

  return {
    visible,
    doneCount,
    totalCount,
    contract: {
      done: contractDone,
      status: contractStatus,
      boldSignEnabled,
      hasError: contractHasError,
      inProgress: contractInProgress,
    },
    payouts: {
      applicable: payoutsApplicable,
      rail: payoutsRail,
      done: payoutsDone,
      inProgress: payoutsInProgress,
    },
    suppressStripePayoutBanner:
      visible && payoutsApplicable && payoutsRail === 'stripe' && !payoutsDone,
  };
}
