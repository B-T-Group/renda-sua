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

describe('SignupEntry welcome intro (account-first)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: jest.fn() });
  });

  it('shows the welcome slides first, and Business card opens the account step directly', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    fireEvent.click(screen.getByTestId('brand-intro-row-business'));
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
    expect(screen.getByTestId('social').getAttribute('data-intent')).toBe('business_sell');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
  });

  it('Shoppers card opens the account step for Buy or rent', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-row-shopper'));
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
    expect(screen.getByTestId('social').getAttribute('data-intent')).toBe('client');
  });

  it('Agents card opens the account step directly with agent intent', () => {
    renderAt('/signup');
    fireEvent.click(screen.getByTestId('brand-intro-row-agent'));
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

describe('SignupEntry deep links (account-first)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    markBrandIntroSeen();
    Object.defineProperty(window, 'scrollTo', { writable: true, value: jest.fn() });
  });

  it('always opens on the combined welcome screen when no intent param is present', () => {
    renderAt('/signup');
    expect(screen.getByTestId('brand-intro')).toBeTruthy();
    for (const id of ['business', 'agent', 'shopper']) {
      expect(screen.getByTestId('brand-intro-row-' + id)).toBeTruthy();
    }
    expect(screen.getByTestId('brand-intro-login')).toBeTruthy();
    expect(screen.queryByTestId('social')).toBeNull();
  });

  it.each([
    ['/signup?intent=business', 'business_sell'],
    ['/signup?intent=sell', 'business_sell'],
    ['/signup?intent=restaurant', 'business_restaurant'],
    ['/signup?intent=agent', 'agent'],
    ['/signup?intent=deliver', 'agent'],
  ])('deep link %s skips welcome and opens account step with intent %s', (url, expectedIntent) => {
    renderAt(url);
    expect(screen.getByTestId('presignup-account')).toBeTruthy();
    expect(screen.getByTestId('social').getAttribute('data-intent')).toBe(expectedIntent);
  });
});
