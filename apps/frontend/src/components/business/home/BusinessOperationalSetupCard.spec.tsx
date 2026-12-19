import { ThemeProvider } from '@mui/material/styles';
import { cleanup, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import type { BusinessVerificationStatus } from '../../../hooks/useBusinessVerification';
import { theme } from '../../../theme/theme';
import { BusinessOperationalSetupCard } from './BusinessOperationalSetupCard';

const mockNavigate = jest.fn();
const mockStartOnboarding = jest.fn(async () => undefined);

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('../../../hooks/useStripeConnect', () => ({
  useStripeConnect: () => ({
    startOnboarding: mockStartOnboarding,
    loading: false,
  }),
}));

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, fr: { translation: fr } },
  });
}

function makeStatus(
  overrides: Partial<BusinessVerificationStatus> = {}
): BusinessVerificationStatus {
  return {
    is_verified: false,
    lifecycle_status: 'created',
    accountFullName: 'Amina K',
    nextAction: 'sign_agreement',
    paymentRail: 'mobile_money',
    contract: {
      complete: false,
      status: 'not_sent',
      version: null,
      acceptedAt: null,
      contractId: null,
      canDownload: false,
      boldSignEnabled: false,
    },
    steps: {
      agreement: { complete: false },
      catalog: { complete: false, hasApprovedItem: false },
      mobilePaymentPhone: { complete: false, status: 'missing' },
    },
    ...overrides,
  };
}

function renderCard(status: BusinessVerificationStatus | null) {
  return render(
    <MemoryRouter>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={theme}>
          <BusinessOperationalSetupCard status={status} />
        </ThemeProvider>
      </I18nextProvider>
    </MemoryRouter>
  );
}

describe('BusinessOperationalSetupCard', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders only Sign your contract and Add your first products for non-Stripe merchants', () => {
    renderCard(makeStatus());
    expect(screen.getByTestId('business-setup-step-contract')).toBeTruthy();
    expect(screen.getByTestId('business-setup-step-products')).toBeTruthy();
    expect(screen.queryByTestId('business-setup-step-payouts')).toBeNull();
    expect(screen.getByTestId('business-setup-progress-chip').textContent).toContain('0 of 2 done');
  });

  it('renders Stripe payout step for Stripe-rail merchants', () => {
    renderCard(
      makeStatus({
        paymentRail: 'stripe',
        steps: {
          agreement: { complete: false },
          stripeConnect: { complete: false, status: 'not_started', connected: false },
        },
      })
    );
    expect(screen.getByTestId('business-setup-step-contract')).toBeTruthy();
    expect(screen.getByTestId('business-setup-step-payouts')).toBeTruthy();
    expect(screen.queryByTestId('business-setup-step-products')).toBeNull();
  });

  it('renders French copy cleanly', async () => {
    await i18n.changeLanguage('fr');
    renderCard(makeStatus());
    expect(screen.getByText('Finalisez la configuration de votre boutique')).toBeTruthy();
    expect(screen.getByText('Signer le contrat')).toBeTruthy();
    expect(screen.getByText('Ajouter des produits')).toBeTruthy();
  });
});
