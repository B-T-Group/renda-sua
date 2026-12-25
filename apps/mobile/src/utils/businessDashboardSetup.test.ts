import { describe, expect, it } from 'vitest';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';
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
      mobilePaymentPhone: { complete: false, hasVerifiedPhone: false },
      identity: { complete: false, status: 'missing' },
    },
    ...overrides,
  };
}

describe('resolveDashboardSetupState (mobile)', () => {
  it('shows only 1 step (contract) for non-Stripe merchants and does not require adding an item', () => {
    const state = resolveDashboardSetupState(makeStatus());
    expect(state.visible).toBe(true);
    expect(state.doneCount).toBe(0);
    expect(state.totalCount).toBe(1);
    expect(state.products.applicable).toBe(false);
    expect(state.payouts.applicable).toBe(false);

    const signedNoItems = resolveDashboardSetupState(
      makeStatus({
        lifecycle_status: 'active',
        steps: {
          agreement: { complete: true },
          catalog: { complete: false, hasApprovedItem: false, hasPendingItem: false },
          mobilePaymentPhone: { complete: false, hasVerifiedPhone: false },
        },
      })
    );
    expect(signedNoItems.visible).toBe(false);
    expect(signedNoItems.doneCount).toBe(1);
    expect(signedNoItems.totalCount).toBe(1);
  });

  it('keeps Stripe-rail merchants on contract + Stripe payouts', () => {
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
    expect(state.payouts.applicable).toBe(true);
    expect(state.payouts.rail).toBe('stripe');
    expect(state.products.applicable).toBe(false);
  });

  it('handles firstPaidOrder and Day-7 optional ID helpers', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    expect(
      isFirstPaidOrderMomoPromptVisible(
        makeStatus({
          firstPaidOrder: {
            id: 'ord-1',
            orderNumber: '1042',
            amount: 12500,
            currency: 'XAF',
            paidAt: '2026-12-10T00:00:00Z',
            businessLocationId: 'loc-1',
            locationPhone: '+237677123456',
            mobilePaymentPhoneId: 'phone-1',
          },
        })
      )
    ).toBe(true);
    expect(
      isOptionalIdVerificationDue(
        makeStatus({ businessCreatedAt: '2026-12-10T00:00:00Z' }),
        now
      )
    ).toBe(true);
    expect(
      isOptionalIdVerificationDue(
        makeStatus({ businessCreatedAt: '2026-12-15T00:00:00Z' }),
        now
      )
    ).toBe(false);
    expect(
      isFirstPaidOrderMomoPromptVisible(
        makeStatus({
          lifecycle_status: 'suspended',
          firstPaidOrder: {
            id: 'ord-1',
            orderNumber: '1042',
            amount: 12500,
            currency: 'XAF',
            paidAt: '2026-12-10T00:00:00Z',
            businessLocationId: 'loc-1',
            locationPhone: '+237677123456',
            mobilePaymentPhoneId: 'phone-1',
          },
        })
      )
    ).toBe(false);
  });
});
