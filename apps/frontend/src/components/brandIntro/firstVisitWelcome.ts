export const FIRST_VISIT_WELCOME_KEY = 'rendasua:firstVisitWelcomeSeen:v1';

let cached: boolean | null = null;

/** Keep the same heading for the current page session, including remounts and language changes. */
export function isFirstVisitWelcome(): boolean {
  if (cached !== null) return cached;
  if (typeof window === 'undefined') return false;
  try {
    cached = window.localStorage.getItem(FIRST_VISIT_WELCOME_KEY) === null;
  } catch {
    cached = false;
  }
  return cached;
}

export function markFirstVisitWelcomeSeen(): void {
  try {
    window.localStorage.setItem(FIRST_VISIT_WELCOME_KEY, '1');
  } catch {
    // Storage may be unavailable; the welcome screen remains usable.
  }
}

export function resetFirstVisitWelcomeForTests(): void {
  cached = null;
}
