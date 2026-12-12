import { describe, expect, it } from 'vitest';
import {
  getStripePayoutBlock,
  isConnectPayoutReady,
  needsPayoutBalanceCheck,
} from './stripePayoutBlock';

const loc = (currency: string, balance: number, extra = {}) => ({
  currency,
  available_balance: balance,
  business_location_id: 'loc-1',
  ...extra,
});

describe('isConnectPayoutReady', () => {
  it('needs charges AND payouts', () => {
    expect(isConnectPayoutReady({ chargesEnabled: true, payoutsEnabled: true })).toBe(true);
    expect(isConnectPayoutReady({ chargesEnabled: true, payoutsEnabled: false })).toBe(false);
    expect(isConnectPayoutReady({ chargesEnabled: false, payoutsEnabled: true })).toBe(false);
    expect(isConnectPayoutReady(null)).toBe(false);
  });
});

describe('getStripePayoutBlock', () => {
  it('shows the waiting amount when Stripe is not payout-ready (Le Taliet case)', () => {
    expect(
      getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: false, accounts: [loc('CAD', 64.42)] })
    ).toEqual([{ currency: 'CAD', amount: 64.42 }]);
  });

  it('adds up several location wallets in the same currency', () => {
    expect(
      getStripePayoutBlock({
        paymentRail: 'stripe',
        payoutReady: false,
        accounts: [loc('CAD', 10.1), loc('CAD', 20.2), loc('USD', 5)],
      })
    ).toEqual([
      { currency: 'CAD', amount: 30.3 },
      { currency: 'USD', amount: 5 },
    ]);
  });

  it('hides for Mobile Money merchants', () => {
    expect(
      getStripePayoutBlock({ paymentRail: 'mobile_money', payoutReady: false, accounts: [loc('XAF', 5000)] })
    ).toBeNull();
    expect(getStripePayoutBlock({ paymentRail: null, payoutReady: false, accounts: [loc('XAF', 5000)] })).toBeNull();
  });

  it('hides when Connect is payout-ready or still unknown', () => {
    expect(getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: true, accounts: [loc('CAD', 64.42)] })).toBeNull();
    expect(getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: null, accounts: [loc('CAD', 64.42)] })).toBeNull();
    expect(getStripePayoutBlock({ paymentRail: 'stripe', accounts: [loc('CAD', 64.42)] })).toBeNull();
  });

  it('hides when nothing is waiting', () => {
    expect(getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: false, accounts: [loc('CAD', 0)] })).toBeNull();
    expect(getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: false, accounts: [] })).toBeNull();
    expect(getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: false, accounts: null })).toBeNull();
    expect(getStripePayoutBlock({ paymentRail: 'stripe', payoutReady: false, accounts: [loc('CAD', 0.004)] })).toBeNull();
  });

  it('ignores personal wallets and inactive accounts', () => {
    expect(
      getStripePayoutBlock({
        paymentRail: 'stripe',
        payoutReady: false,
        accounts: [loc('CAD', 50, { business_location_id: null }), loc('CAD', 20, { is_active: false })],
      })
    ).toBeNull();
  });
});

describe('needsPayoutBalanceCheck', () => {
  it('only asks for balances when Stripe is known not ready', () => {
    expect(needsPayoutBalanceCheck({ paymentRail: 'stripe', payoutReady: false })).toBe(true);
    expect(needsPayoutBalanceCheck({ paymentRail: 'stripe', payoutReady: true })).toBe(false);
    expect(needsPayoutBalanceCheck({ paymentRail: 'stripe', payoutReady: null })).toBe(false);
    expect(needsPayoutBalanceCheck({ paymentRail: 'mobile_money', payoutReady: false })).toBe(false);
  });
});
