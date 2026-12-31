import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { BrandIntro } from './BrandIntro';
import SignupConsentNotice from '../auth/SignupConsentNotice';

jest.mock('../common/LanguageSwitcher', () => ({
  __esModule: true,
  default: () => null,
}));

let mockLanguage = 'en';
let mockReduced = false;

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, def?: string) => def || _k,
    i18n: { language: mockLanguage },
  }),
}));

jest.mock('../../assets/rendasua.svg', () => 'logo.svg', { virtual: true });

describe('web welcome story and consent', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockLanguage = 'en';
    mockReduced = false;
    window.scrollTo = jest.fn();
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? mockReduced : false,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
    }));
  });
  afterEach(() => jest.useRealTimers());

  const renderIntro = () => {
    const onSelect = jest.fn();
    render(<BrandIntro onSelectAudience={onSelect} onSkip={jest.fn()} onLogin={jest.fn()} />);
    return onSelect;
  };
  const active = () =>
    [0, 1, 2].find(
      (i) => screen.getByTestId('welcome-story-dot-' + i).getAttribute('aria-current') === 'true'
    );

  it('rotates every four seconds and leaves role cards immediately available', () => {
    const onSelect = renderIntro();
    expect(screen.queryByTestId('brand-intro-logo')).toBeNull();
    expect(active()).toBe(0);
    fireEvent.click(screen.getByTestId('brand-intro-row-shopper'));
    expect(onSelect).toHaveBeenCalledWith('shopper');
    act(() => {
      jest.advanceTimersByTime(4000);
    });
    expect(active()).toBe(1);
    fireEvent.click(screen.getByTestId('welcome-story-dot-2'));
    expect(active()).toBe(2);
  });

  it('does not auto-rotate with reduced motion and opens the explainer', () => {
    mockReduced = true;
    renderIntro();
    act(() => {
      jest.advanceTimersByTime(12000);
    });
    expect(active()).toBe(0);
    fireEvent.click(screen.getByTestId('welcome-story-how'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it.each([
    ['en', 'Terms', 'Privacy Policy'],
    ['fr', 'Conditions d’utilisation', 'Politique de confidentialité'],
  ])('shows separate legal links in %s', (lang, terms, privacy) => {
    mockLanguage = lang;
    render(<SignupConsentNotice />);
    expect(screen.getByRole('link', { name: terms }).getAttribute('href')).toBe('/terms');
    expect(screen.getByRole('link', { name: privacy }).getAttribute('href')).toBe('/privacy');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
