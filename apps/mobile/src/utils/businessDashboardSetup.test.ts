import { describe, expect, it } from 'vitest';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';
import { resolveDashboardSetupState } from './businessDashboardSetup';

function makeStatus(
  overrides: Partial<BusinessVerificationStatus> = {}
): BusinessVerificationStatus {
  return {
    is_verified: false,
    lifecycle_status: 'created',
    can_accept_orders: false,
    accountFullName: 'Jane Owner',
    nextAction: 'sign_agreement',
    paymentRail: 'stripe',
    steps: {
      agreement: { complete: false },
      stripeConnect: { complete: false, status: 'not_started', connected: false },
    },
    ...overrides,
  };
}

describe('resolveDashboardSetupState', () => {
  it('hides when status is null or undefined', () => {
    expect(resolveDashboardSetupState(null).visible).toBe(false);
    expect(resolveDashboardSetupState(undefined).visible).toBe(false);
  });

  it('hides when the business is suspended', () => {
    const state = resolveDashboardSetupState(
      makeStatus({ lifecycle_status: 'suspended' })
    );
    expect(state.visible).toBe(false);
    expect(state.suppressStripePayoutBanner).toBe(false);
  });

  it('shows both contract and Stripe payout steps when both are incomplete', () => {
    const state = resolveDashboardSetupState(makeStatus());
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(0);
    expect(state.totalCount).toBe(2);
    expect(state.contract.done).toBe(false);
    expect(state.payouts).toEqual({
      applicable: true,
      rail: 'stripe',
      done: false,
      inProgress: false,
    });
    expect(state.suppressStripePayoutBanner).toBe(true);
  });

  it('shows 1 of 2 done when contract is signed and Stripe payout is in progress', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        lifecycle_status: 'contract_signed',
        nextAction: 'setup_stripe_connect',
        steps: {
          agreement: { complete: true },
          stripeConnect: { complete: false, status: 'pending', connected: true },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(1);
    expect(state.totalCount).toBe(2);
    expect(state.contract.done).toBe(true);
    expect(state.payouts.done).toBe(false);
    expect(state.payouts.inProgress).toBe(true);
    expect(state.suppressStripePayoutBanner).toBe(true);
  });

  it('shows 1 of 2 done when Stripe payout is done and contract is pending', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        steps: {
          agreement: { complete: false },
          stripeConnect: { complete: true, status: 'active', connected: true },
        },
        contract: {
          complete: false,
          status: 'sent',
          version: '1.0',
          acceptedAt: null,
          contractId: 'c1',
          canDownload: false,
          boldSignEnabled: true,
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(1);
    expect(state.totalCount).toBe(2);
    expect(state.contract.done).toBe(false);
    expect(state.contract.inProgress).toBe(true);
    expect(state.payouts.done).toBe(true);
    expect(state.suppressStripePayoutBanner).toBe(false);
  });

  it('flags contract errors when declined, expired, or failed', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        contract: {
          complete: false,
          status: 'declined',
          version: '1.0',
          acceptedAt: null,
          contractId: 'c1',
          canDownload: false,
          boldSignEnabled: true,
        },
      })
    );
    expect(state.contract.hasError).toBe(true);
  });

  it('hides when both contract and Stripe payout are complete', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        lifecycle_status: 'active',
        can_accept_orders: true,
        nextAction: 'complete',
        steps: {
          agreement: { complete: true },
          stripeConnect: { complete: true, status: 'active', connected: true },
        },
      })
    );
    expect(state.visible).toBe(false);
    expect(state.doneCount).toBe(2);
    expect(state.totalCount).toBe(2);
    expect(state.suppressStripePayoutBanner).toBe(false);
  });

  it('handles Mobile Money market when both contract and payout phone are incomplete', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        paymentRail: 'mobile_money',
        steps: {
          agreement: { complete: false },
          mobilePaymentPhone: { complete: false, hasVerifiedPhone: false },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(0);
    expect(state.totalCount).toBe(2);
    expect(state.payouts).toEqual({
      applicable: true,
      rail: 'mobile_money',
      done: false,
      inProgress: false,
    });
    expect(state.suppressStripePayoutBanner).toBe(false);
  });

  it('hides on Mobile Money market once contract and payout phone are complete', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        paymentRail: 'mobile_money',
        lifecycle_status: 'active',
        steps: {
          agreement: { complete: true },
          mobilePaymentPhone: { complete: true, hasVerifiedPhone: true },
        },
      })
    );
    expect(state.visible).toBe(false);
    expect(state.doneCount).toBe(2);
    expect(state.totalCount).toBe(2);
  });

  it('shows only the contract step if Mobile Money omits mobilePaymentPhone', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        paymentRail: 'mobile_money',
        steps: {
          agreement: { complete: false },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(0);
    expect(state.totalCount).toBe(1);
    expect(state.payouts.applicable).toBe(false);
  });
});
