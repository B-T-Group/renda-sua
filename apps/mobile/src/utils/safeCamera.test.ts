import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as core from 'expo-modules-core';

vi.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: vi.fn(() => null),
}));

const probe = core.requireOptionalNativeModule as unknown as ReturnType<typeof vi.fn>;

const cameraModule = {
  CameraView: () => null,
  getCameraPermissionsAsync: vi.fn(),
  requestCameraPermissionsAsync: vi.fn(),
};

describe('safeCamera', () => {
  beforeEach(async () => {
    vi.resetModules();
    const { Platform } = await import('react-native');
    (Platform as { OS: string }).OS = 'ios';
    probe.mockReset();
    probe.mockReturnValue(null);
  });

  it('reports unavailable and never requires expo-camera when ExpoCamera is missing', async () => {
    const sdk = await import('./safeCamera');
    const loader = vi.fn(() => cameraModule);
    sdk.__resetSafeCameraForTests(loader);
    expect(sdk.hasNativeCameraModule()).toBe(false);
    expect(sdk.isCameraAvailable()).toBe(false);
    expect(sdk.getExpoCamera()).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });

  it('loads expo-camera when the native module is present', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    const loader = vi.fn(() => cameraModule);
    sdk.__resetSafeCameraForTests(loader);
    expect(sdk.isCameraAvailable()).toBe(true);
    expect(sdk.getExpoCamera()).toBe(cameraModule);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('degrades to unavailable when requiring expo-camera throws', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    sdk.__resetSafeCameraForTests(() => {
      throw new Error('native missing');
    });
    expect(sdk.isCameraAvailable()).toBe(false);
  });

  it('is unavailable on web', async () => {
    probe.mockReturnValue({});
    const { Platform } = await import('react-native');
    (Platform as { OS: string }).OS = 'web';
    const sdk = await import('./safeCamera');
    sdk.__resetSafeCameraForTests(() => cameraModule);
    expect(sdk.isCameraAvailable()).toBe(false);
  });

  it('supports a forced availability for captures and tests', async () => {
    const sdk = await import('./safeCamera');
    sdk.__resetSafeCameraForTests(() => cameraModule);
    expect(sdk.isCameraAvailable()).toBe(false);
    sdk.__setCameraAvailableForTests(true);
    expect(sdk.isCameraAvailable()).toBe(true);
  });
});
