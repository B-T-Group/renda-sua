import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as core from 'expo-modules-core';

vi.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: vi.fn(() => null),
}));

const probe = core.requireOptionalNativeModule as unknown as ReturnType<typeof vi.fn>;

/** Top-level shape (older expo-camera releases). */
const cameraModule = {
  CameraView: () => null,
  getCameraPermissionsAsync: vi.fn(),
  requestCameraPermissionsAsync: vi.fn(),
};

/** Real export shape of expo-camera@55.0.23: permissions live on `Camera`. */
function cameraModuleV55() {
  return {
    CameraView: () => null,
    Camera: {
      getCameraPermissionsAsync: vi.fn(),
      requestCameraPermissionsAsync: vi.fn(),
    },
  };
}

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
    expect(sdk.getExpoCamera()).toEqual({
      CameraView: cameraModule.CameraView,
      getCameraPermissionsAsync: cameraModule.getCameraPermissionsAsync,
      requestCameraPermissionsAsync: cameraModule.requestCameraPermissionsAsync,
    });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('loads the real expo-camera@55 export shape (permissions on Camera)', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    const mod = cameraModuleV55();
    sdk.__resetSafeCameraForTests(() => mod);
    expect(sdk.isCameraAvailable()).toBe(true);
    const loaded = sdk.getExpoCamera();
    expect(loaded?.CameraView).toBe(mod.CameraView);
    expect(loaded?.getCameraPermissionsAsync).toBe(mod.Camera.getCameraPermissionsAsync);
    expect(loaded?.requestCameraPermissionsAsync).toBe(
      mod.Camera.requestCameraPermissionsAsync
    );
  });

  it('prefers Camera.* permission helpers over top-level ones', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    const mod = { ...cameraModuleV55(), ...cameraModule };
    sdk.__resetSafeCameraForTests(() => mod);
    expect(sdk.getExpoCamera()?.getCameraPermissionsAsync).toBe(
      mod.Camera.getCameraPermissionsAsync
    );
  });

  it('is unavailable when the 55 shape lacks requestCameraPermissionsAsync', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    const mod = cameraModuleV55() as {
      CameraView: () => null;
      Camera: Record<string, unknown>;
    };
    delete mod.Camera.requestCameraPermissionsAsync;
    sdk.__resetSafeCameraForTests(() => mod as never);
    expect(sdk.isCameraAvailable()).toBe(false);
    expect(sdk.getExpoCamera()).toBeNull();
  });

  it('is unavailable when CameraView is missing', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    const { CameraView: _omit, ...rest } = cameraModuleV55();
    sdk.__resetSafeCameraForTests(() => rest);
    expect(sdk.isCameraAvailable()).toBe(false);
  });

  it('is unavailable when the package resolves to nothing', async () => {
    probe.mockReturnValue({});
    const sdk = await import('./safeCamera');
    sdk.__resetSafeCameraForTests(() => undefined);
    expect(sdk.isCameraAvailable()).toBe(false);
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
