import type { StoreDetailParams } from '../navigation/types';

/** Grocery store links must not carry foodOnly, or the menu stays food-only. */
export function storeDetailParams(
  businessId: string,
  foodMenu: boolean
): StoreDetailParams {
  if (!foodMenu) return { businessId };
  return { businessId, foodOnly: true };
}

/**
 * Food store links open the restaurant page (menu by sections). Owner preview and the
 * classic fallback (no public menu) keep the store page.
 */
export function shouldOpenRestaurantPage(
  params: Pick<StoreDetailParams, 'foodOnly' | 'previewMode' | 'classic'>
): boolean {
  return params.foodOnly === true && params.previewMode !== true && params.classic !== true;
}
