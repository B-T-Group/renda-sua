import { installedNativeSplashIsBlue } from '../../utils/launchSplashBackground';
jest.mock('../../utils/launchSplashBackground', () => ({
  ...jest.requireActual('../../utils/launchSplashBackground'),
  installedNativeSplashIsBlue: jest.fn(() => false),
}));

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import appConfig from '../../../app.json';
import { act, cleanup, render, screen } from '@testing-library/react-native';
import {
  LaunchSplashOverlay,
  resetLaunchSplashForTests,
} from './LaunchSplashOverlay';
import {
  FIRST_LAUNCH_WELCOME_KEY,
  resetFirstLaunchWelcomeForTests,
} from '../../utils/firstLaunchWelcome';

describe('launch splash overlay', () => {
  let reduced = false;
  beforeEach(async () => {
    reduced = false;
    resetLaunchSplashForTests();
    resetFirstLaunchWelcomeForTests();
    await AsyncStorage.clear();
    (installedNativeSplashIsBlue as jest.Mock).mockReturnValue(false);
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockImplementation(() => Promise.resolve(reduced));
  });
  afterEach(async () => {
    await cleanup();
    resetFirstLaunchWelcomeForTests();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const advance = async (ms: number) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
  };

  it('waits for startup and then disappears', async () => {
    const view = await render(<LaunchSplashOverlay ready={false} />);
    expect(screen.getByTestId('launch-splash-logo')).toBeTruthy();
    await advance(2500);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();

    await view.rerender(<LaunchSplashOverlay ready />);
    await advance(500);
    expect(screen.queryByTestId('launch-splash')).toBeNull();

    await cleanup();
    await render(<LaunchSplashOverlay ready />);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });

  it('shows the first-launch splash for two seconds even after the welcome screen marks it seen', async () => {
    await render(<LaunchSplashOverlay ready />);
    await act(async () => {
      await AsyncStorage.setItem(FIRST_LAUNCH_WELCOME_KEY, '1');
    });
    await advance(1200);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    await advance(400);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    await advance(550);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });

  it('uses the shorter splash on later cold starts', async () => {
    await AsyncStorage.setItem(FIRST_LAUNCH_WELCOME_KEY, '1');
    await render(<LaunchSplashOverlay ready />);
    await advance(900);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    await advance(450);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });

  it('treats existing signed-in users as returning without changing the welcome flag', async () => {
    await render(<LaunchSplashOverlay ready signedIn />);
    await advance(100);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    expect(screen.queryByTestId('launch-splash-tagline')).toBeNull();
    await advance(800);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    await advance(450);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
    expect(await AsyncStorage.getItem(FIRST_LAUNCH_WELCOME_KEY)).toBeNull();
  });

  it('only fades with reduced motion', async () => {
    reduced = true;
    await render(<LaunchSplashOverlay ready />);
    await advance(320);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });
  it('uses the welcome header blue and a white tagline', async () => {
    await render(<LaunchSplashOverlay ready />);
    await advance(350);
    const background = StyleSheet.flatten(screen.getByTestId('launch-splash-brand-background').props.style);
    expect(background.backgroundColor).toBe('#0A4FB5');
    const tagline = StyleSheet.flatten(screen.getByTestId('launch-splash-tagline').props.style);
    expect(tagline.color).toBe('#FFFFFF');
    expect(appConfig.expo.splash.backgroundColor).toBe('#0A4FB5');
    expect(appConfig.expo.splash.image).toBe('./assets/rendasua-splash-tile.png');
  });
  it('starts light on older native builds and directly blue on newer ones', async () => {
    await render(<LaunchSplashOverlay ready={false} />);
    expect(StyleSheet.flatten(screen.getByTestId('launch-splash').props.style).backgroundColor).toBe('#FAF9F7');
    await cleanup();
    resetLaunchSplashForTests();
    (installedNativeSplashIsBlue as jest.Mock).mockReturnValue(true);
    await render(<LaunchSplashOverlay ready={false} />);
    expect(StyleSheet.flatten(screen.getByTestId('launch-splash').props.style).backgroundColor).toBe('#0A4FB5');
    expect(
      StyleSheet.flatten(screen.getByTestId('launch-splash-brand-background').props.style).opacity
    ).toBe(1);
  });
  it('removes the splash after eight seconds even if startup and accessibility checks hang', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockImplementation(
      () => new Promise(() => undefined)
    );
    await render(<LaunchSplashOverlay ready={false} />);
    await advance(7999);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    await advance(1);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });

});
