import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { theme } from '../../../theme/theme';
import { SignupEntry } from './SignupEntry';
import { markBrandIntroSeen } from '../../../utils/brandIntroStorage';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string) => (typeof defaultValue === 'string' ? defaultValue : key),
    i18n: { language: 'en' },
  }),
}));
jest.mock('../wizard/SignupWizard', () => ({ SignupWizard: () => <div data-testid="wizard" /> }));
jest.mock('../../common/LanguageSwitcher', () => ({ __esModule: true, default: () => null }));
jest.mock('../../auth/LoginMethodDialog', () => ({ __esModule: true, default: () => null }));
jest.mock('../../auth/SocialAuthButtons', () => ({
  __esModule: true,
  default: ({ intent, activities }: { intent?: string; activities?: string[] }) => (
    <div data-testid="social" data-intent={intent} data-activities={(activities || []).join(',')} />
  ),
}));
jest.mock('../../../hooks/useCurrentLocation', () => ({
  useCurrentLocation: () => ({ getCurrentLocation: jest.fn(), loading: false, error: null }),
}));
jest.mock('../../../contexts/MarketContext', () => ({
  useMarket: () => ({ selectedMarket: { countryCode: 'CA', name: 'Canada' } }),
}));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const renderAt = (url: string) =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[url]}>
        <SignupEntry />
        <Where />
      </MemoryRouter>
    </ThemeProvider>
  );


describe('SignupEntry welcome intro', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: jest.fn() });
  });

  it('shows the welcome slides first, and a card opens the matching pre-signup step', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    fireEvent.click(screen.getByTestId('brand-intro-row-business'));
    expect(screen.getByTestId('presignup-activities')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
  });

  it('Shoppers card opens the account step for Buy or rent', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-row-shopper'));
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
    expect(screen.getByTestId('social').getAttribute('data-intent')).toBe('client');
  });

  it('Agents card opens the agent focus step then the account step', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-row-agent'));
    expect(screen.getByTestId('presignup-agentFocus')).toBeTruthy();
    fireEvent.click(screen.getByTestId('presignup-agent-continue'));
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
    expect(screen.getByTestId('social').getAttribute('data-intent')).toBe('agent');
  });

  it('cards are buttons with an accessible name', () => {
    renderAt('/signup');
    const card = screen.getByTestId('brand-intro-row-business');
    expect(card.tagName).toBe('BUTTON');
    expect(card.getAttribute('aria-label')).toContain('Sell my products');
  });
});

describe('SignupEntry pre-signup redesign', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    markBrandIntroSeen();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: jest.fn() });
  });

  it('always opens on the combined welcome screen, even if the welcome was seen before', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    for (const id of ['business', 'agent', 'shopper']) expect(screen.getByTestId('brand-intro-row-' + id)).toBeTruthy();
    expect(screen.getByText('Welcome to Rendasua')).toBeTruthy();
    expect(screen.getByTestId('brand-intro-login')).toBeTruthy();
    expect(screen.queryByTestId('brand-intro-next')).toBeNull();
    expect(screen.queryByText('What would you like to do?')).toBeNull();
    expect(screen.queryByTestId('social')).toBeNull();
    expect(screen.queryByTestId('wizard')).toBeNull();
  });

  it('Buy or rent goes straight to the account step', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-row-shopper'));
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
    expect(screen.getByTestId('social').getAttribute('data-intent')).toBe('client');
  });

  it('Sell asks activities, then business name, then store address, then the account step', async () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-row-business'));
    expect(screen.getByTestId('presignup-activities')).toBeTruthy();
    expect((screen.getByTestId('presignup-activities-continue') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('presignup-activity-store'));
    fireEvent.click(screen.getByTestId('presignup-activity-rentals'));
    fireEvent.click(screen.getByTestId('presignup-activities-continue'));
    expect(screen.getByTestId('presignup-businessName')).toBeTruthy();
    fireEvent.change(screen.getByTestId('presignup-business-name'), { target: { value: 'Chez Awa' } });
    fireEvent.click(screen.getByTestId('presignup-name-continue'));
    expect(screen.getByTestId('presignup-storeAddress')).toBeTruthy();
    fireEvent.click(screen.getByTestId('presignup-address-manual'));
    fireEvent.change(screen.getByTestId('presignup-store-street'), { target: { value: '123 Main St' } });
    fireEvent.change(screen.getByTestId('presignup-store-region'), { target: { value: 'Quebec' } });
    fireEvent.change(screen.getByTestId('presignup-store-city'), { target: { value: 'Montreal' } });
    fireEvent.change(screen.getByTestId('presignup-store-postal'), { target: { value: 'H2X 1Y4' } });
    fireEvent.click(screen.getByTestId('presignup-address-continue'));
    expect(await screen.findByTestId('presignup-account')).toBeTruthy();
    const social = screen.getByTestId('social');
    expect(social.getAttribute('data-activities')).toBe('store,rentals');
    expect(social.getAttribute('data-intent')).toBe('business_sell');
  });

  it('deep link intent=agent opens the agent focus step', () => {
    renderAt('/signup?intent=agent');
    expect(screen.getByTestId('presignup-agentFocus')).toBeTruthy();
  });

  it('deep link alias intent=restaurant preselects restaurant and asks the business name then store address', () => {
    renderAt('/signup?intent=restaurant');
    expect(screen.getByTestId('presignup-businessName')).toBeTruthy();
    fireEvent.change(screen.getByTestId('presignup-business-name'), { target: { value: 'Chez Awa' } });
    fireEvent.click(screen.getByTestId('presignup-name-continue'));
    expect(screen.getByTestId('presignup-storeAddress')).toBeTruthy();
  });

  it('deep link intent=business opens the activities step', () => {
    renderAt('/signup?intent=business');
    expect(screen.getByTestId('presignup-activities')).toBeTruthy();
  });

  it('start=details opens the existing signup form', () => {
    renderAt('/signup?intent=client&start=details');
    expect(screen.getByTestId('wizard')).toBeTruthy();
  });

  it('Skip browses the marketplace', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-skip'));
    expect(screen.getByTestId('where').textContent).toBe('/items');
  });

  it.each([
    ['sell', 'presignup-businessName'],
    ['deliver', 'presignup-agentFocus'],
    ['buy', 'presignup-account'],
    ['restaurant', 'presignup-businessName'],
  ])('deep link intent=%s skips the welcome screen', (intent, testId) => {
    renderAt('/signup?intent=' + intent);
    expect(screen.queryByTestId('brand-intro')).toBeNull();
    expect(screen.getByTestId(testId)).toBeTruthy();
  });

  it.each(['deliver', 'buy'])('Back from the %s account step returns to the welcome cards', (intent) => {
    renderAt('/signup?intent=' + intent + '&ref=ABC123');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    expect(screen.getByTestId('where').textContent).toBe('/signup?ref=ABC123');
    expect(sessionStorage.getItem('signupPresignup.v1')).toBeNull();
  });
});

describe('SignupEntry from the login create-account link', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    markBrandIntroSeen();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: jest.fn() });
  });

  it('opens the welcome role cards and preserves the referral parameter', () => {
    renderAt('/signup?start=welcome&ref=ABC123');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    expect(screen.getByTestId('where').textContent).toBe('/signup?start=welcome&ref=ABC123');
    fireEvent.click(screen.getByTestId('brand-intro-row-shopper'));
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
  });
});

describe('SignupEntry welcome actions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: jest.fn() });
  });

  it('offers login at the top and browsing at the bottom on a direct visit', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro-login').textContent).toBe('Log in');
    expect(screen.getByTestId('brand-intro-footer').textContent).toBe('Browse first');
    expect(screen.queryByTestId('brand-intro-back')).toBeNull();
    expect(screen.queryByText('Skip')).toBeNull();
  });

  it('shows only a back arrow when opened from inside the site', () => {
    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={['/items', '/signup?start=welcome']} initialIndex={1}>
          <SignupEntry />
          <Where />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(screen.queryByTestId('brand-intro-login')).toBeNull();
    expect(screen.queryByTestId('brand-intro-skip')).toBeNull();
    fireEvent.click(screen.getByTestId('brand-intro-back'));
    expect(screen.getByTestId('where').textContent).toBe('/items');
  });
});
