export const COUNTRY_DETECTION_WAIT_MS = 1500;

let expected = false;
let waiting: Promise<void> | null = null;
let release: (() => void) | null = null;

/** Called before the app renders when this visitor has no saved country. */
export function expectCountryDetection(): void {
  expected = true;
}

/** The initial country detection finished, or this visitor does not need it. */
export function finishCountryDetection(): void {
  expected = false;
  release?.();
}

/** Shared, bounded wait used by consumers before loading country-specific data. */
export function waitForCountryDetection(): Promise<void> | null {
  if (!expected) return null;
  if (!waiting) {
    waiting = new Promise<void>((resolve) => {
      const timer = setTimeout(
        () => finishCountryDetection(),
        COUNTRY_DETECTION_WAIT_MS
      );
      release = () => {
        clearTimeout(timer);
        release = null;
        resolve();
      };
    });
  }
  return waiting;
}

export function __resetCountryDetectionReady(): void {
  release?.();
  expected = false;
  waiting = null;
}
