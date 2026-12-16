import { agentMomoAlertVisibility, type AgentMomoAlertState } from './agentMomoAlertVisibility';

const completeMomo: AgentMomoAlertState = {
  isAgent: true,
  railSettled: true,
  railError: null,
  isStripeRail: false,
  phonesSettled: true,
  phonesError: null,
  hasVerifiedPhone: true,
};

describe('agentMomoAlertVisibility', () => {
  it('hides the alert while the payment rail or MoMo phones are still loading', () => {
    expect(agentMomoAlertVisibility({ ...completeMomo, railSettled: false })).toBe(
      'loading'
    );
    expect(
      agentMomoAlertVisibility({
        ...completeMomo,
        hasVerifiedPhone: false,
        phonesSettled: false,
      })
    ).toBe('loading');
  });

  it('hides the alert when a required input failed (does not flash as unverified)', () => {
    expect(agentMomoAlertVisibility({ ...completeMomo, railError: 'network' })).toBe(
      'error'
    );
    expect(
      agentMomoAlertVisibility({
        ...completeMomo,
        hasVerifiedPhone: false,
        phonesError: 'network',
      })
    ).toBe('error');
  });

  it('hides the alert when a fully loaded account does not need to verify', () => {
    expect(agentMomoAlertVisibility(completeMomo)).toBe('hidden');
    expect(
      agentMomoAlertVisibility({
        ...completeMomo,
        isStripeRail: true,
        hasVerifiedPhone: false,
        phonesSettled: false,
      })
    ).toBe('hidden');
    expect(agentMomoAlertVisibility({ ...completeMomo, isAgent: false })).toBe(
      'hidden'
    );
  });

  it('shows the alert when a fully loaded MoMo agent has no verified number', () => {
    expect(
      agentMomoAlertVisibility({ ...completeMomo, hasVerifiedPhone: false })
    ).toBe('visible');
  });

  it('does not wait for MoMo phones on the Stripe rail', () => {
    expect(
      agentMomoAlertVisibility({
        ...completeMomo,
        isStripeRail: true,
        phonesSettled: false,
        phonesError: 'ignored',
        hasVerifiedPhone: false,
      })
    ).toBe('hidden');
  });
});
