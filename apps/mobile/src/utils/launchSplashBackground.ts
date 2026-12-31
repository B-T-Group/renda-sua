import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import Constants from 'expo-constants';

export const LEGACY_NATIVE_SPLASH_BACKGROUND = '#FAF9F7';
// Same blue as the welcome screen header.
export const LAUNCH_SPLASH_BRAND_BLUE = '#0A4FB5';

// Last native builds with the light splash. EAS assigns separate build numbers
// to iOS and Android.
export const LAST_LEGACY_SPLASH_BUILD = { ios: 37, android: 35 } as const;

type Config = {
  splash?: { backgroundColor?: unknown };
  ios?: { splash?: { backgroundColor?: unknown } };
  android?: { splash?: { backgroundColor?: unknown } };
};

export function resolveNativeSplashIsBlue(input: {
  os: string;
  embeddedConfig?: unknown;
  buildNumber?: unknown;
}): boolean {
  const { os } = input;
  if (os !== 'ios' && os !== 'android') return false;

  let config = input.embeddedConfig;
  if (typeof config === 'string') {
    try {
      config = JSON.parse(config);
    } catch {
      config = null;
    }
  }
  if (config && typeof config === 'object') {
    const c = config as Config;
    const color = c[os]?.splash?.backgroundColor ?? c.splash?.backgroundColor;
    if (typeof color === 'string') {
      return color.toUpperCase() === LAUNCH_SPLASH_BRAND_BLUE;
    }
  }

  const value =
    typeof input.buildNumber === 'number'
      ? String(input.buildNumber)
      : typeof input.buildNumber === 'string'
        ? input.buildNumber.trim()
        : '';
  if (!/^[0-9]+$/.test(value)) return false;
  const build = Number(value);
  return Number.isSafeInteger(build) && build > LAST_LEGACY_SPLASH_BUILD[os];
}

/** Reads the installed binary, not the configuration delivered by an OTA update. */
export function installedNativeSplashIsBlue(): boolean {
  try {
    const os = Platform.OS;
    const embeddedConfig = requireOptionalNativeModule<{ manifest?: unknown }>('ExponentConstants')?.manifest;
    const buildNumber =
      os === 'ios' ? Constants.platform?.ios?.buildNumber : os === 'android' ? Constants.platform?.android?.versionCode : undefined;
    return resolveNativeSplashIsBlue({ os, embeddedConfig, buildNumber });
  } catch {
    return false;
  }
}
