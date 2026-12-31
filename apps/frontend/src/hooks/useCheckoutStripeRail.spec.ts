import {
  getPreflightCheckoutMethod,
  resolveCheckoutStripeRail,
  resolvePickupPaymentTiming,
} from './useCheckoutStripeRail';

describe('web checkout payment rail', () => {
  it('pays now for Canadian card pickup when supported payment systems cannot load', () => {
    const method = getPreflightCheckoutMethod({
      checkout_method: 'STRIPE',
      groups: [{}],
    });
    expect(
      resolvePickupPaymentTiming(resolveCheckoutStripeRail(method, 'CA', []))
    ).toBe('pay_now');
  });

  it('keeps Mobile Money pickup paying at pickup according to server preflight', () => {
    const method = getPreflightCheckoutMethod({
      checkout_method: 'MOBILE_MONEY',
      groups: [{}],
    });
    expect(
      resolvePickupPaymentTiming(
        resolveCheckoutStripeRail(method, 'CM', [
          { country: 'CM', name: 'stripe' },
        ])
      )
    ).toBe('pay_at_pickup');
  });

  it('ignores early-exit responses that do not identify the payment rail', () => {
    expect(
      getPreflightCheckoutMethod({
        checkout_method: 'MOBILE_MONEY',
        groups: [],
      })
    ).toBeUndefined();
    expect(getPreflightCheckoutMethod(null)).toBeUndefined();
  });

  it('falls back to supported payment systems before preflight responds', () => {
    const systems = [{ country: 'CA', name: 'Stripe' }];
    expect(resolveCheckoutStripeRail(undefined, 'ca', systems)).toBe(true);
    expect(resolveCheckoutStripeRail(undefined, 'CM', systems)).toBe(false);
    expect(resolveCheckoutStripeRail(undefined, null, systems)).toBe(false);
  });
});
