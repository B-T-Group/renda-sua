/**
 * Whether the agent Deliveries-tab activation checklist may render.
 *
 * Incomplete defaults (unverified, no payout, no first delivery) must not be
 * trusted until every remote input has settled; otherwise a complete account
 * flashes the card while probes are still in flight.
 */

export type AgentActivationRemoteState = {
  verificationLoading: boolean;
  verificationError: string | null;
  isVerified: boolean;
  idDocumentStatus: string;

  stripeSettled: boolean;
  stripeError: string | null;
  isStripeRail: boolean;
  stripeReady: boolean;

  phonesSettled: boolean;
  phonesError: string | null;
  hasVerifiedPhone: boolean;

  completedLoading: boolean;
  completedError: string | null;
  hasCompletedDelivery: boolean;

  availabilitySettled: boolean;
  availabilityDone: boolean;
};

export type AgentActivationVisibility = 'loading' | 'error' | 'hidden' | 'visible';

export function agentActivationRemoteStatus(
  s: Pick<
    AgentActivationRemoteState,
    | 'verificationLoading'
    | 'verificationError'
    | 'stripeSettled'
    | 'stripeError'
    | 'isStripeRail'
    | 'phonesSettled'
    | 'phonesError'
    | 'completedLoading'
    | 'completedError'
  >
): 'loading' | 'error' | 'ready' {
  if (s.verificationLoading || !s.stripeSettled || s.completedLoading) {
    return 'loading';
  }
  if (!s.isStripeRail && !s.phonesSettled) return 'loading';

  if (s.verificationError || s.stripeError || s.completedError) return 'error';
  if (!s.isStripeRail && s.phonesError) return 'error';
  return 'ready';
}

export function agentActivationStepsComplete(
  s: Pick<
    AgentActivationRemoteState,
    | 'isStripeRail'
    | 'isVerified'
    | 'idDocumentStatus'
    | 'stripeReady'
    | 'hasVerifiedPhone'
    | 'availabilityDone'
    | 'hasCompletedDelivery'
  >
): boolean {
  const identityDone = s.isStripeRail
    ? true
    : s.isVerified || s.idDocumentStatus === 'approved';
  const payoutDone = s.isStripeRail ? !!s.stripeReady : s.hasVerifiedPhone;
  const vehicleDone = s.isStripeRail ? payoutDone : identityDone;
  const availableDone = s.availabilityDone || s.hasCompletedDelivery;
  return (
    identityDone &&
    payoutDone &&
    vehicleDone &&
    availableDone &&
    s.hasCompletedDelivery
  );
}

export function agentActivationVisibility(
  s: AgentActivationRemoteState
): AgentActivationVisibility {
  const remote = agentActivationRemoteStatus(s);
  if (remote !== 'ready') return remote;
  if (!s.availabilitySettled) return 'loading';
  return agentActivationStepsComplete(s) ? 'hidden' : 'visible';
}
