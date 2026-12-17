import { isAlcoholItem } from '../food/drink-classification.util';

/**
 * Boost ads are catalog ads on the Rendasua Meta catalog. Each boost runs on a product set that
 * holds only the boosted business's products: the catalog feed tags every product with its
 * business id in custom_label_0 (feed contract), and alcohol is excluded by retailer id (the
 * feed's id column is the inventory id) because Meta product sets cannot filter on category.
 */
export const BOOST_BUSINESS_LABEL_FIELD = 'custom_label_0';
/** Most alcohol items one product set filter carries; above it ops must review the business. */
export const MAX_EXCLUDED_ALCOHOL_ITEMS = 1000;
/** Catalog products read to decide a boost has something to show (read only). */
export const BOOST_MIN_CATALOG_PROBE = 5;

export interface BoostInventoryRow {
  id: string;
  computed_available_quantity?: number | null;
  item?: {
    name?: string | null;
    is_cooked_food?: boolean | null;
    stripe_tax_code_id?: string | null;
    item_sub_category?: { name?: string | null; item_category?: { name?: string | null } | null } | null;
    item_images?: Array<{ image_url?: string | null; display_url?: string | null; is_ai_cleaned?: boolean | null }> | null;
  } | null;
}

export interface BoostPreviewProduct {
  inventory_id: string;
  name: string;
  image_url: string;
}

/** Item names that mark alcohol (and other products Meta ads may not promote). */
const BLOCKED_NAME =
  /\b(alcool|alcohol|alcoholic|bi[eè]res?|beers?|vins?|wines?|whisk(e)?y|vodka|rhum|rum|gin|champagne|cognac|liqueurs?|spiritueux|cigarettes?|tabac|tobacco|vape|chicha|shisha)\b/i;

export function isAlcoholInventory(row: BoostInventoryRow): boolean {
  const sub = row.item?.item_sub_category;
  return (
    isAlcoholItem({
      categoryName: sub?.item_category?.name ?? null,
      subCategoryName: sub?.name ?? null,
      stripeTaxCodeId: row.item?.stripe_tax_code_id ?? null,
    }) || BLOCKED_NAME.test(row.item?.name ?? '')
  );
}

/**
 * Product set filter: the business's products, minus alcohol. Filter syntax verified read-only
 * against catalog 1862738311080751 on 2026-12-16 (custom_label_0 and retailer_id.is_not_any).
 */
export function boostProductSetFilter(businessId: string, excludedRetailerIds: string[] = []): Record<string, unknown> {
  const business = { [BOOST_BUSINESS_LABEL_FIELD]: { eq: businessId } };
  const excluded = [...new Set(excludedRetailerIds.filter(Boolean))].sort();
  if (excluded.length === 0) return business;
  return { and: [business, { retailer_id: { is_not_any: excluded } }] };
}

/** Primary text: the product, then who sells it (ads run under the Rendasua Page). */
export function boostCatalogMessage(businessName: string): string {
  const name = (businessName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return name ? `{{product.name}} · ${name}` : '{{product.name}}';
}

/** UTM tags Meta appends to every product URL of the ad. */
export function boostUrlTags(boostId: string): string {
  return `utm_source=meta&utm_medium=paid&utm_campaign=boost_${boostId}`;
}

export function absoluteImageUrl(url: string | null | undefined, origin: string): string | null {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${origin.replace(/\/$/, '')}${trimmed}`;
  return null;
}

/** Up to `max` products as the carousel will show them: never alcohol, in stock first, one photo each. */
export function pickPreviewProducts(rows: BoostInventoryRow[], opts: { origin: string; max?: number }): BoostPreviewProduct[] {
  const max = opts.max ?? 10;
  const scored = rows
    .filter((row) => !isAlcoholInventory(row))
    .map((row, index) => {
      const img = row.item?.item_images?.[0];
      const url = absoluteImageUrl(img?.display_url || img?.image_url, opts.origin);
      const inStock = Number(row.computed_available_quantity ?? 1) > 0 || Boolean(row.item?.is_cooked_food);
      return { row, url, score: inStock ? 1 : 0, index };
    })
    .filter((x) => x.url && x.row.item?.name?.trim());
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, max).map((x) => ({
    inventory_id: x.row.id,
    name: (x.row.item?.name ?? '').trim().slice(0, 80),
    image_url: x.url as string,
  }));
}
