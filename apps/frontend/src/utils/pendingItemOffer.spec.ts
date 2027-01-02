import {
  clearPendingItemOffer,
  loadPendingItemOffer,
  savePendingItemOffer,
} from './pendingItemOffer';

describe('pendingItemOffer', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2027-01-02T10:00:00.000Z'));
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => store.clear(),
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('round-trips a pending offer and clears it', () => {
    savePendingItemOffer({
      businessInventoryId: 'inv-1',
      amount: 8500,
      note: 'Can you do 8500?',
    });
    expect(loadPendingItemOffer()).toEqual(
      expect.objectContaining({
        businessInventoryId: 'inv-1',
        amount: 8500,
        note: 'Can you do 8500?',
      })
    );
    clearPendingItemOffer();
    expect(loadPendingItemOffer()).toBeNull();
  });

  it('drops expired, zero-amount, and corrupt payloads', () => {
    savePendingItemOffer({
      businessInventoryId: 'inv-1',
      amount: 8500,
      note: '',
    });
    jest.setSystemTime(new Date('2027-01-02T10:31:00.000Z'));
    expect(loadPendingItemOffer()).toBeNull();

    sessionStorage.setItem(
      'rendasua_pending_item_offer_v1',
      JSON.stringify({
        businessInventoryId: 'inv-1',
        amount: 0,
        note: '',
        savedAt: Date.now(),
      })
    );
    expect(loadPendingItemOffer()).toBeNull();

    sessionStorage.setItem('rendasua_pending_item_offer_v1', '{not-json');
    expect(loadPendingItemOffer()).toBeNull();
  });
});
