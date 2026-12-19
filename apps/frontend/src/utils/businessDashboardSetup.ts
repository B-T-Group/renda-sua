import type { BusinessVerificationStatus } from '../hooks/useBusinessVerification';

export type DashboardSetupPayoutRail = 'stripe' | 'mobile_money';

const DAY_MS = 24 * 60 * 60 * 1000;
export const OPTIONAL_ID_NUDGE_DAYS = 7;

export interface DashboardSetupState {
  visible: boolean;
  doneCount: number;
  totalCount: number;
  rail: DashboardSetupPayoutRail | null;
  contract: {
    done: boolean;
    status: string | null;
    boldSignEnabled: boolean;
    hasError: boolean;
    inProgress: boolean;
  };
  /** Step 2 for non-Stripe merchants: add your first products. */
  products: {
    applicable: boolean;
    done: boolean;
  };
  /** Step 2 for Stripe-rail merchants: connect Stripe payouts. */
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
  rail: null,
  contract: {
    done: true,
    status: null,
    boldSignEnabled: false,
    hasError: false,
    inProgress: false,
  },
  products: {
    applicable: false,
    done: true,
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
 * Pure state resolver for the prominent Business Dashboard setup card.
 * - Non-Stripe (Mobile Money): 2 steps only — Sign your contract + Add your first products.
 * - Stripe-rail: Sign your contract + Set up Stripe payouts (unchanged).
 * Uses only `verificationStatus` already loaded by the dashboard — no extra requests.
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

  const isStripe =
    status.paymentRail === 'stripe' ||
    (status.paymentRail == null && status.steps?.stripeConnect != null);
  const isMobileMoney =
    !isStripe &&
    (status.paymentRail === 'mobile_money' ||
      (status.paymentRail == null && status.steps?.mobilePaymentPhone != null));

  let payoutsApplicable = false;
  let payoutsRail: DashboardSetupPayoutRail | null = null;
  let payoutsDone = true;
  let payoutsInProgress = false;

  let productsApplicable = false;
  let productsDone = true;

  if (isStripe) {
    payoutsApplicable = true;
    payoutsRail = 'stripe';
    payoutsDone = status.steps?.stripeConnect?.complete === true;
    const sc = status.steps?.stripeConnect;
    payoutsInProgress =
      !payoutsDone &&
      (sc?.connected === true ||
        (sc?.status != null && sc.status !== 'not_started'));
  } else if (isMobileMoney) {
    productsApplicable = true;
    const cat = status.steps?.catalog;
    productsDone =
      cat?.complete === true ||
      cat?.hasApprovedItem === true ||
      cat?.hasPendingItem === true ||
      cat?.hasApprovedRental === true ||
      cat?.hasPendingRental === true;
  }

  const secondStepApplicable = payoutsApplicable || productsApplicable;
  const secondStepDone = payoutsApplicable ? payoutsDone : productsDone;
  const totalCount = 1 + (secondStepApplicable ? 1 : 0);
  const doneCount =
    (contractDone ? 1 : 0) + (secondStepApplicable && secondStepDone ? 1 : 0);
  const visible = doneCount < totalCount;

  return {
    visible,
    doneCount,
    totalCount,
    rail: isStripe ? 'stripe' : isMobileMoney ? 'mobile_money' : null,
    contract: {
      done: contractDone,
      status: contractStatus,
      boldSignEnabled,
      hasError: contractHasError,
      inProgress: contractInProgress,
    },
    products: {
      applicable: productsApplicable,
      done: productsDone,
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

/**
 * Show the first-paid-order celebration / Mobile Money payout confirmation
 * prompt for non-Stripe merchants once their first order is paid and their
 * Mobile Money payout number is still unconfirmed.
 */
export function isFirstPaidOrderMomoPromptVisible(
  status: BusinessVerificationStatus | null | undefined
): boolean {
  if (!status || status.lifecycle_status === 'suspended') return false;
  if (status.paymentRail !== 'mobile_money') return false;
  if (status.steps?.mobilePaymentPhone?.complete === true) return false;
  return status.firstPaidOrder != null;
}

/**
 * Show the optional Day-7 ID verification card when the store is unverified,
 * has no pending/approved ID document, and signed up at least 7 days ago.
 */
export function isOptionalIdVerificationDue(
  status: BusinessVerificationStatus | null | undefined,
  now: Date = new Date()
): boolean {
  if (!status || status.lifecycle_status === 'suspended') return false;
  if (status.is_verified === true) return false;
  const idStatus = status.steps?.identity?.status;
  if (idStatus === 'pending' || idStatus === 'approved') return false;
  if (!status.businessCreatedAt) return false;
  const createdMs = Date.parse(status.businessCreatedAt);
  if (Number.isNaN(createdMs)) return false;
  return now.getTime() - createdMs >= OPTIONAL_ID_NUDGE_DAYS * DAY_MS;
}
