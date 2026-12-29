import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CartLine } from '../types/cart';

const capture = vi.hoisted(() => vi.fn());
vi.mock('../services/posthog', () => ({ capturePostHogEvent: capture }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(null),
    removeItem: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('../utils/buildCartLineFromCatalog', () => ({
  buildCartLineFromCatalog: (_item: unknown, quantity: number) => ({
    inventoryItemId: 'catalog-1',
    quantity,
    businessId: 'biz-1',
    businessLocationId: 'loc-1',
    itemData: { name: 'Product', price: 500, currency: 'XAF' },
  }),
}));

import { trackReferralShared } from '../utils/referralAnalytics';
import { CartStore } from './CartStore';

const line = (id = 'inv-1', quantity = 2): CartLine => ({
  inventoryItemId: id,
  quantity,
  businessId: 'biz-1',
  businessLocationId: 'loc-1',
  sellerCountry: 'CM',
  itemData: { name: 'Product', price: 1000, currency: 'XAF' },
});

describe('mobile cart and referral analytics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    capture.mockReset();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('tracks additions and increases, not decreases or undo', () => {
    const store = new CartStore();
    store.addLines([line()]);
    expect(capture).toHaveBeenCalledWith(
      'add_to_cart',
      expect.objectContaining({
        inventory_item_id: 'inv-1',
        business_id: 'biz-1',
        quantity: 2,
        value: 2000,
        currency: 'XAF',
        country_code: 'CM',
        add_source: 'bulk',
      })
    );
    store.updateQuantity('inv-1', 3);
    expect(capture).toHaveBeenLastCalledWith(
      'add_to_cart',
      expect.objectContaining({ quantity: 1, add_source: 'cart_quantity' })
    );
    store.updateQuantity('inv-1', 1);
    store.addLines([line('inv-2')], { skipAnalytics: true });
    store.replaceLines([line('inv-3')]);
    expect(capture).toHaveBeenCalledTimes(2);
    store.replaceLines([line('inv-4')], 'reorder');
    expect(capture).toHaveBeenCalledTimes(3);
  });

  it('tracks catalog additions', () => {
    const store = new CartStore();
    const catalog = { id: 'catalog-1', item: { item_variants: [] } } as never;
    expect(store.addFromCatalog(catalog, 2)).toBe('added');
    expect(store.addFromCatalog(catalog, 1)).toBe('updated');
    expect(
      capture.mock.calls.map((c) => [c[0], c[1].quantity, c[1].add_source])
    ).toEqual([
      ['add_to_cart', 2, 'add_to_cart'],
      ['add_to_cart', 1, 'add_to_cart'],
    ]);
  });

  it('keeps the cart working if analytics throws', () => {
    capture.mockImplementation(() => {
      throw new Error('analytics');
    });
    const store = new CartStore();
    store.addLines([line()]);
    expect(store.items).toHaveLength(1);
  });

  it('tracks referral sharing', () => {
    trackReferralShared('business', 'native_share', 'referral_card');
    expect(capture).toHaveBeenCalledWith('referral_shared', {
      referrer_type: 'business',
      share_method: 'native_share',
      share_source: 'referral_card',
    });
  });
});
