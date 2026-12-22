import {
  cardSpanTooLong,
  listingStripeRequestsClosed,
} from './cardWindow';

describe('rental card window client gates', () => {
  it('limits pickup-auth rentals by duration', () => {
    expect(cardSpanTooLong('2026-12-21T09:00:00.000Z', '2026-12-27T09:00:00.000Z', 6)).toBe(false);
    expect(cardSpanTooLong('2026-12-21T09:00:00.000Z', '2026-12-28T09:00:00.000Z', 6)).toBe(true);
    expect(cardSpanTooLong(null, '2026-12-28T09:00:00.000Z', 6)).toBe(false);
  });

  it('closes listing Stripe requests from the listing field, then the country flags', () => {
    expect(
      listingStripeRequestsClosed(
        true,
        { stripe_requests_open: false },
        { rentals_v1_pilot_enabled: true, rentals_stripe_v1_enabled: true }
      )
    ).toBe(true);
    expect(
      listingStripeRequestsClosed(
        true,
        { stripe_requests_open: true },
        { rentals_v1_pilot_enabled: true, rentals_stripe_v1_enabled: false }
      )
    ).toBe(false);
    expect(
      listingStripeRequestsClosed(true, {}, { rentals_v1_pilot_enabled: true, rentals_stripe_v1_enabled: false })
    ).toBe(true);
    expect(
      listingStripeRequestsClosed(false, { stripe_requests_open: false }, { rentals_v1_pilot_enabled: true })
    ).toBe(false);
  });
});
