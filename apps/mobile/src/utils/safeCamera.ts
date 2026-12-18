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

type CameraLoader = () => ExpoCameraModule;

/** Kept behind a function so tests can swap it. */
let loadPackage: CameraLoader = () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('expo-camera');

let cached: ExpoCameraModule | null | undefined;
let forcedAvailability: boolean | null = null;

function loadCamera(): ExpoCameraModule | null {
  if (cached !== undefined) return cached;
  if (!hasNativeCameraModule()) {
    cached = null;
    return cached;
  }
  try {
    const mod = loadPackage();
    cached =
      mod && mod.CameraView && typeof mod.getCameraPermissionsAsync === 'function'
        ? mod
        : null;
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
