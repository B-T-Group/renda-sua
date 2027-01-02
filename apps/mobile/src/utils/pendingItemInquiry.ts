import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@rendasua/pending-item-inquiry-v1';
const TTL_MS = 30 * 60 * 1000;

export interface PendingItemInquiry {
  businessInventoryId: string;
  question: string;
  note: string;
  itemName: string;
  businessName: string;
  savedAt: number;
}

export async function savePendingItemInquiry(
  inquiry: Omit<PendingItemInquiry, 'savedAt'>
): Promise<void> {
  const payload: PendingItemInquiry = {
    ...inquiry,
    savedAt: Date.now(),
  };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export async function loadPendingItemInquiry(): Promise<PendingItemInquiry | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingItemInquiry;
    if (!parsed?.businessInventoryId || Date.now() - parsed.savedAt > TTL_MS) {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearPendingItemInquiry(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
