import AsyncStorage from '@react-native-async-storage/async-storage';

/** Last business location used to list an item, per business (device-local). */
const KEY_PREFIX = 'rendasua.addItem.lastLocation.';

export function lastUsedLocationKey(businessId: string): string {
  return KEY_PREFIX + businessId;
}

export async function readLastUsedLocationId(
  businessId?: string | null
): Promise<string | null> {
  if (!businessId) return null;
  try {
    return (await AsyncStorage.getItem(lastUsedLocationKey(businessId))) || null;
  } catch {
    return null;
  }
}

export async function writeLastUsedLocationId(
  businessId: string | null | undefined,
  locationId: string | null | undefined
): Promise<void> {
  if (!businessId || !locationId) return;
  try {
    await AsyncStorage.setItem(lastUsedLocationKey(businessId), locationId);
  } catch {
    // Best effort: the default falls back to the most recent location.
  }
}
