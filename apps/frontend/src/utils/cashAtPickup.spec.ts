import {
  findCashPickupBlocker,
  formatCashPickupBlockerMessage,
  getBuyerReliabilityBadge,
  isCashAtPickupOrder,
  isCashOnlyVerificationStatus,
  isWithinStrikeDisputeWindow,
  resolveCheckoutPaymentMethodChoice,
} from './cashAtPickup';

const t = (_key: string, defaultValue: string, options?: Record<string, unknown>) =>
  options
    ? defaultValue.replace(/\{\{(\w+)\}\}/g, (_, k) => String(options[k] ?? ''))
    : defaultValue;

describe('cashAtPickup utils', () => {
  it('detects Cash at Pickup orders and cash-only verification status', () => {
    expect(isCashAtPickupOrder({ payment_method: 'cash_at_pickup' })).toBe(true);
    expect(isCashAtPickupOrder({ payment_method: 'mobile_money' })).toBe(false);
    expect(isCashOnlyVerificationStatus({ paymentRail: 'cash_only' })).toBe(true);
    expect(isCashOnlyVerificationStatus({ cashOnlyMarket: true })).toBe(true);
    expect(isCashOnlyVerificationStatus({ paymentRail: 'stripe', hasActiveOnlineRail: true })).toBe(false);
  });

  it('resolves checkout payment method across delivery, online-ready, and cash-only markets', () => {
    expect(
      resolveCheckoutPaymentMethodChoice({
        fulfillment: 'delivery',
        selected: 'cash_at_pickup',
        cashOnlyMarket: true,
      })
    ).toBe('online');
    expect(
      resolveCheckoutPaymentMethodChoice({
        fulfillment: 'pickup',
        selected: 'online',
        cashOnlyMarket: true,
      })
    ).toBe('cash_at_pickup');
    expect(
      resolveCheckoutPaymentMethodChoice({
        fulfillment: 'pickup',
        selected: 'cash_at_pickup',
        hasActiveOnlineRail: true,
        cashAtPickupEligible: true,
      })
    ).toBe('cash_at_pickup');
    expect(
      resolveCheckoutPaymentMethodChoice({
        fulfillment: 'pickup',
        selected: 'cash_at_pickup',
        hasActiveOnlineRail: true,
        cashAtPickupEligible: false,
      })
    ).toBe('online');
  });

  it('finds and formats Cash at Pickup blockers', () => {
    const blocker = findCashPickupBlocker([
      { code: 'OTHER_CODE', message: 'Other' },
      { code: 'CASH_PICKUP_MAX_OPEN_ORDERS', message: 'Max 2 open' },
    ]);
    expect(blocker?.code).toBe('CASH_PICKUP_MAX_OPEN_ORDERS');
    expect(formatCashPickupBlockerMessage(blocker!, t)).toContain('2 open Cash at Pickup orders');
    expect(
      findCashPickupBlocker([{ code: 'CASH_PICKUP_PHONE_UNVERIFIED', message: '' }])
    ).toBeNull();
    expect(
      formatCashPickupBlockerMessage(
        { code: 'CASH_PICKUP_COOLDOWN', message: '' },
        t
      )
    ).toContain('temporarily paused');
    expect(
      formatCashPickupBlockerMessage(
        { code: 'CASH_ONLY_MARKET_PICKUP_ONLY', message: '' },
        t
      )
    ).toContain('Store Pickup');
  });

  it('builds buyer reliability badges for new, reliable, 1-strike, and multi-strike buyers', () => {
    expect(
      getBuyerReliabilityBadge({ completed_orders_count: 0, noshow_strikes_90d: 0, is_new_buyer: true }, t)
    ).toEqual({ label: 'New buyer', color: 'info' });
    expect(
      getBuyerReliabilityBadge({ completed_orders_count: 7, noshow_strikes_90d: 0, is_new_buyer: false }, t)
    ).toEqual({ label: 'Reliable buyer · 7 completed', color: 'success' });
    expect(
      getBuyerReliabilityBadge({ completed_orders_count: 3, noshow_strikes_90d: 1, is_new_buyer: false }, t)
    ).toEqual({ label: '1 no-show (90d)', color: 'warning' });
    expect(
      getBuyerReliabilityBadge({ completed_orders_count: 1, noshow_strikes_90d: 2, is_new_buyer: false }, t)
    ).toEqual({ label: '2 no-shows (90d)', color: 'error' });
  });

  it('evaluates the 24h strike dispute window accurately', () => {
    const now = new Date('2026-12-24T20:00:00.000Z');
    expect(isWithinStrikeDisputeWindow('2026-12-24T08:00:00.000Z', now)).toBe(true);
    expect(isWithinStrikeDisputeWindow('2026-12-23T19:00:00.000Z', now)).toBe(false);
  });
});
