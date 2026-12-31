import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  platform: { OS: 'ios' },
  native: null as null | { manifest?: unknown },
  constants: {} as { platform?: { ios?: { buildNumber?: string }; android?: { versionCode?: number } } },
}));

vi.mock('react-native', () => ({ Platform: mock.platform }));
vi.mock('expo-modules-core', () => ({ requireOptionalNativeModule: () => mock.native }));
vi.mock('expo-constants', () => ({ default: mock.constants }));

import {
  installedNativeSplashIsBlue,
  resolveNativeSplashIsBlue,
} from './launchSplashBackground';

const light = { splash: { backgroundColor: '#FAF9F7' } };
const blue = { splash: { backgroundColor: '#0A4FB5' } };

describe('installed native splash background', () => {
  beforeEach(() => {
    mock.platform.OS = 'ios';
    mock.native = null;
    delete mock.constants.platform;
  });

  it.each([
    ['ios', '37', false],
    ['ios', '38', true],
    ['ios', '1', false],
    ['android', 35, false],
    ['android', 36, true],
    ['android', 37, true],
    ['ios', undefined, false],
    ['ios', 'invalid', false],
    ['web', '99', false],
  ])('uses the %s build number %s when needed', (os, buildNumber, expected) => {
    expect(resolveNativeSplashIsBlue({ os: os as string, buildNumber })).toBe(expected);
  });

  it('reads the splash embedded in the installed iOS binary', () => {
    mock.native = { manifest: light };
    expect(installedNativeSplashIsBlue()).toBe(false);
    mock.native = { manifest: blue };
    expect(installedNativeSplashIsBlue()).toBe(true);
  });

  it('reads the serialized splash embedded in the installed Android binary', () => {
    mock.platform.OS = 'android';
    mock.native = { manifest: JSON.stringify(light) };
    expect(installedNativeSplashIsBlue()).toBe(false);
    mock.native = { manifest: JSON.stringify(blue) };
    expect(installedNativeSplashIsBlue()).toBe(true);
  });

  it('falls back to the native build number and then to the legacy background', () => {
    mock.native = { manifest: 'invalid json' };
    mock.constants.platform = { ios: { buildNumber: '38' } };
    expect(installedNativeSplashIsBlue()).toBe(true);
    mock.constants.platform = { ios: { buildNumber: '37' } };
    expect(installedNativeSplashIsBlue()).toBe(false);
    mock.native = null;
    delete mock.constants.platform;
    expect(installedNativeSplashIsBlue()).toBe(false);
    expect(
      resolveNativeSplashIsBlue({ os: 'android', embeddedConfig: { android: blue }, buildNumber: 35 })
    ).toBe(true);
  });
});
