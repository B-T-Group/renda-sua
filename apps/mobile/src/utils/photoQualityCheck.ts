/**
 * On-phone photo quality checks — matches backend photo-quality-scorer.ts rules:
 * - Blur: Laplacian variance < 100
 * - Dark: mean brightness < 40
 * - Low resolution: shorter side < 400 px (full penalty at <= 224 px)
 * - Washed-out: clipped central highlights with non-white border & near-white fade
 */

export const BLUR_VARIANCE_THRESHOLD = 100;
export const BRIGHTNESS_DARK = 40;
export const PHOTO_FULL_SIDE = 400;
export const PHOTO_MIN_SIDE = 224;
export const PHOTO_DEFECT_DEDUCTION = 40;
export const PHOTO_RESOLUTION_DEDUCTION = 20;

export const WASHED_OUT_CLIP_LEVEL = 250;
export const WASHED_OUT_CENTER_CLIPPED = 0.2;
export const WASHED_OUT_BORDER_WHITE = 0.5;
export const WASHED_OUT_CENTER_MEAN = 200;
export const WASHED_OUT_FADE = 0.18;

export type PhotoQualityIssue = 'blurry' | 'dark' | 'low_resolution' | 'washed_out';

export interface OnDevicePhotoMetrics {
  width: number;
  height: number;
  blurVariance: number;
  brightness: number;
  washedOut: boolean;
}

export interface OnDevicePhotoQualityResult {
  score: number;
  issues: PhotoQualityIssue[];
  shouldWarn: boolean;
  metrics: OnDevicePhotoMetrics;
}

/** 3x3 discrete Laplacian variance on 8-bit grayscale buffer. */
export function computeLaplacianVariance(
  gray: Uint8Array,
  width: number,
  height: number
): number {
  if (width < 3 || height < 3) return 0;
  let count = 0;
  let sum = 0;
  let sumSq = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const lap =
        gray[i - width] +
        gray[i + width] +
        gray[i - 1] +
        gray[i + 1] -
        4 * gray[i];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  if (count === 0) return 0;
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
}

/** Exact port of backend detectWashedOut(). */
export function detectWashedOut(
  gray: Uint8Array,
  width: number,
  height: number
): boolean {
  if (width < 8 || height < 8) return false;
  const bx = Math.max(1, Math.round(width * 0.12));
  const by = Math.max(1, Math.round(height * 0.12));
  const cx0 = Math.floor(width * 0.25);
  const cx1 = Math.ceil(width * 0.75);
  const cy0 = Math.floor(height * 0.25);
  const cy1 = Math.ceil(height * 0.75);

  let border = 0;
  let borderWhite = 0;
  let center = 0;
  let centerClipped = 0;
  let centerNear = 0;
  let centerSum = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = gray[y * width + x];
      if (x < bx || x >= width - bx || y < by || y >= height - by) {
        border++;
        if (v >= 245) borderWhite++;
      }
      if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) {
        center++;
        centerSum += v;
        if (v >= WASHED_OUT_CLIP_LEVEL) centerClipped++;
        else if (v >= 220) centerNear++;
      }
    }
  }

  if (!border || !center) return false;
  const unclipped = center - centerClipped;
  return (
    centerClipped / center >= WASHED_OUT_CENTER_CLIPPED &&
    centerSum / center >= WASHED_OUT_CENTER_MEAN &&
    borderWhite / border < WASHED_OUT_BORDER_WHITE &&
    (unclipped === 0 || centerNear / unclipped >= WASHED_OUT_FADE)
  );
}

export function scorePhotoMetrics(m: OnDevicePhotoMetrics): number {
  const side = Math.min(m.width, m.height);
  const low = Math.max(
    0,
    Math.min(1, (PHOTO_FULL_SIDE - side) / (PHOTO_FULL_SIDE - PHOTO_MIN_SIDE))
  );
  const score =
    100 -
    PHOTO_RESOLUTION_DEDUCTION * low -
    (m.blurVariance < BLUR_VARIANCE_THRESHOLD ? PHOTO_DEFECT_DEDUCTION : 0) -
    (m.brightness < BRIGHTNESS_DARK ? PHOTO_DEFECT_DEDUCTION : 0);
  return Math.max(0, Math.round(score));
}

export function evaluatePhotoMetrics(
  m: OnDevicePhotoMetrics
): OnDevicePhotoQualityResult {
  const issues: PhotoQualityIssue[] = [];
  if (m.blurVariance < BLUR_VARIANCE_THRESHOLD) issues.push('blurry');
  if (m.brightness < BRIGHTNESS_DARK) issues.push('dark');
  if (Math.min(m.width, m.height) < PHOTO_FULL_SIDE) issues.push('low_resolution');
  if (m.washedOut) issues.push('washed_out');
  const score = scorePhotoMetrics(m);
  return {
    score,
    issues,
    shouldWarn: issues.length > 0,
    metrics: m,
  };
}

export function evaluateGrayscaleBuffer(
  gray: Uint8Array,
  sampleWidth: number,
  sampleHeight: number,
  originalWidth: number,
  originalHeight: number
): OnDevicePhotoQualityResult {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  const brightness = gray.length ? sum / gray.length : 128;
  const blurVariance = computeLaplacianVariance(gray, sampleWidth, sampleHeight);
  const washedOut = detectWashedOut(gray, sampleWidth, sampleHeight);
  return evaluatePhotoMetrics({
    width: originalWidth,
    height: originalHeight,
    blurVariance,
    brightness,
    washedOut,
  });
}

function loadImageManipulator(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-image-manipulator');
  } catch {
    return null;
  }
}

/**
 * Resizes a picked photo to <= 512 px (applying EXIF rotation via expo-image-manipulator)
 * and evaluates resolution + pixel quality. Safe on older binaries where
 * expo-image-manipulator is absent (falls back to dimension-only check).
 */
export async function checkPickedPhotoQuality(input: {
  uri: string;
  width: number;
  height: number;
  decodeGrayscale?: (base64: string) => Promise<{
    gray: Uint8Array;
    width: number;
    height: number;
  } | null>;
}): Promise<OnDevicePhotoQualityResult> {
  const manipulator = loadImageManipulator();
  if (manipulator?.manipulateAsync && input.decodeGrayscale) {
    try {
      const resize =
        input.width >= input.height ? { width: Math.min(512, input.width) } : { height: Math.min(512, input.height) };
      const resized = await manipulator.manipulateAsync(
        input.uri,
        [{ resize }],
        { compress: 0.9, format: manipulator.SaveFormat?.JPEG ?? 'jpeg', base64: true }
      );
      if (resized?.base64) {
        const decoded = await input.decodeGrayscale(resized.base64);
        if (decoded) {
          return evaluateGrayscaleBuffer(
            decoded.gray,
            decoded.width,
            decoded.height,
            input.width,
            input.height
          );
        }
      }
    } catch {
      // Fall through to dimension check
    }
  }

  return evaluatePhotoMetrics({
    width: input.width,
    height: input.height,
    blurVariance: BLUR_VARIANCE_THRESHOLD,
    brightness: 128,
    washedOut: false,
  });
}
