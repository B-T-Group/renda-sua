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
import { StyleSheet, Text } from 'react-native';
import { fireEvent, screen, type ReactTestInstance } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { PreSignupFlowScreen } from '../PreSignupFlowScreen';
import { BrandIntroScreen } from '../BrandIntroScreen';
import SignupErrorBoundary from '../../../../components/common/SignupErrorBoundary';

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

function assertColors() {
  const invalid: unknown[] = [];
  type JsonNode = {
    props?: { style?: Parameters<typeof StyleSheet.flatten>[0] };
    children?: JsonNode[] | null;
  } | null;
  const visit = (node: JsonNode | JsonNode[] | string) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const style: Record<string, unknown> = StyleSheet.flatten(node.props?.style) || {};
    for (const [key, value] of Object.entries(style)) {
      if (
        /color$/i.test(key) &&
        value != null &&
        typeof value !== 'string' &&
        typeof value !== 'number'
      ) {
        invalid.push({ key, value });
      }
    }
    (node.children || []).forEach(visit);
  };
  visit(screen.toJSON());
  expect(invalid).toEqual([]);
}

describe('Business pre-signup', () => {
  it('renders every business step with valid native colors', async () => {
    await wrap(
      <PreSignupFlowScreen
        role="business"
        onBackToChooser={jest.fn()}
        onEmailPhone={jest.fn()}
        onLogin={jest.fn()}
      />
    );
    expect(screen.getByText('What do you offer?')).toBeTruthy();
    assertColors();

    await fireEvent.press(screen.getByTestId('presignup-activity-store'));
    await fireEvent.press(screen.getByTestId('presignup-activities-continue'));
    expect(screen.getByText('What is your business name?')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('signup-country-select'));
    await fireEvent.press(screen.getByTestId('signup-country-CM'));

    await fireEvent.changeText(
      screen.getByTestId('presignup-business-name-input'),
      'Chez Mama'
    );
    await fireEvent.press(screen.getByTestId('presignup-name-continue'));
    expect(screen.getByText('Where is your store?')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByPlaceholderText('Street address'),
      'Rue 123'
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText('Region / Province'),
      'Centre'
    );
    await fireEvent.changeText(screen.getByPlaceholderText('City'), 'Yaoundé');
    await fireEvent.press(screen.getByTestId('presignup-address-continue'));
    expect(await screen.findByText('Social signup')).toBeTruthy();
    assertColors();
    expect(screen.queryByTestId('signup-error-boundary')).toBeNull();
  });

  it.each(['agent', 'client'] as const)('renders the %s path', async (role) => {
    await wrap(
      <PreSignupFlowScreen
        role={role}
        onBackToChooser={jest.fn()}
        onEmailPhone={jest.fn()}
        onLogin={jest.fn()}
      />
    );
    expect(screen.queryByTestId('signup-error-boundary')).toBeNull();
    expect(
      screen.getByTestId(
        role === 'agent'
          ? 'presignup-agent-focus-step'
          : 'presignup-email-phone'
      )
    ).toBeTruthy();
  });

  it('keeps the welcome title inside the overlapping scroll viewport', async () => {
    await wrap(
      <BrandIntroScreen
        onSkip={jest.fn()}
        onLogin={jest.fn()}
        onSelectAudience={jest.fn()}
      />
    );
    let node: ReactTestInstance | null = screen.getByRole('header');
    const ancestors: ReactTestInstance[] = [];
    while (node) {
      ancestors.push(node);
      node = node.parent;
    }
    const viewport = ancestors.find(
      (n) => StyleSheet.flatten(n.props?.style || {})?.marginTop === -28
    );
    if (!viewport) throw new Error('Welcome scroll viewport not found');
    expect(typeof viewport.props.contentContainerStyle).toBe('object');
    expect(
      (StyleSheet.flatten(viewport.props.contentContainerStyle) as Record<string, unknown>).marginTop
    ).toBeUndefined();
    expect(StyleSheet.flatten(viewport.props.style).overflow).toBe('hidden');
  });

  it('shows retry and back actions when a signup step fails', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    let fail = true;
    function Step() {
      if (fail) throw new Error('signup render failed');
      return <Text>Recovered signup</Text>;
    }
    const onBack = jest.fn();
    try {
      await wrap(
        <SignupErrorBoundary onBack={onBack}>
          <Step />
        </SignupErrorBoundary>
      );
      expect(screen.getByTestId('signup-error-boundary')).toBeTruthy();
      await fireEvent.press(screen.getByText('Back'));
      expect(onBack).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('signup-error-boundary')).toBeTruthy();
      fail = false;
      await fireEvent.press(screen.getByText('Retry'));
      expect(screen.getByText('Recovered signup')).toBeTruthy();
    } finally {
      log.mockRestore();
    }
  });
  it('offers top-right login and bottom browsing on first launch', async () => {
    const onSkip = jest.fn();
    const onLogin = jest.fn();
    await wrap(<BrandIntroScreen onSkip={onSkip} onLogin={onLogin} onSelectAudience={jest.fn()} />);
    expect(screen.getByText('Log in')).toBeTruthy();
    expect(screen.queryByText('Skip')).toBeNull();
    expect(screen.queryByText('Already have an account?')).toBeNull();
    await fireEvent.press(screen.getByTestId('intent-login'));
    expect(onLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Browse first')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('brand-intro-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('offers only back when welcome was opened from inside the app', async () => {
    const onBack = jest.fn();
    await wrap(
      <BrandIntroScreen onSkip={jest.fn()} onLogin={jest.fn()} onSelectAudience={jest.fn()} onBack={onBack} />
    );
    expect(screen.queryByTestId('intent-login')).toBeNull();
    expect(screen.queryByTestId('brand-intro-skip')).toBeNull();
    await fireEvent.press(screen.getByTestId('brand-intro-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
