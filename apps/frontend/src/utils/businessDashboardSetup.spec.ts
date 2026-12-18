import type { BusinessVerificationStatus } from '../hooks/useBusinessVerification';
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

describe('resolveDashboardSetupState (web)', () => {
  it('hides when status is null or suspended', () => {
    expect(resolveDashboardSetupState(null).visible).toBe(false);
    expect(
      resolveDashboardSetupState(makeStatus({ lifecycle_status: 'suspended' })).visible
    ).toBe(false);
  });

  it('shows both incomplete steps for Stripe and suppresses duplicate Stripe payout banner', () => {
    const state = resolveDashboardSetupState(makeStatus());
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(0);
    expect(state.totalCount).toBe(2);
    expect(state.suppressStripePayoutBanner).toBe(true);
  });

  it('shows 1 of 2 done when contract is signed and Stripe payout is in progress', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        lifecycle_status: 'contract_signed',
        steps: {
          agreement: { complete: true },
          stripeConnect: { complete: false, status: 'pending', connected: true },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(1);
    expect(state.totalCount).toBe(2);
    expect(state.payouts.inProgress).toBe(true);
    expect(state.suppressStripePayoutBanner).toBe(true);
  });

  it('shows 1 of 2 done when payouts are done and contract is pending', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        steps: {
          agreement: { complete: false },
          stripeConnect: { complete: true, status: 'active', connected: true },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(1);
    expect(state.totalCount).toBe(2);
    expect(state.suppressStripePayoutBanner).toBe(false);
  });

  it('hides when both steps are complete (Stripe & Mobile Money)', () => {
    expect(
      resolveDashboardSetupState(
        makeStatus({
          lifecycle_status: 'active',
          steps: {
            agreement: { complete: true },
            stripeConnect: { complete: true, status: 'active', connected: true },
          },
        })
      ).visible
    ).toBe(false);

    expect(
      resolveDashboardSetupState(
        makeStatus({
          paymentRail: 'mobile_money',
          lifecycle_status: 'active',
          steps: {
            agreement: { complete: true },
            mobilePaymentPhone: { complete: true },
          },
        })
      ).visible
    ).toBe(false);
  });

  it('handles Mobile Money incomplete payout phone', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        paymentRail: 'mobile_money',
        steps: {
          agreement: { complete: true },
          mobilePaymentPhone: { complete: false },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(1);
    expect(state.totalCount).toBe(2);
    expect(state.payouts.rail).toBe('mobile_money');
    expect(state.suppressStripePayoutBanner).toBe(false);
  });
});
