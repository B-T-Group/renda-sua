import { isFoodCategoryName } from '../../constants/food';
import {
  activeVariants,
  DEFAULT_LOW_THRESHOLD,
  itemHubSummary,
  type ItemEditLike,
} from './itemEditModel';

/** One word per row: what state the item is in, from the seller's side. */
export type ItemListStatus = 'live' | 'hidden' | 'draft' | 'review' | 'needsChanges' | 'suggestions';
export type ItemListStock =
  | { kind: 'none' }
  | { kind: 'out' }
  | { kind: 'low'; count: number }
  | { kind: 'in'; count: number };
export type ItemListFilter = 'all' | 'attention' | 'hidden';

export type ListItemLike = ItemEditLike & {
  moderation_status?: string | null;
  is_active?: boolean | null;
};

export function itemListStatus(item: Pick<ListItemLike, 'moderation_status' | 'is_active'>): ItemListStatus {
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

export function isCookedFood(item: ListItemLike): boolean {
  return item.is_cooked_food === true || isFoodCategoryName(item.item_sub_category?.item_category?.name);
}

/** The item reads as "running low" when its total is at or under the biggest reorder point among its active rows. */
function lowThreshold(item: ListItemLike): number {
  const rows = (item.business_inventories ?? []).filter((row) => row.is_active !== false);
  return rows.reduce((max, row) => Math.max(max, Number(row.reorder_point ?? DEFAULT_LOW_THRESHOLD)), 0);
}

/** Stock across the item's active locations. Cooked food has no stock count (sold out per day instead). */
export function itemListStock(item: ListItemLike): ItemListStock {
  if (isCookedFood(item)) return { kind: 'none' };
  const { stock } = itemHubSummary(item);
  if (stock.locations === 0) return { kind: 'none' };
  if (stock.available <= 0) return { kind: 'out' };
  if (stock.available <= lowThreshold(item)) return { kind: 'low', count: stock.available };
  return { kind: 'in', count: stock.available };
}

/** Lowest price a customer pays; `from` when options or locations change it. */
export function itemListPrice(item: ListItemLike): { amount: number | null; from: boolean } {
  const { price } = itemHubSummary(item);
  const options = activeVariants(item.item_variants).length > 0;
  return { amount: price.from, from: price.from != null && (options || price.hasLocationPrice) };
}

/** Needs changes, AI suggestions, drafts, and live items customers can't buy because they are out of stock. */
export function needsAttention(item: ListItemLike): boolean {
  const status = itemListStatus(item);
  if (status === 'needsChanges' || status === 'suggestions' || status === 'draft') return true;
  return status === 'live' && itemListStock(item).kind === 'out';
}

export function matchesListFilter(item: ListItemLike, filter: ItemListFilter): boolean {
  if (filter === 'attention') return needsAttention(item);
  if (filter === 'hidden') return itemListStatus(item) === 'hidden';
  return true;
}

export function listFilterCounts(items: ListItemLike[]): Record<ItemListFilter, number> {
  return {
    all: items.length,
    attention: items.filter(needsAttention).length,
    hidden: items.filter((item) => itemListStatus(item) === 'hidden').length,
  };
}
