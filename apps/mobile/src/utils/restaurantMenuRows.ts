import type { CartLine } from '../types/cart';
import type {
  RestaurantDish,
  RestaurantMenuSection,
  RestaurantOrderMode,
} from '../types/restaurants';
import { menuSectionTitle } from './restaurantMenuSections';

export type MenuRow =
  | { type: 'header' }
  | { type: 'chips' }
  | { type: 'section'; key: string; index: number; title: string }
  | { type: 'dish'; key: string; section: number; dish: RestaurantDish; last: boolean };

/** Stable key for a section (its subcategory id, or "other"). */
export function sectionKey(section: RestaurantMenuSection, index: number): string {
  return section.id ?? `other-${index}`;
}

/**
 * Flat rows for one virtualized list: header, sticky chips, then each section title and its
 * dishes. Empty sections are skipped. Returns the row index of each section title.
 */
export function buildMenuRows(
  sections: RestaurantMenuSection[],
  otherLabel: string,
  language?: string | null
): { rows: MenuRow[]; sectionRowIndex: number[]; titles: string[] } {
  const rows: MenuRow[] = [{ type: 'header' }, { type: 'chips' }];
  const sectionRowIndex: number[] = [];
  const titles: string[] = [];
  sections
    .filter((s) => s.dishes.length > 0)
    .forEach((section, i) => {
      const title = menuSectionTitle(section, language, otherLabel);
      sectionRowIndex.push(rows.length);
      titles.push(title);
      rows.push({ type: 'section', key: `s-${sectionKey(section, i)}`, index: i, title });
      section.dishes.forEach((dish, j) => {
        rows.push({
          type: 'dish',
          key: `d-${dish.inventory_item_id}`,
          section: i,
          dish,
          last: j === section.dishes.length - 1,
        });
      });
    });
  return { rows, sectionRowIndex, titles };
}

/** Section shown at the top of the list for the first visible row index. */
export function activeSectionFor(firstVisibleRow: number, sectionRowIndex: number[]): number {
  let active = 0;
  for (let i = 0; i < sectionRowIndex.length; i += 1) {
    if (sectionRowIndex[i] <= firstVisibleRow) active = i;
  }
  return active;
}

/** Cart lines from one restaurant location: item count and total for the chosen mode. */
export function locationCartSummary(
  lines: CartLine[],
  locationId: string,
  mode: RestaurantOrderMode
): { count: number; total: number; currency: string | null } {
  let count = 0;
  let total = 0;
  let currency: string | null = null;
  for (const line of lines) {
    if (line.businessLocationId !== locationId) continue;
    const unit =
      mode !== 'delivery' && line.itemData.pickupPrice != null
        ? line.itemData.pickupPrice
        : line.itemData.price;
    count += line.quantity;
    total += unit * line.quantity;
    currency = currency ?? line.itemData.currency ?? null;
  }
  return { count, total, currency };
}
