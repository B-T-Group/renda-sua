/**
 * Safe, lazy wrapper around `react-native-fbsdk-next` (Meta SDK).
 *
 * The Meta SDK is added after the current store binary was built, so an OTA
 * bundle can land on a binary without the native `FBSettings` module. Importing
 * the package is not the danger (it only reads `NativeModules`), but calling
 * into a missing native module throws. Like `safeNetInfo.ts`, we probe for the
 * native module with non-throwing `TurboModuleRegistry.get` / `NativeModules`
 * lookups first and only `require` the package when it is present. Every call is
 * wrapped in try/catch, so Expo Go, web, Vitest and older store binaries just
 * skip Meta SDK setup.
 *
 * Never import `react-native-fbsdk-next` directly elsewhere in the app; use this
 * module (see `guardedAllowlist` in native-deps-baseline.json).
 *
 * No App Tracking Transparency prompt is shown and advertiser ID collection
 * stays off: Meta Aggregated Event Measurement (AEM) works without ATT.
 */

import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

interface FacebookSettingsModule {
  initializeSDK: () => void;
  setAutoLogAppEventsEnabled?: (enabled: boolean) => void;
  setAdvertiserIDCollectionEnabled?: (enabled: boolean) => void;
}

/** Non-throwing probe for the FBSettings native module in this binary. */
export function hasNativeFacebookSdkModule(): boolean {
  if (Platform?.OS === 'web') return false;
  try {
    const turbo =
      typeof TurboModuleRegistry?.get === 'function'
        ? TurboModuleRegistry.get('FBSettings')
        : null;
    if (turbo) return true;
    return !!NativeModules?.FBSettings;
  } catch {
    return false;
  }
}

type FacebookSdkPackage = { Settings?: FacebookSettingsModule; default?: { Settings?: FacebookSettingsModule } };

/**
 * Metro resolves `require` of the package in app bundles. Kept behind a function so
 * tests can swap it (Vitest cannot `require` the package's react-native Flow sources).
 */
let loadPackage: () => FacebookSdkPackage = () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-fbsdk-next');

let cached: FacebookSettingsModule | null | undefined;

function loadSettings(): FacebookSettingsModule | null {
  if (cached !== undefined) return cached;
  if (!hasNativeFacebookSdkModule()) {
    cached = null;
    return cached;
  }
  try {
    const mod = loadPackage();
    const settings = mod?.Settings ?? mod?.default?.Settings;
    cached =
      settings && typeof settings.initializeSDK === 'function'
        ? (settings as FacebookSettingsModule)
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

/** True when the Meta SDK native module is available in this binary. */
export function isFacebookSdkAvailable(): boolean {
  return loadSettings() !== null;
}

/**
 * Initialize the Meta SDK once at startup. Returns true when initialization ran.
 * Never throws. Idempotent: repeated calls do not re-initialize.
 */
let initialized = false;
export function initializeFacebookSdk(): boolean {
  if (initialized) return true;
  const settings = loadSettings();
  if (!settings) return false;
  try {
    settings.initializeSDK();
    settings.setAutoLogAppEventsEnabled?.(true);
    settings.setAdvertiserIDCollectionEnabled?.(false);
    initialized = true;
    return true;
  } catch {
    return false;
  }
}

/** Test helper: forget cached module resolution and init state. */
export function __resetSafeFacebookSdkForTests(loader?: () => FacebookSdkPackage): void {
  cached = undefined;
  initialized = false;
  if (loader) loadPackage = loader;
}
