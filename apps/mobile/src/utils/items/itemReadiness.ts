import type { BusinessCatalogItem } from '../../types/business/items';
import { isCookedFoodItem } from '../businessFood';
import { groupStockByLocation, stockTotals } from './itemStockGroups';

export type ReadinessKey = 'photos' | 'basics' | 'price' | 'stock';

export type ItemReadiness = {
  steps: Array<{ key: ReadinessKey; done: boolean }>;
  doneCount: number;
  total: number;
  /** Publishing needs a price and stock somewhere. */
  canPublish: boolean;
  complete: boolean;
};

const PLACEHOLDER_NAMES = new Set(['', 'untitled product', 'article sans titre']);

function hasPhotos(item: BusinessCatalogItem): boolean {
  return (item.item_images ?? []).some((image) => Boolean(image.image_url || image.display_url));
}

function hasBasics(item: BusinessCatalogItem): boolean {
  const name = (item.name ?? '').trim().toLowerCase();
  const subCategory = item.item_sub_category_id ?? item.item_sub_category?.id;
  return !PLACEHOLDER_NAMES.has(name) && subCategory != null;
}

/** Customers pay the location price; item.price is the default for new locations. */
function hasPrice(item: BusinessCatalogItem): boolean {
  if (Number(item.price ?? 0) > 0) return true;
  return (item.business_inventories ?? []).some((row) => Number(row.selling_price ?? 0) > 0);
}

function hasStock(item: BusinessCatalogItem): boolean {
  const groups = groupStockByLocation(item);
  if (isCookedFoodItem(item)) return groups.some((group) => group.active);
  return stockTotals(groups).available > 0;
}

export function itemReadiness(item: BusinessCatalogItem): ItemReadiness {
  const steps: ItemReadiness['steps'] = [
    { key: 'photos', done: hasPhotos(item) },
    { key: 'basics', done: hasBasics(item) },
    { key: 'price', done: hasPrice(item) },
    { key: 'stock', done: hasStock(item) },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const done = (key: ReadinessKey) => steps.find((step) => step.key === key)?.done === true;
  return {
    steps,
    doneCount,
    total: steps.length,
    canPublish: done('price') && done('stock'),
    complete: doneCount === steps.length,
  };
}
