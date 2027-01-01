import React from 'react';
import { act, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import type { OnlinePaymentMethod } from '@/utils/onlinePaymentCopy';
import { CashAtPickupSelectorCard } from './CashAtPickupSelectorCard';
import { CashAtDeliveryOptionCard } from './CashAtDeliveryOptionCard';

const cases: Array<{
  lang: 'fr' | 'en';
  method: OnlinePaymentMethod;
  label: string;
  description: string;
}> = [
  {
    lang: 'fr',
    method: 'MOBILE_MONEY',
    label: 'Paiement Mobile Money',
    description: 'Payez dans l’application avec Mobile Money',
  },
  {
    lang: 'en',
    method: 'MOBILE_MONEY',
    label: 'Mobile Money payment',
    description: 'Pay in the app with Mobile Money',
  },
  {
    lang: 'fr',
    method: 'STRIPE',
    label: 'Paiement par carte',
    description: 'Payez dans l’application par carte',
  },
  {
    lang: 'en',
    method: 'STRIPE',
    label: 'Card payment',
    description: 'Pay in the app with a card',
  },
];

afterAll(async () => {
  await i18n.changeLanguage('en');
});

describe.each(cases)(
  'checkout payment labels ($lang, $method)',
  ({ lang, method, label, description }) => {
    beforeEach(async () => {
      await act(async () => {
        await i18n.changeLanguage(lang);
      });
    });

    it('renders the pickup payment option for the payment rail', async () => {
      await renderWithProviders(
        <ThemeProvider>
          <CashAtPickupSelectorCard
            selectedMethod="online"
            onSelectMethod={jest.fn()}
            cashEligible
            cashOnlyMarket={false}
            hasActiveOnlineRail
            onlineMethod={method}
          />
        </ThemeProvider>
      );
      expect(screen.getByText(label)).toBeTruthy();
      expect(screen.getByText(description)).toBeTruthy();
      expect(
        screen.queryByText(
          lang === 'fr' ? 'Paiement en ligne' : 'Online Payment'
        )
      ).toBeNull();
    });

    it('renders the delivery payment option for the payment rail', async () => {
      await renderWithProviders(
        <ThemeProvider>
          <CashAtDeliveryOptionCard
            value="online"
            onChange={jest.fn()}
            eligible
            onlineMethod={method}
          />
        </ThemeProvider>
      );
      if (method === 'STRIPE') {
        expect(
          screen.queryByTestId('payment-option-cash-at-delivery')
        ).toBeNull();
        return;
      }
      expect(screen.getByText(label)).toBeTruthy();
      expect(screen.getByText(description)).toBeTruthy();
      expect(
        screen.queryByText(lang === 'fr' ? 'Paiement en ligne' : 'Pay online')
      ).toBeNull();
    });
  }
);
