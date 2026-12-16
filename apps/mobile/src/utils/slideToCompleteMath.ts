/** Share of the track the thumb must cross before a release counts as "complete". */
export const SLIDE_COMPLETE_THRESHOLD = 0.85;

/** Keeps the thumb inside the track. Runs on the UI thread while dragging. */
export function clampSlide(translation: number, max: number): number {
  'worklet';
  if (max <= 0) return 0;
  return Math.min(Math.max(translation, 0), max);
}

/** True when a release at `position` is far enough along the track to complete. */
export function shouldCompleteSlide(position: number, max: number): boolean {
  'worklet';
  if (max <= 0) return false;
  return position / max >= SLIDE_COMPLETE_THRESHOLD;
}
