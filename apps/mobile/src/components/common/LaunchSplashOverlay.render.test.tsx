import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, cleanup, render, screen } from '@testing-library/react-native';
import {
  LaunchSplashOverlay,
  resetLaunchSplashForTests,
} from './LaunchSplashOverlay';

describe('launch splash overlay', () => {
  let reduced = false;
  beforeEach(() => {
    reduced = false;
    resetLaunchSplashForTests();
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockImplementation(() => Promise.resolve(reduced));
  });
  afterEach(async () => {
    await cleanup();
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
    await advance(2000);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();

    await view.rerender(<LaunchSplashOverlay ready />);
    await advance(400);
    expect(screen.queryByTestId('launch-splash')).toBeNull();

    await cleanup();
    await render(<LaunchSplashOverlay ready />);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });

  it('finishes quickly for returning signed-in users', async () => {
    await render(<LaunchSplashOverlay ready signedIn />);
    await advance(100);
    expect(screen.getByTestId('launch-splash')).toBeTruthy();
    expect(screen.queryByTestId('launch-splash-tagline')).toBeNull();
    await advance(450);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });

  it('only fades with reduced motion', async () => {
    reduced = true;
    await render(<LaunchSplashOverlay ready />);
    await advance(320);
    expect(screen.queryByTestId('launch-splash')).toBeNull();
  });
});
