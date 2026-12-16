import type { BusinessCatalogItem } from '../../types/business/items';
import { isCookedFoodItem } from '../businessFood';
import { activeCatalogVariants } from '../shopperVariantSelection';
import { itemHubSummary } from './itemHubSummary';
import { DEFAULT_LOW_THRESHOLD } from './itemStockGroups';

/** One word per row: what state the item is in, from the seller's side. */
export type ItemListStatus = 'live' | 'hidden' | 'draft' | 'review' | 'needsChanges' | 'suggestions';
export type ItemListStock =
  | { kind: 'none' }
  | { kind: 'out' }
  | { kind: 'low'; count: number }
  | { kind: 'in'; count: number };
export type ItemListFilter = 'all' | 'attention' | 'hidden';

export function itemListStatus(item: Pick<BusinessCatalogItem, 'moderation_status' | 'is_active'>): ItemListStatus {
  switch (item.moderation_status) {
    case 'rejected':
      return 'needsChanges';
    case 'proposal_pending':
      return 'suggestions';
    case 'draft':
      return 'draft';
    case 'pending':
    case 'ai_reviewing':
      return 'review';
    default:
      return item.is_active === false ? 'hidden' : 'live';
  }
}

/** Stock across the item's active locations. Cooked food has no stock count (sold out per day instead). */
export function itemListStock(item: BusinessCatalogItem): ItemListStock {
  if (isCookedFoodItem(item) || item.is_cooked_food === true) return { kind: 'none' };
  const { stock } = itemHubSummary(item);
  if (stock.locations === 0) return { kind: 'none' };
  if (stock.available <= 0) return { kind: 'out' };
  if (stock.available <= lowThreshold(item)) return { kind: 'low', count: stock.available };
  return { kind: 'in', count: stock.available };
}

/** The item reads as "running low" when its total is at or under the biggest reorder point among its active rows. */
function lowThreshold(item: BusinessCatalogItem): number {
  const rows = (item.business_inventories ?? []).filter((row) => row.is_active !== false);
  return rows.reduce((max, row) => Math.max(max, Number(row.reorder_point ?? DEFAULT_LOW_THRESHOLD)), 0);
}

/** Lowest price a customer pays; `from` when options or locations change it. */
export function itemListPrice(item: BusinessCatalogItem): { amount: number | null; from: boolean } {
  const { price } = itemHubSummary(item);
  const options = activeCatalogVariants(item.item_variants).length > 0;
  return { amount: price.from, from: price.from != null && (options || price.hasLocationPrice) };
}

export function needsAttention(item: BusinessCatalogItem): boolean {
  const status = itemListStatus(item);
  if (status === 'needsChanges' || status === 'suggestions' || status === 'draft') return true;
  return status === 'live' && itemListStock(item).kind === 'out';
}

export function matchesListFilter(item: BusinessCatalogItem, filter: ItemListFilter): boolean {
  if (filter === 'attention') return needsAttention(item);
  if (filter === 'hidden') return itemListStatus(item) === 'hidden';
  return true;
}

export function listFilterCounts(items: BusinessCatalogItem[]): Record<ItemListFilter, number> {
  return {
    all: items.length,
    attention: items.filter(needsAttention).length,
    hidden: items.filter((item) => itemListStatus(item) === 'hidden').length,
  };
}
