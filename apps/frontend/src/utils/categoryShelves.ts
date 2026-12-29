/**
 * Category shelves for the shop browse default view (Option B).
 *
 * Pure, client-only grouping of the inventory items the browse screen already
 * loaded from GET /inventory-items. No extra requests.
 *
 * - Items keep their server rank order inside each category.
 * - Shelves are ordered by the best-ranked item in each category, so boosted /
 *   promoted items that rank first also put their category first.
 * - A category needs at least SHELF_MIN_ITEMS loaded items to get a shelf.
 * - Each shelf shows at most SHELF_MAX_ITEMS cards; "See all" opens the full category.
 * - Everything not shown on a shelf (singletons, uncategorized items, shelf
 *   overflow, later pages) goes to "moreItems" in rank order, so no listing disappears.
 */

export const SHELF_MIN_ITEMS = 2;
export const SHELF_MAX_ITEMS = 8;

export interface ShelfCategory {
  /** Stable key (category id when present, else the name). */
  key: string;
  /** Category name as the catalog filter expects it (exact stored name). */
  name: string;
}

export interface CategoryShelf<T> extends ShelfCategory {
  items: T[];
  /** Loaded items in this category, including overflow not shown on the shelf. */
  loadedCount: number;
}

export interface CategoryShelfLayout<T> {
  shelves: Array<CategoryShelf<T>>;
  moreItems: T[];
}

export type CategoryAccessor<T> = (item: T) => ShelfCategory | null;

interface CategoryShape {
  item?: {
    item_sub_category?: {
      item_category?: { id?: number | string | null; name?: string | null } | null;
    } | null;
  } | null;
}

/** Reads the top-level category from an inventory listing (web and mobile payloads). */
export function shelfCategoryOf(item: CategoryShape): ShelfCategory | null {
  const category = item?.item?.item_sub_category?.item_category;
  const name = category?.name?.trim();
  if (!name) return null;
  const id = category?.id;
  return { key: id === undefined || id === null ? `name:${name}` : `id:${id}`, name };
}

export function buildCategoryShelves<T>(
  shelfSource: readonly T[],
  allLoaded: readonly T[],
  getCategory: CategoryAccessor<T> = shelfCategoryOf as CategoryAccessor<T>,
  options: { minItems?: number; maxItems?: number } = {}
): CategoryShelfLayout<T> {
  const minItems = options.minItems ?? SHELF_MIN_ITEMS;
  const maxItems = options.maxItems ?? SHELF_MAX_ITEMS;

  const groups = new Map<string, { category: ShelfCategory; items: T[] }>();
  for (const item of shelfSource) {
    const category = getCategory(item);
    if (!category) continue;
    const group = groups.get(category.key);
    if (group) group.items.push(item);
    else groups.set(category.key, { category, items: [item] });
  }

  const shelves: Array<CategoryShelf<T>> = [];
  const shown = new Set<T>();
  // Map preserves insertion order = order of each category's best-ranked item.
  for (const { category, items } of groups.values()) {
    if (items.length < minItems) continue;
    const shelfItems = items.slice(0, maxItems);
    shelfItems.forEach((item) => shown.add(item));
    shelves.push({ ...category, items: shelfItems, loadedCount: items.length });
  }

  const moreItems = allLoaded.filter((item) => !shown.has(item));
  return { shelves, moreItems };
}
