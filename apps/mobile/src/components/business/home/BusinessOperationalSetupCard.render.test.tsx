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
    accountFullName: 'Amina K',
    nextAction: 'sign_agreement',
    paymentRail: 'mobile_money',
    steps: {
      agreement: { complete: false },
      catalog: { complete: false, hasApprovedItem: false },
      mobilePaymentPhone: { complete: false, hasVerifiedPhone: false },
    },
    ...overrides,
  };
}

describe('BusinessOperationalSetupCard', () => {
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders only 1 step (contract) for non-Stripe merchants without an item step', async () => {
    const onSignContract = jest.fn();
    const onSetupStripePayouts = jest.fn();

    const { getByTestId, queryByTestId, getByText } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus()}
          onSignContract={onSignContract}
          onSetupStripePayouts={onSetupStripePayouts}
        />
      </ThemeProvider>
    );

    expect(getByTestId('business-operational-setup-card')).toBeTruthy();
    expect(getByTestId('business-setup-step-contract')).toBeTruthy();
    expect(queryByTestId('business-setup-step-products')).toBeNull();
    expect(queryByTestId('business-setup-step-payouts')).toBeNull();
    expect(getByText('0 of 1 done')).toBeTruthy();

    await fireEvent.press(getByTestId('business-setup-contract-cta'));
    expect(onSignContract).toHaveBeenCalledTimes(1);
  });

  it('renders Stripe payout step for Stripe-rail merchants', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus({
            paymentRail: 'stripe',
            steps: {
              agreement: { complete: false },
              stripeConnect: { complete: false, status: 'not_started', connected: false },
            },
          })}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(getByTestId('business-setup-step-contract')).toBeTruthy();
    expect(getByTestId('business-setup-step-payouts')).toBeTruthy();
    expect(queryByTestId('business-setup-step-products')).toBeNull();
  });

  it('renders French copy cleanly', async () => {
    await i18n.changeLanguage('fr');
    const { getByText } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus()}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
          onAddProducts={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(getByText('Finalisez la configuration de votre boutique')).toBeTruthy();
    expect(getByText('Signer le contrat')).toBeTruthy();
  });

  it('shows a skeleton instead of stale pending steps while the status is loading or refreshing', async () => {
    const { getByTestId, getAllByTestId, queryByTestId, queryByText } =
      await renderWithProviders(
        <ThemeProvider>
          <BusinessOperationalSetupCard
            status={makeStatus()}
            loading
            onSignContract={jest.fn()}
            onSetupStripePayouts={jest.fn()}
          />
        </ThemeProvider>
      );

    expect(getByTestId('business-operational-setup-card-skeleton')).toBeTruthy();
    expect(getAllByTestId('business-setup-step-skeleton')).toHaveLength(2);
    expect(queryByTestId('business-operational-setup-card')).toBeNull();
    expect(queryByTestId('business-setup-contract-cta')).toBeNull();
    expect(queryByText('Sign contract')).toBeNull();
  });

  it('shows the skeleton on first load before any status is known', async () => {
    const { getByTestId } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={null}
          loading
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
        />
      </ThemeProvider>
    );
    expect(getByTestId('business-operational-setup-card-skeleton')).toBeTruthy();
  });

  it('renders the loaded steps once refreshing has finished', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus()}
          loading={false}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
        />
      </ThemeProvider>
    );
    expect(queryByTestId('business-operational-setup-card-skeleton')).toBeNull();
    expect(getByTestId('business-setup-step-contract')).toBeTruthy();
  });

  it('stays hidden while refreshing when setup is already complete', async () => {
    const { queryByTestId } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={makeStatus({
            lifecycle_status: 'active',
            steps: {
              agreement: { complete: true },
              catalog: { complete: true, hasApprovedItem: true },
            },
          })}
          loading
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
        />
      </ThemeProvider>
    );
    expect(queryByTestId('business-operational-setup-card-skeleton')).toBeNull();
    expect(queryByTestId('business-operational-setup-card')).toBeNull();
  });

  it('hides the skeleton before verification loads when loading is suppressed by setup_complete', async () => {
    const { queryByTestId } = await renderWithProviders(
      <ThemeProvider>
        <BusinessOperationalSetupCard
          status={null}
          loading={false}
          onSignContract={jest.fn()}
          onSetupStripePayouts={jest.fn()}
        />
      </ThemeProvider>
    );
    expect(queryByTestId('business-operational-setup-card-skeleton')).toBeNull();
    expect(queryByTestId('business-operational-setup-card')).toBeNull();
  });
});
