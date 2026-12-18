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

describe('BusinessOperationalSetupCard (web)', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockStartOnboarding.mockClear();
  });

  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('renders both steps and navigates to contract & starts Stripe onboarding', () => {
    renderCard(makeStatus());
    expect(screen.getByTestId('dashboard-operational-setup-card')).toBeTruthy();
    expect(screen.getByText('0 of 2 done')).toBeTruthy();

    fireEvent.click(screen.getByTestId('dashboard-setup-cta-contract'));
    expect(mockNavigate).toHaveBeenCalledWith('/business/merchant-agreement');

    fireEvent.click(screen.getByTestId('dashboard-setup-cta-payouts'));
    expect(mockStartOnboarding).toHaveBeenCalledTimes(1);
  });

  it('routes Mobile Money payout CTA to /business/locations', () => {
    renderCard(
      makeStatus({
        paymentRail: 'mobile_money',
        steps: {
          agreement: { complete: true },
          mobilePaymentPhone: { complete: false },
        },
      })
    );
    expect(screen.getByText('1 of 2 done')).toBeTruthy();
    fireEvent.click(screen.getByTestId('dashboard-setup-cta-payouts'));
    expect(mockNavigate).toHaveBeenCalledWith('/business/locations');
  });

  it('hides when both steps are complete', () => {
    renderCard(
      makeStatus({
        lifecycle_status: 'active',
        steps: {
          agreement: { complete: true },
          stripeConnect: { complete: true, status: 'active', connected: true },
        },
      })
    );
    expect(screen.queryByTestId('dashboard-operational-setup-card')).toBeNull();
  });

  it('renders French copy cleanly', async () => {
    await i18n.changeLanguage('fr');
    renderCard(makeStatus());
    expect(screen.getByText('Finalisez la configuration de votre entreprise')).toBeTruthy();
    expect(screen.getByText('Signer le contrat')).toBeTruthy();
    expect(screen.getByText('Configurer les paiements')).toBeTruthy();
  });
});
