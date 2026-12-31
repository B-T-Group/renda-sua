import type { BusinessFocus } from './businessFocus';

let known: { businessId: string; focus: BusinessFocus } | null = null;
const listeners = new Set<() => void>();

/** Remember the focus derived from onboarding while the profile is refreshed. */
export function rememberOnboardingBusinessFocus(
  businessId: string | undefined,
  activities: readonly string[]
): void {
  if (!businessId || !activities.length) return;
  const rents = activities.includes('rentals');
  const sells =
    activities.includes('store') || activities.includes('restaurant');
  known = {
    businessId,
    focus: rents ? (sells ? 'both' : 'rent_items') : 'sell_items',
  };
  listeners.forEach((listener) => listener());
}

export function getOnboardingBusinessFocus() {
  return known;
}

export function subscribeOnboardingBusinessFocus(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
