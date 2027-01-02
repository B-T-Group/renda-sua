import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  },
}));

import {
  clearPendingItemOffer,
  loadPendingItemOffer,
  savePendingItemOffer,
} from './pendingItemOffer';

describe('pendingItemOffer', () => {
  beforeEach(() => {
    store.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-02T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('round-trips a pending offer and clears it', async () => {
    await savePendingItemOffer({
      businessInventoryId: 'inv-1',
      amount: 8500,
      note: 'Can you do 8500?',
      itemName: 'Leather Bag',
      businessName: 'Kmer Shop',
    });
    await expect(loadPendingItemOffer()).resolves.toEqual(
      expect.objectContaining({
        businessInventoryId: 'inv-1',
        amount: 8500,
        itemName: 'Leather Bag',
      })
    );
    await clearPendingItemOffer();
    await expect(loadPendingItemOffer()).resolves.toBeNull();
  });

  it('drops expired, zero-amount, and corrupt payloads', async () => {
    await savePendingItemOffer({
      businessInventoryId: 'inv-1',
      amount: 8500,
      note: '',
      itemName: 'Leather Bag',
      businessName: 'Kmer Shop',
    });
    vi.setSystemTime(new Date('2027-01-02T10:31:00.000Z'));
    await expect(loadPendingItemOffer()).resolves.toBeNull();

    store.set(
      '@rendasua/pending-item-offer-v1',
      JSON.stringify({
        businessInventoryId: 'inv-1',
        amount: 0,
        note: '',
        itemName: 'Leather Bag',
        businessName: 'Kmer Shop',
        savedAt: Date.now(),
      })
    );
    await expect(loadPendingItemOffer()).resolves.toBeNull();

    store.set('@rendasua/pending-item-offer-v1', '{not-json');
    await expect(loadPendingItemOffer()).resolves.toBeNull();
  });
});
