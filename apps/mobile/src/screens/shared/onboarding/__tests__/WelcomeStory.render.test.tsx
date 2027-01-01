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

describe('welcome story carousel', () => {
  beforeEach(() => {
    mockReduced = false;
    jest.useFakeTimers();
  });
  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  const ui = (onSelect = jest.fn()) => (
    <BrandIntroScreen onSkip={jest.fn()} onLogin={jest.fn()} onSelectAudience={onSelect} />
  );
  const selected = (i: number) =>
    screen.getByTestId('welcome-story-dot-' + i).props.accessibilityState.selected;

  it('rotates every four seconds, pauses while touched and loops', async () => {
    const onSelect = jest.fn();
    await wrap(ui(onSelect));
    await fireEvent.press(screen.getByTestId('brand-intro-row-business'));
    expect(onSelect).toHaveBeenCalledWith('business');
    expect(screen.queryByTestId('brand-intro-logo')).toBeNull();
    expect(screen.getByTestId('intent-login')).toBeTruthy();
    expect(selected(0)).toBe(true);
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(selected(1)).toBe(true);

    await act(async () => { screen.getByTestId('welcome-story-viewport').props.onTouchStart(); });
    await act(async () => { jest.advanceTimersByTime(12000); });
    expect(selected(1)).toBe(true);
    await act(async () => { screen.getByTestId('welcome-story-viewport').props.onTouchEnd(); });
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(selected(2)).toBe(true);
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(selected(0)).toBe(true);
  });

  it('does not auto-rotate with reduced motion and opens the explanation', async () => {
    mockReduced = true;
    await wrap(ui());
    await act(async () => { jest.advanceTimersByTime(12000); });
    expect(selected(0)).toBe(true);
    await fireEvent.press(screen.getByTestId('welcome-story-dot-2'));
    expect(selected(2)).toBe(true);
    await fireEvent.press(screen.getByText('How Rendasua works'));
    expect(screen.getByTestId('welcome-story-sheet')).toBeTruthy();
    await fireEvent.press(screen.getByText('Close'));
    expect(screen.queryByTestId('welcome-story-sheet')).toBeNull();
  });
});
