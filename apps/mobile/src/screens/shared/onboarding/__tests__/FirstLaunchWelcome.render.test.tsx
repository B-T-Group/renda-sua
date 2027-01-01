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
jest.mock('../../../../components/common/LanguageFlagToggle', () => {
  const ReactMock = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    LanguageFlagToggle: ({ emphasized }: { emphasized?: boolean }) =>
      ReactMock.createElement(
        Text,
        {
          testID: emphasized
            ? 'language-toggle-emphasized'
            : 'language-toggle-normal',
        },
        'Language'
      ),
  };
});
jest.mock('expo-crypto', () => ({
  digestStringAsync: jest.fn(),
  CryptoDigestAlgorithm: {},
}));
import React from 'react';

import { screen } from '@testing-library/react-native';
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

import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '../../../../i18n';

import { resetFirstLaunchWelcomeForTests } from '../../../../utils/firstLaunchWelcome';

describe('first launch welcome heading', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetFirstLaunchWelcomeForTests();
    await i18n.changeLanguage('en');
  });
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  const ui = () => (
    <BrandIntroScreen
      onSkip={jest.fn()}
      onLogin={jest.fn()}
      onSelectAudience={jest.fn()}
    />
  );

  // The imported screen shares one module registry, so cover both launches in order.
  it('welcomes the first launch, emphasizes the language switch, and then uses the regular heading', async () => {
    await wrap(ui());
    expect(await screen.findByText('Welcome to Rendasua')).toBeTruthy();
    expect(screen.getByTestId('language-toggle-emphasized')).toBeTruthy();
    expect(await screen.findByText('What would you like to do today?')).toBeTruthy();
    expect(await screen.findByText('Sell my products')).toBeTruthy();
    expect(await screen.findByText('Put your shop online')).toBeTruthy();
    expect(await screen.findByText('Deliver and earn')).toBeTruthy();
    expect(await screen.findByText('Take delivery jobs near you')).toBeTruthy();
    expect(await screen.findByText('Shop or rent')).toBeTruthy();
    expect(await screen.findByText('Find what you need nearby')).toBeTruthy();
    await act(async () => {
      await i18n.changeLanguage('fr');
    });
    expect(await screen.findByText('Bienvenue sur Rendasua')).toBeTruthy();
    expect(await screen.findByText('Que voulez-vous faire aujourd’hui\u00a0?')).toBeTruthy();
    expect(await screen.findByText('Vendre mes produits')).toBeTruthy();
    expect(await screen.findByText('Mettez votre boutique en ligne')).toBeTruthy();
    expect(await screen.findByText('Livrer et gagner')).toBeTruthy();
    expect(await screen.findByText('Prenez des livraisons près de chez vous')).toBeTruthy();
    expect(await screen.findByText('Acheter ou louer')).toBeTruthy();
    expect(await screen.findByText('Trouvez ce qu’il vous faut près de chez vous')).toBeTruthy();
    await cleanup();
    resetFirstLaunchWelcomeForTests();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await wrap(ui());
    expect(await screen.findByText('Your market, in one app.')).toBeTruthy();
    expect(screen.getByText('What would you like to do today?')).toBeTruthy();
    expect(screen.queryByText('Welcome to Rendasua')).toBeNull();
    expect(screen.getByTestId('language-toggle-normal')).toBeTruthy();
  });
});
