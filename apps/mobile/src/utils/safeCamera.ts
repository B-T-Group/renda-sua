/**
 * Safe, lazy wrapper around `expo-camera` (store QR scanner).
 *
 * expo-camera is added after the 1.1.1 store binary was built, so an OTA bundle
 * can land on a binary without the native `ExpoCamera` module. Importing
 * expo-camera calls `requireNativeModule('ExpoCamera')` at module top level,
 * which throws in such a binary. Like `safeNetInfo.ts` and
 * `safeFacebookSdk.ts`, we first probe for the native module with the
 * non-throwing `requireOptionalNativeModule` lookup and only `require`
 * expo-camera when it is present. Older binaries, web and Vitest simply report
 * the camera as unavailable, and the scanner entry point stays hidden.
 *
 * Never import `expo-camera` directly elsewhere in the app; use this module
 * (see `guardedAllowlist` in native-deps-baseline.json).
 */

import type { ComponentType } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface CameraPermissionState {
  granted: boolean;
  canAskAgain: boolean;
  status: 'granted' | 'denied' | 'undetermined' | string;
}

export interface ScannedBarcode {
  type: string;
  data: string;
}

export interface SafeCameraViewProps {
  style?: unknown;
  facing?: 'back' | 'front';
  barcodeScannerSettings?: { barcodeTypes: string[] };
  onBarcodeScanned?: (result: ScannedBarcode) => void;
}

export interface ExpoCameraModule {
  CameraView: ComponentType<SafeCameraViewProps>;
  getCameraPermissionsAsync: () => Promise<CameraPermissionState>;
  requestCameraPermissionsAsync: () => Promise<CameraPermissionState>;
}

/** Non-throwing probe for the ExpoCamera native module in this binary. */
export function hasNativeCameraModule(): boolean {
  if (Platform?.OS === 'web') return false;
  try {
    return !!requireOptionalNativeModule('ExpoCamera');
  } catch {
    return false;
  }
}

type PermissionGetter = () => Promise<CameraPermissionState>;

/**
 * Shape of the `expo-camera` package as loaded via `require`. In
 * expo-camera 55 the permission helpers are NOT top-level exports: they live
 * on the `Camera` object (`Camera.getCameraPermissionsAsync`). Older shapes
 * exported them at the top level, so we accept both.
 */
interface ExpoCameraPackage {
  CameraView?: ComponentType<SafeCameraViewProps>;
  Camera?: {
    getCameraPermissionsAsync?: PermissionGetter;
    requestCameraPermissionsAsync?: PermissionGetter;
  };
  getCameraPermissionsAsync?: PermissionGetter;
  requestCameraPermissionsAsync?: PermissionGetter;
}

type CameraLoader = () => ExpoCameraPackage | null | undefined;

/** Kept behind a function so tests can swap it. */
let loadPackage: CameraLoader = () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('expo-camera');

function pickPermissionFn(
  fromCamera: PermissionGetter | undefined,
  topLevel: PermissionGetter | undefined
): PermissionGetter | null {
  if (typeof fromCamera === 'function') return fromCamera;
  if (typeof topLevel === 'function') return topLevel;
  return null;
}

/**
 * Normalizes the loaded package into `ExpoCameraModule`, or null when the
 * required exports are missing.
 */
export function normalizeCameraModule(
  mod: ExpoCameraPackage | null | undefined
): ExpoCameraModule | null {
  if (!mod || !mod.CameraView) return null;
  const getCameraPermissionsAsync = pickPermissionFn(
    mod.Camera?.getCameraPermissionsAsync,
    mod.getCameraPermissionsAsync
  );
  const requestCameraPermissionsAsync = pickPermissionFn(
    mod.Camera?.requestCameraPermissionsAsync,
    mod.requestCameraPermissionsAsync
  );
  if (!getCameraPermissionsAsync || !requestCameraPermissionsAsync) return null;
  return {
    CameraView: mod.CameraView,
    getCameraPermissionsAsync,
    requestCameraPermissionsAsync,
  };
}

let cached: ExpoCameraModule | null | undefined;
let forcedAvailability: boolean | null = null;

function loadCamera(): ExpoCameraModule | null {
  if (cached !== undefined) return cached;
  if (!hasNativeCameraModule()) {
    cached = null;
    return cached;
  }
  try {
    cached = normalizeCameraModule(loadPackage());
  } catch {
    cached = null;
  }
  return cached;
}

/** True when the camera native module is available in this binary. */
export function isCameraAvailable(): boolean {
  if (forcedAvailability !== null) return forcedAvailability;
  return loadCamera() !== null;
}

/** The guarded expo-camera module, or null when unavailable. */
export function getExpoCamera(): ExpoCameraModule | null {
  return loadCamera();
}

/**
 * Capture / test helper: force `isCameraAvailable()` to a fixed value.
 * Never called by shipped screens.
 */
export function __setCameraAvailableForTests(value: boolean | null): void {
  forcedAvailability = value;
}

/** Test helper: forget cached module resolution. */
export function __resetSafeCameraForTests(loader?: CameraLoader): void {
  cached = undefined;
  forcedAvailability = null;
  if (loader) loadPackage = loader;
}
