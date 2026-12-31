import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { BrandIntro } from './BrandIntro';
import { resetFirstVisitWelcomeForTests } from './firstVisitWelcome';
import { capturePostHogEvent } from '../../utils/posthog';

jest.mock('../../utils/posthog', () => ({ capturePostHogEvent: jest.fn() }));
jest.mock('../common/LanguageSwitcher', () => ({
  __esModule: true,
  default: ({ onLanguageChange }: { onLanguageChange?: (from: string, to: string) => void }) => (
    <>
      <button onClick={() => onLanguageChange?.(mockLanguage, 'fr')}>Change to French</button>
      <button onClick={() => onLanguageChange?.(mockLanguage, mockLanguage)}>Same language</button>
    </>
  ),
}));

let mockLanguage = 'en';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, def?: string) => def || _k,
    i18n: { language: mockLanguage },
  }),
}));

describe('web welcome analytics', () => {
  const capture = capturePostHogEvent as jest.Mock;
  const events = (name: string) => capture.mock.calls.filter((c) => c[0] === name);
  const base = { first_launch: true, language: 'en', platform: 'web' };

  beforeEach(() => {
    jest.useFakeTimers();
    capture.mockClear();
    mockLanguage = 'en';
    window.localStorage.clear();
    resetFirstVisitWelcomeForTests();
    window.scrollTo = jest.fn();
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
    }));
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  const ui = () => (
    <React.StrictMode>
      <BrandIntro onSelectAudience={jest.fn()} onSkip={jest.fn()} onLogin={jest.fn()} />
    </React.StrictMode>
  );

  it('records one view and each selected option and language change once', () => {
    const view = render(ui());
    view.rerender(ui());
    expect(events('welcome_viewed')).toEqual([['welcome_viewed', base]]);

    for (const id of ['business', 'agent', 'shopper']) {
      fireEvent.click(screen.getByTestId('brand-intro-row-' + id));
    }
    fireEvent.click(screen.getByTestId('brand-intro-skip'));
    fireEvent.click(screen.getByTestId('brand-intro-login'));
    fireEvent.click(screen.getByTestId('welcome-story-how'));
    expect(events('welcome_option_selected')).toEqual(
      ['business', 'agent', 'shopper', 'browse_first', 'log_in', 'how_it_works'].map((option) => [
        'welcome_option_selected',
        { option, ...base },
      ])
    );

    fireEvent.click(screen.getByText('Same language', { selector: 'button' }));
    expect(events('welcome_language_changed')).toHaveLength(0);
    fireEvent.click(screen.getByText('Change to French'));
    expect(events('welcome_language_changed')).toEqual([
      ['welcome_language_changed', { from: 'en', to: 'fr' }],
    ]);
    mockLanguage = 'fr';
    view.rerender(ui());
    expect(events('welcome_viewed')).toHaveLength(1);

    cleanup();
    resetFirstVisitWelcomeForTests();
    capture.mockClear();
    render(ui());
    expect(events('welcome_viewed')).toEqual([
      ['welcome_viewed', { first_launch: false, language: 'fr', platform: 'web' }],
    ]);
  });

  it('records manual swipes but not automatic rotation', () => {
    render(ui());
    act(() => {
      jest.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId('welcome-story-dot-1').getAttribute('aria-current')).toBe('true');
    expect(events('welcome_story_swiped')).toHaveLength(0);

    const viewport = screen.getByTestId('welcome-story-viewport');
    const pointer = (type: string, x: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 10 });
      Object.defineProperty(event, 'pointerType', { value: 'touch' });
      fireEvent(viewport, event);
    };
    pointer('pointerdown', 200);
    pointer('pointerup', 100);
    expect(events('welcome_story_swiped')).toEqual([
      ['welcome_story_swiped', { slide_index: 2 }],
    ]);
  });
});
