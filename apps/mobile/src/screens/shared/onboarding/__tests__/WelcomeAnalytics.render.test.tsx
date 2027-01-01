jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const id = (x: unknown) => x;
  const ease = Object.assign(() => id, { linear: id, quad: id, cubic: id });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    View,
    useSharedValue: (value: unknown) => ({ value }),
    useAnimatedStyle: () => ({}),
    withTiming: id,
    withSpring: id,
    withRepeat: id,
    withSequence: (...a: unknown[]) => a[a.length - 1],
    withDelay: (_d: number, v: unknown) => v,
    cancelAnimation: () => undefined,
    runOnJS: (fn: unknown) => fn,
    interpolate: () => 0,
    Extrapolation: { CLAMP: 'clamp' },
    Easing: { bezier: () => id, linear: id, quad: id, out: ease, inOut: ease },
  };
});
jest.mock('../../../../components/ftue/FtuePager', () => ({
  ParallaxLayer: ({ children }: { children: unknown }) => children,
}));
jest.mock('../../../../hooks/useLanguage', () => {
  return {
    useLanguage: () => {
      const i18n = jest.requireActual('../../../../i18n').default;
      return {
        currentLanguage: i18n.language,
        changeLanguage: (code: string) => i18n.changeLanguage(code),
        getAvailableLanguages: () => [
          { code: 'fr', name: 'Français', flag: '' },
          { code: 'en', name: 'English', flag: '' },
        ],
      };
    },
  };
});
jest.mock('expo-crypto', () => ({
  digestStringAsync: jest.fn(),
  CryptoDigestAlgorithm: {},
}));
import React from 'react';

import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { BrandIntroScreen } from '../BrandIntroScreen';

let mockReduced = false;
jest.mock('../../../../theme/motionHooks', () => ({
  useReducedMotion: () => mockReduced,
  usePressScale: () => ({
    animatedStyle: {},
    onPressIn: jest.fn(),
    onPressOut: jest.fn(),
  }),
}));
jest.mock('../../../../components/auth/MobileSocialAuthButtons', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    MobileSocialAuthButtons: () =>
      React.createElement(Text, null, 'Social signup'),
  };
});
jest.mock('../../../../services/signupDraftService', () => ({
  saveMobilePresignupDraft: jest.fn(() => Promise.resolve()),
  trackMobilePresignupSync: (p: unknown) => p,
  saveServerSignupDraftMobile: jest.fn(() =>
    Promise.resolve({ draftId: 'draft-test' })
  ),
}));
jest.mock('../../../../components/ftue/moments/primitives', () => ({
  useSettleIn: () => ({}),
}));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

import { act, cleanup } from '@testing-library/react-native';


jest.mock('../../../../services/posthog', () => ({ capturePostHogEvent: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PanResponder } from 'react-native';
import i18n from '../../../../i18n';
import { capturePostHogEvent } from '../../../../services/posthog';
import { resetFirstLaunchWelcomeForTests } from '../../../../utils/firstLaunchWelcome';

describe('welcome screen analytics', () => {
  const capture = capturePostHogEvent as jest.Mock;
  const base = { first_launch: true, language: 'en', platform: 'mobile' };
  const events = (name: string) => capture.mock.calls.filter((c) => c[0] === name);

  beforeEach(async () => {
    capture.mockClear();
    await AsyncStorage.clear();
    resetFirstLaunchWelcomeForTests();
    await i18n.changeLanguage('en');
    mockReduced = false;
    jest.useFakeTimers();
  });
  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
    jest.restoreAllMocks();
    await i18n.changeLanguage('en');
  });

  const ui = (props: Record<string, unknown> = {}) => (
    <BrandIntroScreen
      onSkip={jest.fn()}
      onLogin={jest.fn()}
      onSelectAudience={jest.fn()}
      {...props}
    />
  );

  it('records one view and each option once, and does not repeat views on language change', async () => {
    const onLogin = jest.fn();
    const onSkip = jest.fn();
    const onSelect = jest.fn();
    await wrap(ui({ onLogin, onSkip, onSelectAudience: onSelect }));
    await screen.findByText('Welcome to Rendasua');
    expect(events('welcome_viewed')).toEqual([['welcome_viewed', base]]);

    for (const id of ['business', 'agent', 'shopper']) {
      await fireEvent.press(screen.getByTestId('brand-intro-row-' + id));
    }
    await fireEvent.press(screen.getByTestId('brand-intro-skip'));
    await fireEvent.press(screen.getByTestId('intent-login'));
    await fireEvent.press(screen.getByTestId('welcome-story-how'));

    expect(events('welcome_option_selected')).toEqual(
      ['business', 'agent', 'shopper', 'browse_first', 'log_in', 'how_it_works'].map((option) => [
        'welcome_option_selected',
        { option, ...base },
      ])
    );
    expect(onLogin).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(3);

    await act(async () => {
      await i18n.changeLanguage('fr');
    });
    expect(events('welcome_viewed')).toHaveLength(1);

    await cleanup();
    resetFirstLaunchWelcomeForTests();
    capture.mockClear();
    await wrap(ui());
    await act(async () => {});
    expect(events('welcome_viewed')).toEqual([
      ['welcome_viewed', { first_launch: false, language: 'fr', platform: 'mobile' }],
    ]);
  });

  it('records language changes only when the language changes and records manual swipes only', async () => {
    const create = jest.spyOn(PanResponder, 'create');
    await wrap(ui());
    await screen.findByText('Welcome to Rendasua');

    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(events('welcome_story_swiped')).toHaveLength(0);

    const pan = create.mock.calls[create.mock.calls.length - 1][0];
    await act(async () => {
      pan.onPanResponderRelease?.({} as never, { dx: -80, vx: 0 } as never);
    });
    expect(events('welcome_story_swiped')).toEqual([
      ['welcome_story_swiped', { slide_index: 2 }],
    ]);
    await act(async () => {
      pan.onPanResponderRelease?.({} as never, { dx: -80, vx: 0 } as never);
    });
    expect(events('welcome_story_swiped')).toHaveLength(1);

    await fireEvent.press(screen.getByLabelText('Français'));
    expect(events('welcome_language_changed')).toEqual([
      ['welcome_language_changed', { from: 'en', to: 'fr' }],
    ]);
    await act(async () => { jest.advanceTimersByTime(700); });
    await fireEvent.press(screen.getByLabelText('Français'));
    expect(events('welcome_language_changed')).toHaveLength(1);
  });
});
