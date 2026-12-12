/**
 * Slide to complete: the four visual states, plus the plain tap-and-confirm path that
 * screen-reader users get instead of the slide.
 */
import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { SlideToComplete, type SlideToCompleteState } from './SlideToComplete';
import { lightColors } from '../../theme/colors';

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View } = require('react-native');
  const sv = (value: unknown) => ({ value });
  const AnimatedView = React.forwardRef((props: object, ref: unknown) => React.createElement(View, { ...props, ref }));
  const createAnimatedComponent = (Component: unknown) => Component;
  const Animated = { View: AnimatedView, createAnimatedComponent };
  return {
    __esModule: true,
    default: Animated,
    createAnimatedComponent,
    Easing: { out: (fn: unknown) => fn, quad: (t: number) => t },
    Extrapolation: { CLAMP: 'clamp' },
    interpolate: () => 1,
    runOnJS: (fn: unknown) => fn,
    useSharedValue: sv,
    useAnimatedStyle: (fn: () => object) => fn(),
    withDelay: (_d: number, v: unknown) => v,
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});
jest.mock('react-native-gesture-handler', () => {
  // Chainable stand-in: the real gesture runs on the UI thread and is covered by the
  // slide math tests and the device capture.
  const chain: object = new Proxy(() => chain, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('../../theme/motionHooks', () => ({ useReducedMotion: () => false }));
jest.mock('../../services/haptics', () => ({
  haptics: { success: jest.fn(), impactLight: jest.fn(), selection: jest.fn(), warning: jest.fn() },
}));

async function show(state: SlideToCompleteState, onComplete = jest.fn()) {
  const screen = await render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>
          <SlideToComplete state={state} onComplete={onComplete} testID="bar" />
        </I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
  return { onComplete, screen };
}

function mockScreenReader(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(enabled);
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() } as never);
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  mockScreenReader(false);
});

afterEach(() => jest.restoreAllMocks());

it('greys the bar and says when it turns on while the order is not ready', async () => {
  const { screen } = await show('locked');
  expect(screen.getByText('Complete order')).toBeTruthy();
  expect(screen.getByText('Available when your order is ready')).toBeTruthy();
  expect(screen.queryByText('Slide to complete order')).toBeNull();
});

it('shows the slide prompt when the order is ready', async () => {
  const { screen } = await show('ready');
  expect(screen.getByText('Slide to complete order')).toBeTruthy();
});

it('shows Completing… while the request runs', async () => {
  const { screen } = await show('completing');
  expect(screen.getByText('Completing…')).toBeTruthy();
});

it('shows the green done bar once the order is complete', async () => {
  const { screen } = await show('done');
  expect(screen.getByText('Order completed')).toBeTruthy();
});

it('speaks French', async () => {
  await i18n.changeLanguage('fr');
  expect((await show('ready')).screen.getByText('Glissez pour terminer la commande')).toBeTruthy();
  expect((await show('done')).screen.getByText('Commande terminée')).toBeTruthy();
});

describe('with a screen reader on', () => {
  beforeEach(() => mockScreenReader(true));

  it('offers a normal Complete order button instead of the slide', async () => {
    const { screen } = await show('ready');
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: 'Complete order' })).toBeTruthy();
    expect(screen.queryByText('Slide to complete order')).toBeNull();
  });

  it('asks before completing, and does nothing on Not yet', async () => {
    const { screen, onComplete } = await show('ready');
    await act(async () => undefined);
    await fireEvent.press(screen.getByRole('button', { name: 'Complete order' }));
    expect(screen.getByText('Complete this order?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Not yet'));
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('completes once, only after the client confirms', async () => {
    const { screen, onComplete } = await show('ready');
    await act(async () => undefined);
    await fireEvent.press(screen.getByRole('button', { name: 'Complete order' }));
    expect(onComplete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Yes, complete order'));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

function flat(node: { props: { style?: unknown } }) {
  return (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
}

describe('variant C styling', () => {
  it('centres the greyed Complete order label vertically in the locked track', async () => {
    const { screen } = await show('locked');
    const label = screen.getByText('Complete order');
    // The label sits in a wrapper View that centres it; a bare Text ignores align/justify.
    const wrapper = flat(label.parent!);
    expect(wrapper.position).toBe('absolute');
    expect(wrapper.justifyContent).toBe('center');
    expect(wrapper.alignItems).toBe('center');
    expect(wrapper.top).toBe(0);
    expect(wrapper.bottom).toBe(0);
  });

  it('uses the soft gold track, gold-brown label and solid gold knob when ready', async () => {
    const { screen } = await show('ready');
    const label = screen.getByText('Slide to complete order');
    expect(flat(label).color).toBe(lightColors.accent.text);
    const thumb = flat(screen.getByTestId('bar-thumb'));
    expect(thumb.backgroundColor).toBe(lightColors.accent.main);
    let track = label.parent;
    while (track && flat(track).height !== 56) track = track.parent;
    expect(track).toBeTruthy();
    expect(flat(track!).backgroundColor).toBe(lightColors.accent.tint);
    expect(flat(track!).backgroundColor).not.toBe(lightColors.accent.main);
  });

  it('keeps the soft gold track on the screen-reader Complete order button', async () => {
    mockScreenReader(true);
    const { screen } = await show('ready');
    await act(async () => undefined);
    const button = screen.getByRole('button', { name: 'Complete order' });
    expect(flat(button).backgroundColor).toBe(lightColors.accent.tint);
  });
});
