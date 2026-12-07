import { shouldShowProfileMobileMoneySection } from './profileMobileMoneyVisibility';

describe('shouldShowProfileMobileMoneySection', () => {
  it('hides the card while the payment rail is still unresolved', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        railUnresolved: true,
        isStripeEnabled: false,
        profileCountry: 'CM',
      })
    ).toBe(false);
  });

  it('hides the card for Stripe-rail users, even with a MoMo country or linked numbers', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: true,
        profileCountry: 'CA',
        hasLinkedPhones: true,
      })
    ).toBe(false);
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: true,
        profileCountry: 'CM',
      })
    ).toBe(false);
  });

  it('shows the card for Cameroon, Gabon, and Togo Mobile Money users', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'CM',
      })
    ).toBe(true);
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'GA',
      })
    ).toBe(true);
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'TG',
      })
    ).toBe(true);
  });

  it('does not show the card for a Canada user just because a profile phone exists', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: 'CA',
        hasLinkedPhones: false,
      })
    ).toBe(false);
  });

  it('shows the card for a confirmed MoMo-rail user who already linked a number', () => {
    expect(
      shouldShowProfileMobileMoneySection({
        isStripeEnabled: false,
        profileCountry: null,
        hasLinkedPhones: true,
      })
    ).toBe(true);
  });
});
