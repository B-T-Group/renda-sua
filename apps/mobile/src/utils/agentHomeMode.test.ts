import { describe, expect, it } from 'vitest';
import {
  agentHomeMode,
  earningsByBusiness,
  needsEarnChoice,
  prospectBusinessRows,
  referralEarnings,
  showsBusinessesTab,
  showsDeliveryTabs,
  tutorialTracksFor,
} from './agentHomeMode';
import type { EarningItem, PayBoardSummary } from '../types/agentPayBoard';
import type { ReferredBusinessFollowUp } from '../types/referredBusiness';

describe('agentHomeMode', () => {
  it('maps focus to a home and defaults to both', () => {
    expect(agentHomeMode('delivery')).toBe('delivery');
    expect(agentHomeMode('commercial')).toBe('commercial');
    expect(agentHomeMode(null)).toBe('both');
  });
});

describe('needsEarnChoice', () => {
  it('asks only when the API sends an explicit null', () => {
    expect(needsEarnChoice({ focus_confirmed_at: null })).toBe(true);
    expect(
      needsEarnChoice({ focus_confirmed_at: '2026-12-04T15:00:00Z' })
    ).toBe(false);
    expect(needsEarnChoice({})).toBe(false);
    expect(needsEarnChoice(null)).toBe(false);
  });
});

describe('tutorialTracksFor', () => {
  it('shows one track per focus, both in order for "both"', () => {
    expect(tutorialTracksFor('delivery')).toEqual(['delivery']);
    expect(tutorialTracksFor('commercial')).toEqual(['commercial']);
    expect(tutorialTracksFor('both')).toEqual(['delivery', 'commercial']);
  });
});

describe('tab visibility', () => {
  it('hides Available/Active for prospecting-only agents with nothing in progress', () => {
    expect(showsDeliveryTabs('commercial', 0)).toBe(false);
    expect(showsDeliveryTabs('commercial', 1)).toBe(true);
    expect(showsDeliveryTabs('delivery', 0)).toBe(true);
    expect(showsDeliveryTabs('both', 0)).toBe(true);
    expect(showsBusinessesTab('commercial')).toBe(true);
    expect(showsBusinessesTab('both')).toBe(false);
  });
});

describe('referralEarnings', () => {
  it('sums only referral sources', () => {
    const summary: PayBoardSummary = {
      currency: 'XAF',
      earnedAmount: 9000,
      pendingAmount: 700,
      counts: { unpaid: 1, paid: 2 },
      sources: [
        { kind: 'merchant_referral', earnedAmount: 7500, pendingAmount: 500 },
        { kind: 'sale_percent', earnedAmount: 200, pendingAmount: 0 },
        { kind: 'delivery_commission', earnedAmount: 1300, pendingAmount: 200 },
      ],
    };
    expect(referralEarnings(summary)).toEqual({
      earned: 7700,
      pending: 500,
      currency: 'XAF',
    });
    expect(referralEarnings(null)).toEqual({
      earned: 0,
      pending: 0,
      currency: null,
    });
  });
});

function merchant(
  businessId: string,
  salePercentEarned: number,
  bonus: number | null
): EarningItem {
  return {
    id: `m-${businessId}`,
    kind: 'merchant_referral',
    paymentStatus: bonus ? 'paid' : 'unpaid',
    title: businessId,
    currency: 'XAF',
    deadline: null,
    nextStep: 'paid',
    structure: {
      type: 'merchant_referral',
      businessId,
      ownerName: null,
      phone: null,
      email: null,
      selfSaleAmount: 5000,
      otherBuyerAmount: 7500,
      salePercent: 1,
      salePercentEarned,
      onboarding: {
        status: bonus ? 'paid' : 'pending',
        paidAmount: bonus,
        paidAt: null,
        minItems: 2,
        itemsApproved: 3,
        minSalesTotal: 2500,
        salesTotal: 3000,
        windowEndsAt: null,
      },
    },
  };
}

describe('earningsByBusiness + prospectBusinessRows', () => {
  it('adds the paid bonus to the 1% share and builds rows newest first', () => {
    const earned = earningsByBusiness([
      merchant('b1', 300, 7500),
      merchant('b2', 0, null),
      { ...merchant('x', 0, null), structure: { type: 'payment_schedule' } },
    ]);
    expect(earned).toEqual({ b1: 7800, b2: 0 });

    const base = {
      lifecycleStatus: 'active',
      itemsRejected: 0,
      itemsPending: 0,
    };
    const list: ReferredBusinessFollowUp[] = [
      {
        ...base,
        businessId: 'b1',
        businessName: 'Old',
        followUpStatus: 'active',
        itemsApproved: 12,
        createdAt: '2026-10-01',
      },
      {
        ...base,
        businessId: 'b2',
        businessName: 'New',
        followUpStatus: 'contract_pending',
        itemsApproved: 1,
        createdAt: '2026-11-20',
        commission: {
          status: 'pending',
          paidAmount: null,
          currency: 'XAF',
          paidAt: null,
          requirements: {
            itemsApproved: 1,
            minItems: 2,
            salesTotal: 0,
            minSalesTotal: 2500,
            windowEndsAt: null,
            requiresSale: true,
          },
        },
      },
    ];
    expect(prospectBusinessRows(list, earned)).toEqual([
      {
        id: 'b2',
        name: 'New',
        state: 'setting_up',
        itemsApproved: 1,
        itemsMissing: 1,
        earned: 0,
      },
      {
        id: 'b1',
        name: 'Old',
        state: 'active',
        itemsApproved: 12,
        itemsMissing: 0,
        earned: 7800,
      },
    ]);
  });
});

describe('earnMoney', () => {
  it('puts FCFA after the amount with non-breaking spaces', async () => {
    const { earnMoney } = await import('./agentHomeMode');
    expect(earnMoney(7500, 'XAF', 'en')).toBe('7,500\u00A0FCFA');
    expect(earnMoney(7500, 'XAF', 'fr')).toBe('7\u00A0500\u00A0FCFA');
    expect(earnMoney(25, 'CAD', 'en')).toBe('25.00\u00A0CAD');
    expect(earnMoney(25, 'CAD', 'fr')).toBe('25,00\u00A0$CA');
  });
});
