import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@rendasua/pending-item-offer-v1';
const TTL_MS = 30 * 60 * 1000;

export interface PendingItemOffer {
  businessInventoryId: string;
  amount: number;
  note: string;
  itemName: string;
  businessName: string;
  savedAt: number;
}

export async function savePendingItemOffer(
  offer: Omit<PendingItemOffer, 'savedAt'>
): Promise<void> {
  const payload: PendingItemOffer = {
    ...offer,
    savedAt: Date.now(),
  };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export async function loadPendingItemOffer(): Promise<PendingItemOffer | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingItemOffer;
    if (!parsed?.businessInventoryId || !(parsed.amount > 0) || Date.now() - parsed.savedAt > TTL_MS) {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearPendingItemOffer(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
