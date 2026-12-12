import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import { StripePayoutBanner } from './StripePayoutBanner';

const mockStartOnboarding = jest.fn();
const mockUseStripePayoutBlock = jest.fn();

jest.mock('../../hooks/useStripeConnect', () => ({
  useStripeConnect: () => ({ startOnboarding: mockStartOnboarding, loading: false }),
}));
jest.mock('../../hooks/useStripePayoutBlock', () => ({
  useStripePayoutCheck: () => ({
    check: mockUseStripePayoutBlock().block !== null,
    paymentRail: 'stripe',
    payoutReady: false,
    needsAccounts: false,
  }),
  useStripePayoutBlockFromAccounts: () => mockUseStripePayoutBlock().block,
}));
jest.mock('../../hooks/useAccountInfo', () => ({
  useAccountInfo: () => ({ accounts: [], loading: false }),
}));

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

function setup() {
  return render(
    <ThemeProvider theme={theme}>
      <I18nextProvider i18n={i18n}>
        <StripePayoutBanner />
      </I18nextProvider>
    </ThemeProvider>
  );
}

describe('StripePayoutBanner', () => {
  afterEach(async () => {
    cleanup();
    jest.clearAllMocks();
    await i18n.changeLanguage('en');
  });

  it('renders nothing when there is nothing to show', () => {
    mockUseStripePayoutBlock.mockReturnValue({ block: null });
    setup();
    expect(screen.queryByTestId('stripe-payout-banner')).toBeNull();
  });

  it('shows the amount, helper and one action in English', () => {
    mockUseStripePayoutBlock.mockReturnValue({ block: [{ currency: 'CAD', amount: 64.42 }] });
    setup();
    expect(
      screen.getByText('Finish your Stripe verification to receive 64.42 CAD')
    ).toBeTruthy();
    expect(
      screen.getByText('Stripe needs a few more details before we can send your earnings.')
    ).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Finish verification' }));
    expect(mockStartOnboarding).toHaveBeenCalledTimes(1);
  });

  it('shows French copy with the amount after the number', async () => {
    await i18n.changeLanguage('fr');
    mockUseStripePayoutBlock.mockReturnValue({ block: [{ currency: 'XAF', amount: 5000 }] });
    setup();
    expect(screen.getByText(/^Terminez votre vérification Stripe pour recevoir 5\s?000\s?FCFA$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Terminer la vérification' })).toBeTruthy();
  });
});
