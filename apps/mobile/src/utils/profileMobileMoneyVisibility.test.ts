import { describe, expect, it, vi } from 'vitest';

vi.mock('./deviceDefaultCountry', () => ({
  getDeviceDefaultCountryCode: () => 'CM',
}));

import { shouldShowProfileMobileMoneySection } from './profileMobileMoneyVisibility';

const momoIsos = ['CM', 'GA', 'TG'] as const;

describe('shouldShowProfileMobileMoneySection', () => {
  it('hides the card while the payment rail is still unresolved', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        railUnresolved: true,
        isStripeEnabled: false,
        profileCountry: 'CM',
        momoCountryIsos: momoIsos,
      })
    ).toBe(false);
  });

  it('hides the card for Stripe-rail users, even with a profile phone country or linked numbers', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: true,
        profileCountry: 'CA',
        momoCountryIsos: momoIsos,
        hasLinkedPhones: true,
      })
    ).toBe(false);
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: true,
        profileCountry: 'CM',
        momoCountryIsos: momoIsos,
      })
    ).toBe(false);
  });

  it('shows the card for a Cameroon Mobile Money user', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'CM',
        momoCountryIsos: momoIsos,
      })
    ).toBe(true);
  });

  it('shows the card for Gabon and Togo Mobile Money users', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'GA',
        momoCountryIsos: momoIsos,
      })
    ).toBe(true);
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'TG',
        momoCountryIsos: momoIsos,
      })
    ).toBe(true);
  });

  it('does not show the card for a Canada user just because a profile phone exists', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'CA',
        momoCountryIsos: momoIsos,
        hasLinkedPhones: false,
      })
    ).toBe(false);
  });

  it('shows the card for a confirmed MoMo-rail user who already linked a number', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: null,
        momoCountryIsos: momoIsos,
        hasLinkedPhones: true,
      })
    ).toBe(true);
  });

  it('hides the card when the rail flag is unknown and the country is not a MoMo market', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        profileCountry: 'CA',
        momoCountryIsos: momoIsos,
        hasLinkedPhones: true,
      })
    ).toBe(false);
  });
});
