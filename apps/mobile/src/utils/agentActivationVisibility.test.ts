import { describe, expect, it } from 'vitest';
import {
  agentActivationRemoteStatus,
  agentActivationStepsComplete,
  agentActivationVisibility,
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
  completedLoading: false,
  completedError: null,
  hasCompletedDelivery: true,
  availabilitySettled: true,
  availabilityDone: true,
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
  it('is loading while verification, Stripe rail, first-delivery, or MoMo phones are in flight', () => {
    expect(agentActivationRemoteStatus({ ...completeMomo, verificationLoading: true })).toBe(
      'loading'
    );
    expect(agentActivationRemoteStatus({ ...completeMomo, stripeSettled: false })).toBe('loading');
    expect(agentActivationRemoteStatus({ ...completeMomo, completedLoading: true })).toBe(
      'loading'
    );
    expect(agentActivationRemoteStatus({ ...completeMomo, phonesSettled: false })).toBe(
      'loading'
    );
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

  it('is error when a required input failed, and does not treat incomplete defaults as ready', () => {
    expect(agentActivationRemoteStatus({ ...completeMomo, verificationError: 'boom' })).toBe(
      'error'
    );
    expect(agentActivationRemoteStatus({ ...completeMomo, stripeError: 'boom' })).toBe('error');
    expect(agentActivationRemoteStatus({ ...completeMomo, completedError: 'boom' })).toBe(
      'error'
    );
    expect(agentActivationRemoteStatus({ ...completeMomo, phonesError: 'boom' })).toBe('error');
  });
});

describe('agentActivationVisibility', () => {
  it('hides the checklist while any input is still loading', () => {
    expect(agentActivationVisibility({ ...completeMomo, verificationLoading: true })).toBe(
      'loading'
    );
    expect(agentActivationVisibility({ ...completeMomo, availabilitySettled: false })).toBe(
      'loading'
    );
    expect(
      agentActivationVisibility({
        ...completeMomo,
        hasCompletedDelivery: false,
        completedLoading: true,
      })
    ).toBe('loading');
  });

  it('hides the checklist when a required input failed (does not flash as incomplete)', () => {
    expect(
      agentActivationVisibility({
        ...completeMomo,
        hasCompletedDelivery: false,
        completedError: 'network',
      })
    ).toBe('error');
    expect(
      agentActivationVisibility({
        ...completeMomo,
        isVerified: false,
        idDocumentStatus: 'missing',
        verificationError: 'network',
      })
    ).toBe('error');
  });

  it('hides the checklist when a fully loaded account is complete', () => {
    expect(agentActivationVisibility(completeMomo)).toBe('hidden');
    expect(agentActivationVisibility(completeStripe)).toBe('hidden');
  });

  it('shows the checklist when a fully loaded account is still incomplete', () => {
    expect(
      agentActivationVisibility({ ...completeMomo, hasCompletedDelivery: false })
    ).toBe('visible');
    expect(
      agentActivationVisibility({
        ...completeMomo,
        isVerified: false,
        idDocumentStatus: 'pending',
        hasCompletedDelivery: false,
        availabilityDone: false,
      })
    ).toBe('visible');
    expect(
      agentActivationVisibility({
        ...completeMomo,
        hasVerifiedPhone: false,
        hasCompletedDelivery: false,
      })
    ).toBe('visible');
    expect(
      agentActivationVisibility({ ...completeStripe, stripeReady: false })
    ).toBe('visible');
  });
});

describe('agentActivationStepsComplete', () => {
  it('treats identity as done for Stripe-rail agents even without an ID document', () => {
    expect(
      agentActivationStepsComplete({
        ...completeStripe,
        isVerified: false,
        idDocumentStatus: 'missing',
      })
    ).toBe(true);
  });

  it('treats go-available as done once the agent has completed a delivery', () => {
    expect(
      agentActivationStepsComplete({
        ...completeMomo,
        availabilityDone: false,
        hasCompletedDelivery: true,
      })
    ).toBe(true);
  });
});
