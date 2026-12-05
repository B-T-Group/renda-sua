/**
 * Brand intro (2 slides shown once on this browser, before the /signup chooser).
 * Landing links with ?intent= skip this and go to that role's slides.
 */
const KEY = 'rendasua.brandIntro.v1';

export function hasSeenBrandIntro(): boolean {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export function markBrandIntroSeen(): void {
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {
    // private mode / quota: the intro may show again
  }
}
