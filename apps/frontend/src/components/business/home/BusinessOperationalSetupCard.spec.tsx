import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('shows a skeleton instead of stale pending steps while the status is loading or refreshing', () => {
    render(
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={theme}>
            <BusinessOperationalSetupCard status={makeStatus()} loading />
          </ThemeProvider>
        </I18nextProvider>
      </MemoryRouter>
    );
    expect(screen.getByTestId('business-operational-setup-card-skeleton')).toBeTruthy();
    expect(screen.getAllByTestId('business-setup-step-skeleton')).toHaveLength(2);
    expect(screen.queryByTestId('business-operational-setup-card')).toBeNull();
    expect(screen.queryByTestId('business-setup-contract-cta')).toBeNull();
    expect(screen.queryByText('Sign contract')).toBeNull();
  });

  it('shows the skeleton on first load before any status is known', () => {
    render(
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={theme}>
            <BusinessOperationalSetupCard status={null} loading />
          </ThemeProvider>
        </I18nextProvider>
      </MemoryRouter>
    );
    expect(screen.getByTestId('business-operational-setup-card-skeleton')).toBeTruthy();
  });

  it('renders the loaded steps once refreshing has finished', () => {
    render(
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={theme}>
            <BusinessOperationalSetupCard status={makeStatus()} loading={false} />
          </ThemeProvider>
        </I18nextProvider>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('business-operational-setup-card-skeleton')).toBeNull();
    expect(screen.getByTestId('business-setup-step-contract')).toBeTruthy();
  });

  it('stays hidden while refreshing when setup is already complete', () => {
    renderCard(
      makeStatus({
        lifecycle_status: 'active',
        contract: {
          complete: true,
          status: 'signed',
          version: '1',
          acceptedAt: '2026-12-01T00:00:00Z',
          contractId: 'c1',
          canDownload: true,
          boldSignEnabled: false,
        },
        steps: {
          agreement: { complete: true },
          catalog: { complete: true, hasApprovedItem: true },
        },
      })
    );
    expect(screen.queryByTestId('business-operational-setup-card')).toBeNull();
  });

  it('opens the merchant agreement from Sign contract', () => {
    renderCard(makeStatus());
    fireEvent.click(screen.getByTestId('business-setup-contract-cta'));
    expect(mockNavigate).toHaveBeenCalledWith('/business/merchant-agreement');
  });
});
