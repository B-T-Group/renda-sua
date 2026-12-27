import { describe, expect, it } from 'vitest';
import {
  agentActivationRemoteStatus,
  agentActivationStepsComplete,
  agentActivationVisibility,
  isAgentVehicleConfirmed,
  shouldMountAgentActivation,
  shouldShowAgentStayNearbyTip,
  type AgentActivationRemoteState,
} from './agentActivationVisibility';

const completeMomo: AgentActivationRemoteState = {
  verificationLoading: false,
  verificationError: null,
  isVerified: true,
  idDocumentStatus: 'approved',
  stripeSettled: true,
  stripeError: null,
  isStripeRail: false,
  stripeReady: false,
  phonesSettled: true,
  phonesError: null,
  hasVerifiedPhone: true,
  availabilitySettled: true,
  availabilityDone: true,
  vehicleTypeId: 'van',
  confirmedVehicle: null,
};

const completeStripe: AgentActivationRemoteState = {
  ...completeMomo,
  isStripeRail: true,
  stripeReady: true,
  isVerified: false,
  idDocumentStatus: 'missing',
  hasVerifiedPhone: false,
};

describe('agentActivationRemoteStatus', () => {
  it('is loading while verification, Stripe rail, or MoMo phones are in flight', () => {
    expect(
      agentActivationRemoteStatus({
        ...completeMomo,
        verificationLoading: true,
      })
    ).toBe('loading');
    expect(
      agentActivationRemoteStatus({ ...completeMomo, stripeSettled: false })
    ).toBe('loading');
    expect(
      agentActivationRemoteStatus({ ...completeMomo, phonesSettled: false })
    ).toBe('loading');
  });

  it('does not wait for MoMo phones on the Stripe rail', () => {
    expect(
      agentActivationRemoteStatus({
        ...completeStripe,
        phonesSettled: false,
        phonesError: 'ignored',
      })
    ).toBe('ready');
  });

  it('is error when a required input failed', () => {
    expect(
      agentActivationRemoteStatus({
        ...completeMomo,
        verificationError: 'boom',
      })
    ).toBe('error');
    expect(
      agentActivationRemoteStatus({ ...completeMomo, stripeError: 'boom' })
    ).toBe('error');
    expect(
      agentActivationRemoteStatus({ ...completeMomo, phonesError: 'boom' })
    ).toBe('error');
  });
});

describe('agentActivationVisibility', () => {
  it('hides the checklist while loading or after an error', () => {
    expect(
      agentActivationVisibility({ ...completeMomo, verificationLoading: true })
    ).toBe('loading');
    expect(
      agentActivationVisibility({ ...completeMomo, availabilitySettled: false })
    ).toBe('loading');
    expect(
      agentActivationVisibility({
        ...completeMomo,
        verificationError: 'network',
      })
    ).toBe('error');
  });

  it('hides the checklist as soon as the setup steps are complete, without a first delivery', () => {
    expect(agentActivationVisibility(completeMomo)).toBe('hidden');
    expect(agentActivationVisibility(completeStripe)).toBe('hidden');
  });

  it('shows the checklist when any setup step is incomplete', () => {
    expect(
      agentActivationVisibility({ ...completeMomo, availabilityDone: false })
    ).toBe('visible');
    expect(
      agentActivationVisibility({ ...completeMomo, vehicleTypeId: 'other' })
    ).toBe('visible');
    expect(
      agentActivationVisibility({
        ...completeMomo,
        isVerified: false,
        idDocumentStatus: 'pending',
      })
    ).toBe('visible');
    expect(
      agentActivationVisibility({ ...completeMomo, hasVerifiedPhone: false })
    ).toBe('visible');
    expect(
      agentActivationVisibility({ ...completeStripe, stripeReady: false })
    ).toBe('visible');
  });

  it('distinguishes the default Other vehicle from an explicit confirmation', () => {
    expect(isAgentVehicleConfirmed({ vehicleTypeId: 'other' })).toBe(false);
    expect(isAgentVehicleConfirmed({ vehicleTypeId: null })).toBe(false);
    expect(
      isAgentVehicleConfirmed({
        vehicleTypeId: 'other',
        confirmedVehicle: 'other',
      })
    ).toBe(true);
    expect(isAgentVehicleConfirmed({ vehicleTypeId: 'wheeler_2' })).toBe(true);
  });

  it('treats identity as done for Stripe-rail agents even without an ID document', () => {
    expect(agentActivationStepsComplete(completeStripe)).toBe(true);
  });
});

describe('agent Home activation and nearby tip', () => {
  const base = {
    profileLoaded: true,
    knownVerified: false,
    progressSettled: true,
    started: false,
    completed: false,
  };

  it('continues setup when payout setup verifies the agent', () => {
    expect(shouldMountAgentActivation(base)).toBe(true);
    expect(
      shouldMountAgentActivation({
        ...base,
        knownVerified: true,
        started: true,
      })
    ).toBe(true);
    expect(shouldMountAgentActivation({ ...base, knownVerified: true })).toBe(
      false
    );
    expect(
      shouldMountAgentActivation({
        ...base,
        knownVerified: true,
        started: true,
        completed: true,
      })
    ).toBe(false);
  });

  it('shows the nearby tip only after activation is complete', () => {
    for (const visibility of ['visible', 'loading', 'error'] as const) {
      expect(
        shouldShowAgentStayNearbyTip({
          showDeliveriesView: true,
          activationCompleted: false,
          activationVisibility: visibility,
        })
      ).toBe(false);
      expect(
        shouldShowAgentStayNearbyTip({
          showDeliveriesView: true,
          activationCompleted: true,
          activationVisibility: visibility,
        })
      ).toBe(false);
    }
    expect(
      shouldShowAgentStayNearbyTip({
        showDeliveriesView: true,
        activationCompleted: true,
        activationVisibility: null,
      })
    ).toBe(true);
    expect(
      shouldShowAgentStayNearbyTip({
        showDeliveriesView: false,
        activationCompleted: true,
        activationVisibility: null,
      })
    ).toBe(false);
  });
});
