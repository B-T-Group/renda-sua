/**
 * Position math for the before/after compare slider on the AI photo Review screen.
 * The divider position is a fraction of the image width, always within 0..1.
 */

export function clampFraction(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Where the divider sits when the finger is at `x` (px from the image's left edge). */
export function fractionAtX(x: number, width: number): number {
  'worklet';
  if (!(width > 0) || !Number.isFinite(x)) return 0;
  return clampFraction(x / width);
}

/** Screen-reader increment/decrement step, as a fraction of the width. */
export const COMPARE_A11Y_STEP = 0.25;
