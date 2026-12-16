import React from 'react';
import { cleanup, fireEvent } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import { StripePayoutBanner } from './StripePayoutBanner';

describe('StripePayoutBanner', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders nothing without a block', async () => {
    const { queryByTestId } = await renderWithProviders(<ThemeProvider><StripePayoutBanner block={null} onAction={jest.fn()} /></ThemeProvider>);
    expect(queryByTestId('stripe-payout-banner')).toBeNull();
  });

  it('shows the amount, helper and one action in English', async () => {
    const onAction = jest.fn();
    const { getByText, getAllByRole } = await renderWithProviders(<ThemeProvider><StripePayoutBanner block={[{ currency: 'CAD', amount: 64.42 }]} onAction={onAction} /></ThemeProvider>);
    expect(getByText('Finish your Stripe verification to receive 64.42 CAD')).toBeTruthy();
    expect(getByText('Stripe needs a few more details before we can send your earnings.')).toBeTruthy();
    fireEvent.press(getByText('Finish verification'));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(getAllByRole('button')).toHaveLength(1);
  });

  it('shows French copy with the amount after the number', async () => {
    await i18n.changeLanguage('fr');
    const { getByText } = await renderWithProviders(<ThemeProvider><StripePayoutBanner block={[{ currency: 'XAF', amount: 5000 }]} onAction={jest.fn()} /></ThemeProvider>);
    expect(getByText(/^Terminez votre vérification Stripe pour recevoir 5\s?000\s?FCFA$/)).toBeTruthy();
    expect(getByText('Terminer la vérification')).toBeTruthy();
  });
});
