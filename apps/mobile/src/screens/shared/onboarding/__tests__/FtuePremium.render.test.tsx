import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { PersonalizeScreen } from '../PersonalizeScreen';
import { RoleIntroScreen } from '../../roleIntro/RoleIntroScreen';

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
jest.mock('../../../../theme/motionHooks', () => ({
  useReducedMotion: () => true,
  usePressScale: () => ({ animatedStyle: {}, onPressIn: jest.fn(), onPressOut: jest.fn() }),
}));
jest.mock('../../../../services/haptics', () => ({
  haptics: { selection: jest.fn(), success: jest.fn(), warning: jest.fn(), impactLight: jest.fn() },
  setHapticsReduceMotion: jest.fn(),
}));
jest.mock('../../../../utils/deviceDefaultCountry', () => ({ getDeviceDefaultCountryCode: () => 'CM' }));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('PersonalizeScreen', () => {
  it('store name: Continue waits for an answer, then hands back the cleaned value', async () => {
    const onSubmit = jest.fn();
    await wrap(<PersonalizeScreen intent="sell" track="business" onSubmit={onSubmit} onBack={jest.fn()} />);
    expect(screen.getByText('What’s your store called?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ftue-personalize-continue'));
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('ftue-personalize-input'), '  Chez  Mama Ngono ');
    expect(screen.getByText('Chez Mama Ngono')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ftue-personalize-continue'));
    expect(onSubmit).toHaveBeenCalledWith('Chez Mama Ngono');
  });

  it('city: suggests the market’s cities and can be skipped', async () => {
    const onSubmit = jest.fn();
    await wrap(<PersonalizeScreen intent="buy" track="client" onSubmit={onSubmit} onBack={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('ftue-city-Yaoundé'));
    expect(screen.getByText('Items near Yaoundé')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('ftue-personalize-skip'));
    expect(onSubmit).toHaveBeenCalledWith('');
  });
});

describe('RoleIntroScreen personalised last slide', () => {
  it('adds a 4th slide with the agent’s first name before signup', async () => {
    const onDone = jest.fn();
    await wrap(<RoleIntroScreen persona="agent" personal={{ value: 'Marie' }} initialIndex={3} onDone={onDone} />);
    expect(screen.getByText('Ready when you are.')).toBeTruthy();
    expect(screen.getByText('Marie, your first delivery is waiting')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('role-intro-next'));
    expect(onDone).toHaveBeenCalledWith('completed');
  });

  it('keeps three slides after signup (no personal value)', async () => {
    const onDone = jest.fn();
    await wrap(<RoleIntroScreen persona="business" initialIndex={9} onDone={onDone} />);
    expect(screen.getByText('Get paid in the app')).toBeTruthy();
    expect(screen.queryByText('Ready when you are.')).toBeNull();
    expect(screen.getByText('Start now')).toBeTruthy();
  });
});
