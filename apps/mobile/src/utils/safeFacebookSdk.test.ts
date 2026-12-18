import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The Vitest config aliases 'react-native' to src/test-stubs/react-native.ts, so drive that stub.
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

const settings = {
  initializeSDK: vi.fn(),
  setAutoLogAppEventsEnabled: vi.fn(),
  setAdvertiserIDCollectionEnabled: vi.fn(),
};

const loadPackage = vi.fn(() => ({ Settings: settings }));

async function load() {
  const sdk = await import('./safeFacebookSdk');
  sdk.__resetSafeFacebookSdkForTests(loadPackage);
  return sdk;
}

describe('safeFacebookSdk', () => {
  beforeEach(() => {
    (Platform as { OS: string }).OS = 'ios';
    TurboModuleRegistry.get = () => null;
    for (const k of Object.keys(NativeModules)) delete NativeModules[k];
    loadPackage.mockClear();
    loadPackage.mockImplementation(() => ({ Settings: settings }));
    settings.initializeSDK.mockReset();
    settings.setAutoLogAppEventsEnabled.mockReset();
    settings.setAdvertiserIDCollectionEnabled.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is a no-op when the native FBSettings module is missing (older binary / Expo Go)', async () => {
    const sdk = await load();
    expect(sdk.hasNativeFacebookSdkModule()).toBe(false);
    expect(sdk.initializeFacebookSdk()).toBe(false);
    expect(settings.initializeSDK).not.toHaveBeenCalled();
  });

  it('is a no-op on web', async () => {
    (Platform as { OS: string }).OS = 'web';
    NativeModules.FBSettings = {};
    const sdk = await load();
    expect(sdk.hasNativeFacebookSdkModule()).toBe(false);
    expect(sdk.initializeFacebookSdk()).toBe(false);
  });

  it('initializes the SDK, enables auto app events and keeps advertiser ID collection off', async () => {
    NativeModules.FBSettings = {};
    const sdk = await load();
    expect(sdk.initializeFacebookSdk()).toBe(true);
    expect(settings.initializeSDK).toHaveBeenCalledTimes(1);
    expect(settings.setAutoLogAppEventsEnabled).toHaveBeenCalledWith(true);
    expect(settings.setAdvertiserIDCollectionEnabled).toHaveBeenCalledWith(false);
    // Idempotent
    expect(sdk.initializeFacebookSdk()).toBe(true);
    expect(settings.initializeSDK).toHaveBeenCalledTimes(1);
  });

  it('does not load the package when the native module is missing', async () => {
    const sdk = await load();
    sdk.initializeFacebookSdk();
    expect(loadPackage).not.toHaveBeenCalled();
  });

  it('returns false when loading the package throws', async () => {
    NativeModules.FBSettings = {};
    const sdk = await load();
    loadPackage.mockImplementation(() => {
      throw new Error('module factory failed');
    });
    expect(sdk.initializeFacebookSdk()).toBe(false);
  });

  it('detects the module through TurboModuleRegistry', async () => {
    TurboModuleRegistry.get = (() => ({})) as typeof TurboModuleRegistry.get;
    const sdk = await load();
    expect(sdk.isFacebookSdkAvailable()).toBe(true);
  });

  it('never throws when the native probe or initializeSDK throws', async () => {
    TurboModuleRegistry.get = () => {
      throw new Error('turbo boom');
    };
    let sdk = await load();
    expect(sdk.initializeFacebookSdk()).toBe(false);


    NativeModules.FBSettings = {};
    settings.initializeSDK.mockImplementation(() => {
      throw new Error('native failure');
    });
    sdk = await load();
    expect(() => sdk.initializeFacebookSdk()).not.toThrow();
    expect(sdk.initializeFacebookSdk()).toBe(false);
  });
});
