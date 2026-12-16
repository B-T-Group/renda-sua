import AsyncStorage from '@react-native-async-storage/async-storage';

/** Remembers that we asked an owner to mark a location as a restaurant (ask once). */
const KEY_PREFIX = '@RendasuaAgent:restaurantPromptAsked:';

export async function wasRestaurantPromptShown(locationId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY_PREFIX + locationId)) === '1';
  } catch {
    return false;
  }
}

export async function markRestaurantPromptShown(locationId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_PREFIX + locationId, '1');
  } catch {
    /* best effort */
  }
}
