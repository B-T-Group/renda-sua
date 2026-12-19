import type { BusinessVerificationStatus } from '../hooks/useBusinessVerification';
import {
  isFirstPaidOrderMomoPromptVisible,
  isOptionalIdVerificationDue,
  resolveDashboardSetupState,
} from './businessDashboardSetup';

function makeStatus(
  overrides: Partial<BusinessVerificationStatus> = {}
): BusinessVerificationStatus {
  return {
    is_verified: false,
    lifecycle_status: 'created',
    accountFullName: 'Amina K',
    nextAction: 'sign_agreement',
    paymentRail: 'mobile_money',
    businessCreatedAt: '2026-12-01T00:00:00Z',
    firstPaidOrder: null,
    contract: {
      complete: false,
      status: 'not_sent',
      version: null,
      acceptedAt: null,
      contractId: null,
      canDownload: false,
      boldSignEnabled: false,
    },
    steps: {
      agreement: { complete: false },
      catalog: { complete: false, hasApprovedItem: false, hasPendingItem: false },
      mobilePaymentPhone: { complete: false, status: 'missing' },
      identity: { complete: false, status: 'missing' },
    },
    ...overrides,
  };
}

describe('resolveDashboardSetupState (PE-195 simplified non-Stripe onboarding)', () => {
  it('shows only 2 steps (contract + products) for non-Stripe merchants and no MoMo payout step', () => {
    const state = resolveDashboardSetupState(makeStatus());
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(0);
    expect(state.totalCount).toBe(2);
    expect(state.contract.done).toBe(false);
    expect(state.products.applicable).toBe(true);
    expect(state.products.done).toBe(false);
    expect(state.payouts.applicable).toBe(false);
  });

  it('hides the card for non-Stripe merchants once contract and first product are done even when MoMo phone is unconfirmed', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        lifecycle_status: 'active',
        contract: {
          complete: true,
          status: 'signed',
          version: 'v2',
          acceptedAt: '2026-12-01T00:00:00Z',
          contractId: null,
          canDownload: true,
          boldSignEnabled: false,
        },
        steps: {
          agreement: { complete: true },
          catalog: { complete: true, hasApprovedItem: true },
          mobilePaymentPhone: { complete: false, status: 'unverified' },
        },
      })
    );
    expect(state.visible).toBe(false);
    expect(state.doneCount).toBe(2);
    expect(state.totalCount).toBe(2);
  });

  it('counts a pending first product as the catalog step done', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        lifecycle_status: 'active',
        contract: {
          complete: true,
          status: 'signed',
          version: 'v2',
          acceptedAt: '2026-12-01T00:00:00Z',
          contractId: null,
          canDownload: true,
          boldSignEnabled: false,
        },
        steps: {
          agreement: { complete: true },
          catalog: {
            complete: false,
            hasApprovedItem: false,
            hasPendingItem: true,
          },
          mobilePaymentPhone: { complete: false, status: 'unverified' },
        },
      })
    );
    expect(state.products.done).toBe(true);
    expect(state.visible).toBe(false);
  });

  it('keeps Stripe-rail merchants on contract + Stripe payout setup unchanged', () => {
    const state = resolveDashboardSetupState(
      makeStatus({
        paymentRail: 'stripe',
        steps: {
          agreement: { complete: false },
          stripeConnect: { complete: false, status: 'not_started', connected: false },
        },
      })
    );
    expect(state.visible).toBe(true);
    expect(state.products.applicable).toBe(false);
    expect(state.payouts.applicable).toBe(true);
    expect(state.payouts.rail).toBe('stripe');
    expect(state.suppressStripePayoutBanner).toBe(true);
  });

  it('hides when suspended or null', () => {
    expect(resolveDashboardSetupState(null).visible).toBe(false);
    expect(
      resolveDashboardSetupState(makeStatus({ lifecycle_status: 'suspended' })).visible
    ).toBe(false);
  });
});

describe('isFirstPaidOrderMomoPromptVisible', () => {
  const paidOrder = {
    id: 'ord-1',
    orderNumber: '1042',
    amount: 12500,
    currency: 'XAF',
    paidAt: '2026-12-10T00:00:00Z',
    businessLocationId: 'loc-1',
    locationPhone: '+237677123456',
    mobilePaymentPhoneId: 'phone-1',
  };

  it('returns true for unconfirmed MoMo merchant with a first paid order', () => {
    expect(
      isFirstPaidOrderMomoPromptVisible(
        makeStatus({ firstPaidOrder: paidOrder })
      )
    ).toBe(true);
  });

  it('returns false once MoMo phone is confirmed or on Stripe rail or when no paid order', () => {
    expect(isFirstPaidOrderMomoPromptVisible(makeStatus())).toBe(false);
    expect(
      isFirstPaidOrderMomoPromptVisible(
        makeStatus({
          firstPaidOrder: paidOrder,
          steps: {
            agreement: { complete: true },
            mobilePaymentPhone: { complete: true, status: 'verified' },
          },
        })
      )
    ).toBe(false);
    expect(
      isFirstPaidOrderMomoPromptVisible(
        makeStatus({ paymentRail: 'stripe', firstPaidOrder: paidOrder })
      )
    ).toBe(false);
    expect(
      isFirstPaidOrderMomoPromptVisible(
        makeStatus({
          lifecycle_status: 'suspended',
          firstPaidOrder: paidOrder,
        })
      )
    ).toBe(false);
  });
});

describe('isOptionalIdVerificationDue', () => {
  const now = new Date('2026-12-18T12:00:00Z');

  it('returns true on or after Day 7 when unverified and no pending/approved ID', () => {
    expect(
      isOptionalIdVerificationDue(
        makeStatus({ businessCreatedAt: '2026-12-10T00:00:00Z' }),
        now
      )
    ).toBe(true);
  });

  it('returns false before Day 7, when verified, or when ID is pending/approved', () => {
    expect(
      isOptionalIdVerificationDue(
        makeStatus({ businessCreatedAt: '2026-12-15T00:00:00Z' }),
        now
      )
    ).toBe(false);
    expect(
      isOptionalIdVerificationDue(
        makeStatus({ businessCreatedAt: '2026-12-01T00:00:00Z', is_verified: true }),
        now
      )
    ).toBe(false);
    expect(
      isOptionalIdVerificationDue(
        makeStatus({
          businessCreatedAt: '2026-12-01T00:00:00Z',
          steps: {
            agreement: { complete: true },
            identity: { complete: true, status: 'pending' },
          },
        }),
        now
      )
    ).toBe(false);
  });
});
