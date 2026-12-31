import { cleanup, render, screen } from '@testing-library/react';
import { BrandIntro } from './BrandIntro';
import {
  FIRST_VISIT_WELCOME_KEY,
  isFirstVisitWelcome,
  resetFirstVisitWelcomeForTests,
} from './firstVisitWelcome';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';

jest.mock('../common/LanguageSwitcher', () => ({
  __esModule: true,
  default: ({ emphasized }: { emphasized?: boolean }) => (
    <span
      data-testid={emphasized ? 'language-emphasized' : 'language-normal'}
    />
  ),
}));

let mockLanguage = 'en';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, def?: string) => def || _k,
    i18n: { language: mockLanguage },
  }),
}));
jest.mock('../../assets/rendasua.svg', () => 'logo.svg', { virtual: true });

describe('web first visit welcome', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetFirstVisitWelcomeForTests();
    window.scrollTo = jest.fn();
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
    }));
  });
  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  const ui = () => (
    <BrandIntro
      onSelectAudience={jest.fn()}
      onSkip={jest.fn()}
      onLogin={jest.fn()}
    />
  );

  it.each(['en', 'fr'])(
    'welcomes the first visit in %s and uses the regular heading later',
    (lang) => {
      mockLanguage = lang;
      render(ui());
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        lang === 'fr' ? 'Bienvenue sur Rendasua' : 'Welcome to Rendasua'
      );
      expect(screen.getByTestId('language-emphasized')).toBeTruthy();
      expect(window.localStorage.getItem(FIRST_VISIT_WELCOME_KEY)).toBe('1');

      cleanup();
      resetFirstVisitWelcomeForTests();
      render(ui());
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Your market, in one app.'
      );
      expect(screen.getByTestId('language-normal')).toBeTruthy();
    }
  );

  it('provides translated headings and handles unavailable storage', () => {
    expect(en.brandIntro.who.firstLaunchTitle).toBe('Welcome to Rendasua');
    expect(fr.brandIntro.who.firstLaunchTitle).toBe('Bienvenue sur Rendasua');
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(isFirstVisitWelcome()).toBe(false);
  });
});
