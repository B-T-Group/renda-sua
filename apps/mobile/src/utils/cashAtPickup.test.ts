import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  canDisputeCashStrike,
  formatNoshowCountdown,
  getCashAtPickupBlockerCopy,
  isCashAtPickupBlockerCode,
  isCashAtPickupOrder,
  isCashOnlyMarket,
  resolveBuyerReliabilityBadge,
  resolveEffectivePaymentMethod,
  resolveMerchantCashCollectAmount,
} from './cashAtPickup';
import { getBusinessOrderActions } from './businessOrderActions';
import { resolveDashboardSetupState } from './businessDashboardSetup';
import type { BusinessOrder } from '../types/business/orders';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';

const mockT = ((_key: string, defaultValue?: string) => defaultValue ?? _key) as unknown as TFunction;

describe('cashAtPickup utilities', () => {
  it('detects Cash at Pickup orders and cash-only markets', () => {
    expect(isCashAtPickupOrder({ payment_method: 'cash_at_pickup' })).toBe(true);
    expect(isCashAtPickupOrder({ payment_method: 'mobile_money' })).toBe(false);
    expect(isCashAtPickupOrder(null)).toBe(false);
    expect(isCashOnlyMarket({ cash_only_market: true })).toBe(true);
    expect(isCashOnlyMarket({ cash_only_market: false })).toBe(false);
  });

  it('resolves effective payment method for cash-only vs online-ready markets', () => {
    expect(
      resolveEffectivePaymentMethod({
        fulfillment: 'pickup',
        config: { cash_only_market: true } as any,
        selectedMethod: 'online',
      })
    ).toBe('cash_at_pickup');

    expect(
      resolveEffectivePaymentMethod({
        fulfillment: 'pickup',
        config: { cash_only_market: false, cash_at_pickup_eligible: true } as any,
        selectedMethod: 'cash_at_pickup',
      })
    ).toBe('cash_at_pickup');

    expect(
      resolveEffectivePaymentMethod({
        fulfillment: 'delivery',
        config: { cash_only_market: false, cash_at_pickup_eligible: true } as any,
        selectedMethod: 'cash_at_pickup',
      })
    ).toBe('online');
  });

  it('returns localized blocker copy for every Cash at Pickup blocker code', () => {
    const codes = [
      'CASH_PICKUP_MAX_OPEN_ORDERS',
      'CASH_PICKUP_COOLDOWN',
      'CASH_PICKUP_DISABLED',
      'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
      'CASH_ONLY_MARKET_PICKUP_ONLY',
      'CASH_AT_PICKUP_PICKUP_ONLY',
      'CASH_AT_PICKUP_NOT_ENABLED',
      'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED',
    ];
    for (const code of codes) {
      expect(isCashAtPickupBlockerCode(code)).toBe(true);
      const copy = getCashAtPickupBlockerCopy({ code, message: '' }, mockT);
      expect(copy).not.toBeNull();
      expect(copy!.title.length).toBeGreaterThan(3);
      expect(copy!.body.length).toBeGreaterThan(5);
    }
    expect(isCashAtPickupBlockerCode('OTHER_ERROR')).toBe(false);
    expect(isCashAtPickupBlockerCode('CASH_PICKUP_PHONE_UNVERIFIED')).toBe(false);
  });

  it('resolves buyer reliability badge tones cleanly', () => {
    expect(
      resolveBuyerReliabilityBadge({
        completed_orders_count: 5,
        noshow_strikes_90d: 0,
        is_new_buyer: false,
      })?.tone
    ).toBe('verified');

    expect(
      resolveBuyerReliabilityBadge({
        completed_orders_count: 0,
        noshow_strikes_90d: 0,
        is_new_buyer: true,
      })?.tone
    ).toBe('new');

    expect(
      resolveBuyerReliabilityBadge({
        completed_orders_count: 3,
        noshow_strikes_90d: 1,
        is_new_buyer: false,
      })?.tone
    ).toBe('caution');
  });

  it('formats no-show countdown accurately', () => {
    const now = Date.parse('2026-12-24T15:00:00.000Z');
    expect(formatNoshowCountdown('2026-12-24T15:35:00.000Z', now)).toBe('35 min');
    expect(formatNoshowCountdown('2026-12-24T16:15:00.000Z', now)).toBe('1h 15m');
    expect(formatNoshowCountdown('2026-12-24T14:55:00.000Z', now)).toBeNull();
  });

  it('checks 24h strike dispute eligibility', () => {
    const now = Date.parse('2026-12-24T15:00:00.000Z');
    expect(
      canDisputeCashStrike(
        {
          payment_method: 'cash_at_pickup',
          current_status: 'cancelled',
          updated_at: '2026-12-24T10:00:00.000Z',
        },
        now
      )
    ).toBe(true);

    expect(
      canDisputeCashStrike(
        {
          payment_method: 'cash_at_pickup',
          current_status: 'cancelled',
          updated_at: '2026-12-22T10:00:00.000Z',
        },
        now
      )
    ).toBe(false);

    expect(
      canDisputeCashStrike(
        {
          payment_method: 'cash_at_pickup',
          current_status: 'cancelled',
          updated_at: '2026-12-24T14:00:00.000Z',
          cash_pickup_strike: { status: 'disputed', disputed_at: '2026-12-24T14:30:00.000Z' },
        },
        now
      )
    ).toBe(false);
  });

  it('computes merchant cash collect amount without service fee', () => {
    expect(resolveMerchantCashCollectAmount({ business_net_total: 4500, subtotal: 4500, total_amount: 5000 })).toBe(4500);
    expect(resolveMerchantCashCollectAmount({ subtotal: 3200, total_amount: 3500 })).toBe(3200);
  });

  it('exposes completeCashPickup and Mark No-Show for both owner and delegate on ready_for_pickup', () => {
    const order = {
      id: 'ord-cash-1',
      current_status: 'ready_for_pickup',
      fulfillment_method: 'pickup',
      payment_method: 'cash_at_pickup',
      payment_timing: 'pay_at_pickup',
      payment_status: 'pending',
    } as unknown as BusinessOrder;

    const ownerIds = getBusinessOrderActions(order, { mode: 'owner' }).map((a) => a.id);
    const delegateIds = getBusinessOrderActions(order, { mode: 'delegate' }).map((a) => a.id);
    expect(ownerIds.slice(0, 2)).toEqual(['completeCashPickup', 'pickupFollowUp']);
    expect(delegateIds.slice(0, 2)).toEqual(['completeCashPickup', 'pickupFollowUp']);
    expect(ownerIds).not.toContain('requestPickupPayment');
    expect(delegateIds).not.toContain('requestPickupPayment');
  });

  it('skips payout step in cash-only market onboarding checklist', () => {
    const status: BusinessVerificationStatus = {
      is_verified: false,
      accountFullName: 'Kofi Mensah',
      nextAction: 'sign_agreement',
      requiresMerchantAction: true,
      paymentRail: 'cash_only',
      hasActiveOnlineRail: false,
      cashOnlyMarket: true,
      steps: {
        agreement: { complete: false },
        catalog: { complete: false, hasApprovedItem: false },
      },
    };
    const state = resolveDashboardSetupState(status);
    expect(state.visible).toBe(true);
    expect(state.cashOnlyMarket).toBe(true);
    expect(state.rail).toBe('cash_only');
    expect(state.payouts.applicable).toBe(false);
    expect(state.products.applicable).toBe(false);
    expect(state.totalCount).toBe(1);
    expect(state.doneCount).toBe(0);
  });

  it('uses typographic apostrophes in all French cashAtPickup strings and matches EN keys', () => {
    const frSection = JSON.stringify((fr as any).cashAtPickup);
    expect(frSection).not.toContain("'");
    expect(Object.keys((fr as any).cashAtPickup).sort()).toEqual(
      Object.keys((en as any).cashAtPickup).sort()
    );
  });
});
