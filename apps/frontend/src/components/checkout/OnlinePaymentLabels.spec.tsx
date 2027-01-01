import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import React from 'react';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { CashAtDeliveryPaymentSelector } from './CashAtDeliveryPaymentSelector';
import { CashAtPickupPaymentSelector } from './CashAtPickupPaymentSelector';

const mockI18n = createInstance();
mockI18n.init({
  lng: 'en',
  resources: { en: { translation: en }, fr: { translation: fr } },
  initImmediate: false,
  interpolation: { escapeValue: false },
});

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: mockI18n.t.bind(mockI18n), i18n: mockI18n }),
}));

describe('web checkout payment labels', () => {
  it.each([
    [
      'fr',
      'Paiement Mobile Money',
      'Payez dans l’application avec Mobile Money',
      'Payer par Mobile Money',
    ],
    [
      'en',
      'Mobile Money payment',
      'Pay in the app with Mobile Money',
      'Pay with Mobile Money',
    ],
  ])(
    'shows Mobile Money wording for pickup and delivery (%s)',
    async (lang, label, description, switchLabel) => {
      await mockI18n.changeLanguage(lang);
      const onChange = jest.fn();
      const pickup = render(
        <CashAtPickupPaymentSelector
          value="cash_at_pickup"
          onChange={onChange}
          hasActiveOnlineRail
          cashOnlyMarket={false}
          cashAtPickupEligible
          onlineMethod="MOBILE_MONEY"
          blocker={{ code: 'CASH_PICKUP_COOLDOWN', message: 'Paused' }}
        />
      );
      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.getByText(description)).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: switchLabel }));
      expect(onChange).toHaveBeenCalledWith('online');
      pickup.unmount();

      render(
        <CashAtDeliveryPaymentSelector
          value="online"
          onChange={jest.fn()}
          eligible
          onlineMethod="MOBILE_MONEY"
        />
      );
      const deliveryLabel =
        lang === 'fr' ? 'Payer maintenant par Mobile Money' : 'Pay now with Mobile Money';
      expect(screen.getByText(deliveryLabel)).toBeInTheDocument();
      expect(
        screen.getByText(
          lang === 'fr'
            ? 'Payez dans l’application avant la livraison'
            : 'Pay in the app before delivery'
        )
      ).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: deliveryLabel })).toBeInTheDocument();
      expect(screen.getAllByRole('radio')).toHaveLength(2);
      expect(
        screen.getByText(
          lang === 'fr'
            ? 'Payez le livreur en espèces ou par Mobile Money à la livraison.'
            : 'Pay the courier in cash or Mobile Money on delivery.'
        )
      ).toBeInTheDocument();
    }
  );

  it('keeps card-only wording for Stripe checkout', async () => {
    await mockI18n.changeLanguage('fr');
    const pickup = render(
      <CashAtPickupPaymentSelector
        value="online"
        onChange={jest.fn()}
        hasActiveOnlineRail
        cashOnlyMarket={false}
        cashAtPickupEligible
        onlineMethod="STRIPE"
      />
    );
    expect(screen.getByText(fr.checkout.stripeMethod)).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: fr.checkout.stripeMethod })
    ).toBeInTheDocument();
    expect(screen.getByTestId('payment-option-online').textContent).not.toMatch(
      /Mobile Money/
    );
    pickup.unmount();

    render(
      <CashAtDeliveryPaymentSelector
        value="online"
        onChange={jest.fn()}
        eligible
        alwaysShow
        onlineMethod="STRIPE"
      />
    );
    expect(screen.queryByTestId('payment-option-cash-at-delivery')).not.toBeInTheDocument();
    expect(screen.getByText('Carte bancaire')).toBeInTheDocument();
    expect(
      screen.getByTestId('payment-option-online-delivery').textContent
    ).not.toMatch(/Mobile Money/);
  });
});
