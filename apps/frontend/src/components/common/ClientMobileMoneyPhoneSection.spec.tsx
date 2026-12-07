import { render, screen } from '@testing-library/react';
import React from 'react';
import { ClientMobileMoneyPhoneSection } from './ClientMobileMoneyPhoneSection';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (
      key: string,
      defaultValue?: string | Record<string, unknown>,
      options?: Record<string, unknown>
    ) => {
      const template = typeof defaultValue === 'string' ? defaultValue : key;
      const vars =
        options ??
        (defaultValue && typeof defaultValue === 'object'
          ? defaultValue
          : undefined);
      if (vars && typeof vars.phone === 'string') {
        return template.replace(/\{\{phone\}\}/g, vars.phone);
      }
      return template;
    },
  }),
}));

jest.mock('../../hooks/useMobilePaymentPhones', () => ({
  useMobilePaymentPhones: () => ({
    phones: [],
    loading: false,
    error: null,
    fetchPhones: jest.fn(),
    setDefaultPhone: jest.fn(),
    linkProfilePhone: jest.fn(),
  }),
}));

jest.mock('../dialogs/MobilePaymentPhoneVerifyModal', () => ({
  MobilePaymentPhoneVerifyModal: () => null,
}));

describe('ClientMobileMoneyPhoneSection Togo market', () => {
  it('shows the checkout linker for a Togo seller', () => {
    render(
      <ClientMobileMoneyPhoneSection
        variant="checkout"
        requireLinkedPhone
        profileCountry="TG"
      />
    );
    expect(
      screen.getByText('Link a Mobile Money number to continue.')
    ).toBeTruthy();
  });

  it('hides the section for a non-MoMo seller country', () => {
    const { container } = render(
      <ClientMobileMoneyPhoneSection
        variant="checkout"
        requireLinkedPhone
        profileCountry="CA"
      />
    );
    expect(container.firstChild).toBeNull();
  });
});

describe('ClientMobileMoneyPhoneSection profile rail', () => {
  it('hides the profile card for a Stripe-rail user with a Canadian phone', () => {
    const { container } = render(
      <ClientMobileMoneyPhoneSection
        variant="profile"
        isStripeEnabled
        profileCountry="CA"
        profilePhone="+15145550100"
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('hides the profile card while the rail is still unresolved', () => {
    const { container } = render(
      <ClientMobileMoneyPhoneSection
        variant="profile"
        railUnresolved
        isStripeEnabled={false}
        profileCountry="CM"
        profilePhone="+237600000000"
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows the profile card for a Cameroon Mobile Money user', () => {
    render(
      <ClientMobileMoneyPhoneSection
        variant="profile"
        isStripeEnabled={false}
        profileCountry="CM"
        profilePhone="+237600000000"
      />
    );
    expect(screen.getByText('Mobile Money number')).toBeTruthy();
    expect(screen.getByText('No Mobile Money number linked yet.')).toBeTruthy();
  });

  it('does not change checkout visibility based on the shopper rail flag', () => {
    render(
      <ClientMobileMoneyPhoneSection
        variant="checkout"
        requireLinkedPhone
        isStripeEnabled
        profileCountry="TG"
      />
    );
    expect(
      screen.getByText('Link a Mobile Money number to continue.')
    ).toBeTruthy();
  });
});

describe('ClientMobileMoneyPhoneSection profile phone CTA', () => {
  it('shows the short English label with the full phone number', () => {
    render(
      <ClientMobileMoneyPhoneSection
        variant="profile"
        isStripeEnabled={false}
        profileCountry="CM"
        profilePhone="+237670123456"
      />
    );
    expect(screen.getByText('Use +237670123456')).toBeTruthy();
    expect(screen.queryByText(/for Mobile Money/)).toBeNull();
  });
});
