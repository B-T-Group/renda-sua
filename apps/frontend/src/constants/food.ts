/**
 * Cooked meals sold by restaurants. Kept separate from the older
 * "Food & Beverages" category, which covers groceries and packaged goods.
 * Must match FOOD_CATEGORY_NAME in the backend.
 */
export const FOOD_CATEGORY_NAME = 'Restaurant & Cooked Food';

/** Default subcategory for cooked dishes in the restaurant category. */
export const FOOD_SUB_CATEGORY_NAME = 'Local Dishes';

/** Sunday first, matching food_availability_slots.day_of_week. */
export const FOOD_WEEKDAY_INDEXES = [0, 1, 2, 3, 4, 5, 6] as const;

export function isFoodCategoryName(name?: string | null): boolean {
  return (name ?? '').trim() === FOOD_CATEGORY_NAME;
}

export type FoodCatalogRow = {
  is_cooked_food?: boolean | null;
  item_sub_category?: { item_category?: { name?: string | null } | null } | null;
  item?: {
    is_cooked_food?: boolean | null;
    item_sub_category?: { item_category?: { name?: string | null } | null } | null;
  } | null;
};

export function everyLineIsCookedFood(
  lines: Array<{
    is_cooked_food?: boolean | null;
    item_sub_category?: { item_category?: { name?: string | null } | null } | null;
  } | null | undefined>
): boolean {
  if (!lines.length) return false;
  return lines.every((line) => {
    if (!line) return false;
    if (line.is_cooked_food === true) return true;
    return isFoodCategoryName(line.item_sub_category?.item_category?.name);
  });
}

export function isFoodCatalogItem(item: FoodCatalogRow): boolean {
  if (item.is_cooked_food === true || item.item?.is_cooked_food === true) {
    return true;
  }
  const name =
    item.item_sub_category?.item_category?.name ??
    item.item?.item_sub_category?.item_category?.name;
  if (isFoodCategoryName(name)) return true;
  return false;
}

/**
 * True when a catalog row is a food (cooked food / restaurant) item.
 * Uses the cooked-food flag or food category, plus the food availability
 * block the API attaches to cooked-food rows.
 */
export function isFoodStockLabelItem(
  item: FoodCatalogRow & { food_availability?: unknown }
): boolean {
  return Boolean(item.food_availability) || isFoodCatalogItem(item);
}

/** Soft upper bound when cooked food has no merchant max_order_quantity. */
export const FOOD_ORDER_SOFT_MAX = 99;

type PlaceOrderQuantityItem = FoodCatalogRow & {
  computed_available_quantity: number;
  item?: { max_order_quantity?: number | null } | null;
};

/** Cooked food ignores the quantity-1 visibility sentinel. Retail stays stock-capped. */
export function placeOrderMaxQuantity(
  item: PlaceOrderQuantityItem,
  packQuantity = 1
): number {
  if (isFoodCatalogItem(item)) {
    const merchantMax = item.item?.max_order_quantity ?? FOOD_ORDER_SOFT_MAX;
    const pack = packQuantity > 1 ? Math.floor(packQuantity) : 1;
    return Math.max(1, Math.floor(merchantMax / pack));
  }
  if (packQuantity > 1) {
    const pack = Math.floor(packQuantity);
    const stockPacks = Math.floor(item.computed_available_quantity / pack);
    const maxBase = item.item?.max_order_quantity;
    const orderPacks =
      maxBase != null ? Math.floor(maxBase / pack) : stockPacks;
    return Math.max(0, Math.min(stockPacks, orderPacks, 10));
  }
  const stockCap = Math.min(
    item.computed_available_quantity,
    item.item?.max_order_quantity ?? 10,
    10
  );
  return Math.max(1, stockCap);
}

/** Food items keep `menu=food` so the store page does not mix in groceries. */
export function catalogStorePath(locationId: string, foodMenu: boolean): string {
  return foodMenu ? `/store/${locationId}?menu=food` : `/store/${locationId}`;
}

/** Drops non-food rows that leak into a Foods browse page and fixes paging. */
export function applyFoodOnlyCatalogFilter<T extends FoodCatalogRow>(
  rawItems: T[],
  foodOnly: boolean,
  pagination: { total: number; totalPages: number }
): { items: T[]; total: number; totalPages: number } {
  if (!foodOnly) {
    return {
      items: rawItems,
      total: pagination.total,
      totalPages: pagination.totalPages,
    };
  }
  const items = rawItems.filter(isFoodCatalogItem);
  if (items.length === rawItems.length) {
    return { items, total: pagination.total, totalPages: pagination.totalPages };
  }
  return { items, total: items.length, totalPages: 1 };
}
