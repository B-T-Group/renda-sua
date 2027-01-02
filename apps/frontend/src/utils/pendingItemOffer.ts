const STORAGE_KEY = 'rendasua_pending_item_offer_v1';
const TTL_MS = 30 * 60 * 1000;

export interface PendingItemOffer {
  businessInventoryId: string;
  amount: number;
  note: string;
  savedAt: number;
}

export function savePendingItemOffer(offer: Omit<PendingItemOffer, 'savedAt'>): void {
  try {
    const payload: PendingItemOffer = { ...offer, savedAt: Date.now() };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingItemOffer(): PendingItemOffer | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingItemOffer;
    if (!parsed?.businessInventoryId || !(parsed.amount > 0) || Date.now() - parsed.savedAt > TTL_MS) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingItemOffer(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
