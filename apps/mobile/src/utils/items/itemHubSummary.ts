import type { BusinessCatalogItem } from '../../types/business/items';
import { isPrimaryItemImageType } from '../itemImages';
import { activeCatalogVariants } from '../shopperVariantSelection';
import { groupStockByLocation, stockTotals, type StockRow, type StockTotals } from './itemStockGroups';

export type ItemHubSummary = {
  photos: { count: number; coverSet: boolean };
  basics: { category: string | null; subCategory: string | null; tagCount: number };
  price: {
    /** Lowest price a customer can pay (location price, option price), or null when unset. */
    from: number | null;
    optionCount: number;
    /** True when at least one location sells at a price other than the default price. */
    hasLocationPrice: boolean;
  };
  stock: StockTotals;
  delivery: { pickup: boolean; shipping: boolean; payAtDelivery: boolean };
};

function positive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parentRows(item: BusinessCatalogItem): StockRow[] {
  return ((item.business_inventories ?? []) as StockRow[]).filter(
    (row) => !row.item_variant_id && row.is_active !== false
  );
}

function priceFrom(item: BusinessCatalogItem): number | null {
  const candidates: number[] = [];
  for (const row of parentRows(item)) {
    const p = positive(row.selling_price);
    if (p != null) candidates.push(p);
    for (const override of row.variant_price_overrides ?? []) {
      const o = positive(override.selling_price);
      if (o != null) candidates.push(o);
    }
  }
  for (const variant of activeCatalogVariants(item.item_variants)) {
    const v = positive(variant.price);
    if (v != null) candidates.push(v);
  }
  if (candidates.length === 0) return positive(item.price);
  return Math.min(...candidates);
}

function hasLocationPrice(item: BusinessCatalogItem): boolean {
  const base = positive(item.price);
  return parentRows(item).some((row) => {
    if ((row.variant_price_overrides ?? []).some((o) => positive(o.selling_price) != null)) return true;
    const price = positive(row.selling_price);
    return base != null && price != null && price !== base;
  });
}

export function itemHubSummary(
  item: BusinessCatalogItem,
  locationNames: Record<string, string> = {}
): ItemHubSummary {
  const images = item.item_images ?? [];
  return {
    photos: {
      count: images.length,
      coverSet: images.some((image) => isPrimaryItemImageType(image.image_type)),
    },
    basics: {
      category: item.item_sub_category?.item_category?.name ?? null,
      subCategory: item.item_sub_category?.name ?? null,
      tagCount: item.item_tags?.length ?? 0,
    },
    price: {
      from: priceFrom(item),
      optionCount: activeCatalogVariants(item.item_variants).length,
      hasLocationPrice: hasLocationPrice(item),
    },
    stock: stockTotals(groupStockByLocation(item, locationNames)),
    delivery: {
      pickup: item.pay_at_pickup_enabled === true,
      shipping: item.shipping_enabled === true,
      payAtDelivery: item.pay_on_delivery_enabled === true,
    },
  };
}
