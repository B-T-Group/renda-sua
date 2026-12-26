/** Last business location used to list an item, per business (browser-local). */
const KEY_PREFIX = 'rendasua.addItem.lastLocation.';

export function lastUsedLocationKey(businessId: string): string {
  return KEY_PREFIX + businessId;
}

export function readLastUsedLocationId(
  businessId?: string | null
): string | null {
  if (!businessId) return null;
  try {
    return window.localStorage.getItem(lastUsedLocationKey(businessId)) || null;
  } catch {
    return null;
  }
}

export function writeLastUsedLocationId(
  businessId: string | null | undefined,
  locationId: string | null | undefined
): void {
  if (!businessId || !locationId) return;
  try {
    window.localStorage.setItem(lastUsedLocationKey(businessId), locationId);
  } catch {
    // Best effort: the default falls back to the most recent location.
  }
}
