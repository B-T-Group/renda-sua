import React from 'react';
import { cleanup, fireEvent } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import type { BusinessVerificationStatus } from '@/services/businessVerificationApi';
import { BusinessOperationalSetupCard } from './BusinessOperationalSetupCard';

function makeStatus(
  overrides: Partial<BusinessVerificationStatus> = {}
): BusinessVerificationStatus {
  return {
    is_verified: false,
    lifecycle_status: 'created',
    can_accept_orders: false,
    accountFullName: 'Jane Owner',
    nextAction: 'sign_agreement',
    paymentRail: 'stripe',
    steps: {
      agreement: { complete: false },
      stripeConnect: { complete: false, status: 'not_started', connected: false },
    },
    ...overrides,
  };
}

describe('BusinessOperationalSetupCard', () => {
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders both steps and wires contract + Stripe payout CTAs', async () => {
    const onSignContract = jest.fn();
    const onSetupStripePayouts = jest.fn();
    const onSetupMobileMoneyPayouts = jest.fn();

    const { getByTestId, getByText } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus()}
          onSignContract={onSignContract}
          onSetupStripePayouts={onSetupStripePayouts}
          onSetupMobileMoneyPayouts={onSetupMobileMoneyPayouts}
        />
      </ThemeProvider>
    );

    expect(getByTestId('dashboard-operational-setup-card')).toBeTruthy();
    expect(getByText('0 of 2 done')).toBeTruthy();
    await fireEvent.press(getByTestId('dashboard-setup-cta-contract'));
    await fireEvent.press(getByTestId('dashboard-setup-cta-payouts'));

    expect(onSignContract).toHaveBeenCalledTimes(1);
    expect(onSetupStripePayouts).toHaveBeenCalledTimes(1);
    expect(onSetupMobileMoneyPayouts).not.toHaveBeenCalled();
  });

  it('routes Mobile Money payout CTA to onSetupMobileMoneyPayouts', async () => {
    const onSetupMobileMoneyPayouts = jest.fn();
    const { getByTestId, getByText } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus({
            paymentRail: 'mobile_money',
            steps: {
              agreement: { complete: true },
              mobilePaymentPhone: { complete: false, hasVerifiedPhone: false },
            },
          })}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
          onSetupMobileMoneyPayouts={onSetupMobileMoneyPayouts}
        />
      </ThemeProvider>
    );

    expect(getByText('1 of 2 done')).toBeTruthy();
    await fireEvent.press(getByTestId('dashboard-setup-cta-payouts'));
    expect(onSetupMobileMoneyPayouts).toHaveBeenCalledTimes(1);
  });

  it('hides completely once both steps are done', async () => {
    const { queryByTestId } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus({
            lifecycle_status: 'active',
            can_accept_orders: true,
            nextAction: 'complete',
            steps: {
              agreement: { complete: true },
              stripeConnect: { complete: true, status: 'active', connected: true },
            },
          })}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
          onSetupMobileMoneyPayouts={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(queryByTestId('dashboard-operational-setup-card')).toBeNull();
  });

  it('renders natural French copy', async () => {
    await i18n.changeLanguage('fr');
    const { getByText } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus()}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
          onSetupMobileMoneyPayouts={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(getByText('Finalisez la configuration de votre entreprise')).toBeTruthy();
    expect(getByText('Signer le contrat')).toBeTruthy();
    expect(getByText('Configurer les paiements')).toBeTruthy();
  });
});
