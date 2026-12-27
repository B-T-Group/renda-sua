/**
 * Whether the agent Deliveries-tab activation checklist may render.
 *
 * Incomplete defaults must not be trusted until every remote input has settled;
 * otherwise a complete account flashes the card while probes are still in flight.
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

  availabilitySettled: boolean;
  availabilityDone: boolean;

  vehicleTypeId?: string | null;
  confirmedVehicle?: string | null;
};

export type AgentActivationVisibility =
  | 'loading'
  | 'error'
  | 'hidden'
  | 'visible';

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
  >
): 'loading' | 'error' | 'ready' {
  if (s.verificationLoading || !s.stripeSettled) return 'loading';
  if (!s.isStripeRail && !s.phonesSettled) return 'loading';

  if (s.verificationError || s.stripeError) return 'error';
  if (!s.isStripeRail && s.phonesError) return 'error';
  return 'ready';
}

/** Signup saves "other" by default, so that value needs an explicit confirmation. */
export function isAgentVehicleConfirmed(
  s: Pick<AgentActivationRemoteState, 'vehicleTypeId' | 'confirmedVehicle'>
): boolean {
  if (s.confirmedVehicle) return true;
  return !!s.vehicleTypeId && s.vehicleTypeId !== 'other';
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
    | 'vehicleTypeId'
    | 'confirmedVehicle'
  >
): boolean {
  const identityDone = s.isStripeRail
    ? true
    : s.isVerified || s.idDocumentStatus === 'approved';
  const payoutDone = s.isStripeRail ? !!s.stripeReady : s.hasVerifiedPhone;
  return (
    identityDone &&
    payoutDone &&
    isAgentVehicleConfirmed(s) &&
    s.availabilityDone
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

/** Keep guiding agents who became verified during setup; skip previously verified agents. */
export function shouldMountAgentActivation(input: {
  profileLoaded: boolean;
  knownVerified: boolean;
  progressSettled: boolean;
  started: boolean;
  completed: boolean;
}): boolean {
  if (!input.profileLoaded) return false;
  if (input.completed) return false;
  if (!input.knownVerified) return true;
  return input.progressSettled && input.started;
}

export function shouldShowAgentStayNearbyTip(input: {
  showDeliveriesView: boolean;
  activationCompleted: boolean;
  activationVisibility: AgentActivationVisibility | null;
}): boolean {
  return (
    input.showDeliveriesView &&
    input.activationCompleted &&
    (input.activationVisibility === null ||
      input.activationVisibility === 'hidden')
  );
}
