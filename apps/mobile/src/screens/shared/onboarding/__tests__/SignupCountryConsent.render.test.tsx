jest.mock('../../../../stores/RootStore', () => ({
  useStore: () => ({
    auth: {
      applySocialSessionTokens: jest.fn(),
      startBusinessOnboarding: jest.fn(),
      setWelcomeBackNotice: jest.fn(),
    },
  }),
}));
jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied' },
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  getCurrentPositionAsync: jest.fn(),
}));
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
jest.mock('../../../../components/common/LanguageFlagToggle', () => ({
  LanguageFlagToggle: () => null,
}));
jest.mock('expo-crypto', () => ({
  digestStringAsync: jest.fn(),
  CryptoDigestAlgorithm: {},
}));
import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { PreSignupFlowScreen } from '../PreSignupFlowScreen';

jest.mock('../../../../theme/motionHooks', () => ({
  useReducedMotion: () => true,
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

import { cleanup } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import i18n from '../../../../i18n';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../../utils/deviceDefaultCountry', () => ({
  tryResolveDeviceCountryCode: () => mockRegion,
  pickDefaultPhoneCountry: () => 'CM',
}));
let mockRegion: string | null = null;

describe('signup country and consent', () => {
  beforeEach(async () => {
    mockRegion = null;
    jest.clearAllMocks();
    await i18n.changeLanguage('en');
  });
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });
  const shopper = () => (
    <PreSignupFlowScreen role="client" onBackToChooser={jest.fn()} onEmailPhone={jest.fn()} onLogin={jest.fn()} />
  );

  it('leaves an unsupported device country empty and lets the user search', async () => {
    mockRegion = 'JP';
    await wrap(shopper());
    expect(screen.getByText('Select your country')).toBeTruthy();
    expect(screen.getByText(/Already have an account/)).toBeTruthy();
    expect(screen.getByText('Log in')).toBeTruthy();
    expect(screen.queryByTestId('presignup-terms-checkbox')).toBeNull();

    await fireEvent.press(screen.getByTestId('signup-country-select'));
    await fireEvent.changeText(screen.getByTestId('signup-country-search'), 'cote');
    expect(screen.queryByTestId('signup-country-CM')).toBeNull();
    await fireEvent.press(screen.getByTestId('signup-country-CI'));
    expect(screen.queryByTestId('signup-country-sheet')).toBeNull();
    expect(screen.getByText('Côte d’Ivoire')).toBeTruthy();
  });

  it.each(['client', 'business', 'agent'] as const)('preselects the device country for %s', async (role) => {
    mockRegion = 'CA';
    await wrap(<PreSignupFlowScreen role={role} initialStage={role === 'business' ? 'businessName' : undefined} onBackToChooser={jest.fn()} onEmailPhone={jest.fn()} onLogin={jest.fn()} />);
    expect(screen.getByText('Canada')).toBeTruthy();
  });

  it('opens legal pages and continues without a checkbox', async () => {
    mockRegion = 'CM';
    const onEmailPhone = jest.fn();
    await wrap(<PreSignupFlowScreen role="client" onBackToChooser={jest.fn()} onEmailPhone={onEmailPhone} onLogin={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('signup-consent-terms'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://rendasua.com/terms');
    await fireEvent.press(screen.getByTestId('signup-consent-privacy'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://rendasua.com/privacy');
    await fireEvent.press(screen.getByTestId('presignup-email-phone'));
    expect(await screen.findByTestId('presignup-manual-identifier-step')).toBeTruthy();
    const { saveServerSignupDraftMobile } = jest.requireMock('../../../../services/signupDraftService');
    expect(saveServerSignupDraftMobile).toHaveBeenCalledWith(expect.objectContaining({ acceptedTerms: true, country: 'CM' }));
  });

  it('shows the French footer and placeholder', async () => {
    await i18n.changeLanguage('fr');
    await wrap(shopper());
    expect(screen.getByText(/Vous avez déjà un compte/)).toBeTruthy();
    expect(screen.getByText('Se connecter')).toBeTruthy();
    expect(screen.getByText('Sélectionnez votre pays')).toBeTruthy();
    expect(screen.getByText('Conditions d’utilisation')).toBeTruthy();
  });
});
