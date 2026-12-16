import { describe, expect, it } from 'vitest';
import { shouldOpenRestaurantPage, storeDetailParams } from './storeDetailParams';

describe('storeDetailParams', () => {
  it('opens a food item on the food menu and a grocery item on the full store', () => {
    expect(storeDetailParams('loc-1', true)).toEqual({
      businessId: 'loc-1',
      foodOnly: true,
    });
    expect(storeDetailParams('loc-1', false)).toEqual({ businessId: 'loc-1' });
    expect(storeDetailParams('loc-1', false)).not.toHaveProperty('foodOnly');
  });
});

describe('shouldOpenRestaurantPage', () => {
  it('sends Food store links to the restaurant page', () => {
    expect(shouldOpenRestaurantPage({ foodOnly: true })).toBe(true);
  });
  it('keeps the store page for shops, owner preview and the classic fallback', () => {
    expect(shouldOpenRestaurantPage({})).toBe(false);
    expect(shouldOpenRestaurantPage({ foodOnly: true, previewMode: true })).toBe(false);
    expect(shouldOpenRestaurantPage({ foodOnly: true, classic: true })).toBe(false);
  });
});
