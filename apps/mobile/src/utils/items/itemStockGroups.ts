import type { BusinessCatalogItem, BusinessInventoryRow } from '../../types/business/items';
import type { ItemVariant } from '../../types/business/itemVariant';
import { activeCatalogVariants } from '../shopperVariantSelection';

/**
 * Stock rows grouped the way the backend stores them (verified on DEV, 2026-12-04):
 * - one parent row per location (item_variant_id null): the listing customers see,
 *   its price, and the stock of the base ("Default") option;
 * - one row per option per location (item_variant_id set), seeded from the parent.
 */
export type StockRow = BusinessInventoryRow & {
  item_variant_id?: string | null;
  item_variant?: { id: string; name?: string | null } | null;
};

export type OptionStock = {
  /** null for the base option (the parent row). */
  variantId: string | null;
  name: string | null;
  row: StockRow | null;
  quantity: number;
  reserved: number;
  available: number;
  low: boolean;
};

export type LocationStock = {
  locationId: string;
  locationName: string;
  parent: StockRow | null;
  /** Base option first, then each active option. Empty when the item has no options. */
  options: OptionStock[];
  quantity: number;
  reserved: number;
  available: number;
  lowCount: number;
  active: boolean;
};

export const DEFAULT_LOW_THRESHOLD = 5;

export function rowAvailable(row: StockRow | null | undefined): number {
  if (!row) return 0;
  const computed = row.computed_available_quantity;
  if (computed != null && Number.isFinite(Number(computed))) return Number(computed);
  return Number(row.quantity ?? 0) - Number(row.reserved_quantity ?? 0);
}

export function rowIsLow(row: StockRow | null | undefined): boolean {
  if (!row || row.is_active === false) return false;
  const available = rowAvailable(row);
  const threshold = row.reorder_point ?? DEFAULT_LOW_THRESHOLD;
  return available > 0 && available <= threshold;
}

function locationIdOf(row: StockRow): string {
  return row.business_location_id ?? row.business_location?.id ?? '';
}

function optionStock(variant: ItemVariant | null, row: StockRow | null): OptionStock {
  return {
    variantId: variant?.id ?? null,
    name: variant?.name ?? null,
    row,
    quantity: Number(row?.quantity ?? 0),
    reserved: Number(row?.reserved_quantity ?? 0),
    available: rowAvailable(row),
    low: rowIsLow(row),
  };
}

function sum(list: OptionStock[], key: 'quantity' | 'reserved' | 'available'): number {
  return list.reduce((total, option) => total + option[key], 0);
}

function buildLocation(
  locationId: string,
  rows: StockRow[],
  variants: ItemVariant[],
  names: Record<string, string>
): LocationStock {
  const parent = rows.find((row) => !row.item_variant_id) ?? null;
  const name =
    names[locationId] ??
    rows.find((row) => row.business_location?.name)?.business_location?.name ??
    '';
  if (variants.length === 0) {
    const base = optionStock(null, parent);
    return {
      locationId,
      locationName: name,
      parent,
      options: [],
      quantity: base.quantity,
      reserved: base.reserved,
      available: base.available,
      lowCount: base.low ? 1 : 0,
      active: parent?.is_active !== false && parent != null,
    };
  }
  const options = [
    optionStock(null, parent),
    ...variants.map((variant) =>
      optionStock(variant, rows.find((row) => row.item_variant_id === variant.id) ?? null)
    ),
  ];
  return {
    locationId,
    locationName: name,
    parent,
    options,
    quantity: sum(options, 'quantity'),
    reserved: sum(options, 'reserved'),
    available: sum(options, 'available'),
    lowCount: options.filter((option) => option.low).length,
    active: rows.some((row) => row.is_active !== false),
  };
}

/** One entry per location, sorted by name. Variant rows never show as extra locations. */
export function groupStockByLocation(
  item: Pick<BusinessCatalogItem, 'business_inventories' | 'item_variants'>,
  locationNames: Record<string, string> = {}
): LocationStock[] {
  const variants = activeCatalogVariants(item.item_variants);
  const byLocation = new Map<string, StockRow[]>();
  for (const row of (item.business_inventories ?? []) as StockRow[]) {
    const id = locationIdOf(row);
    if (!id) continue;
    byLocation.set(id, [...(byLocation.get(id) ?? []), row]);
  }
  return [...byLocation.entries()]
    .map(([id, rows]) => buildLocation(id, rows, variants, locationNames))
    .sort((a, b) => a.locationName.localeCompare(b.locationName));
}

export type StockTotals = {
  available: number;
  reserved: number;
  /** Locations where the item is on sale (an active row exists). */
  locations: number;
  lowCount: number;
};

export function stockTotals(groups: LocationStock[]): StockTotals {
  const active = groups.filter((group) => group.active);
  return {
    available: active.reduce((total, group) => total + Math.max(0, group.available), 0),
    reserved: active.reduce((total, group) => total + group.reserved, 0),
    locations: active.length,
    lowCount: active.reduce((total, group) => total + group.lowCount, 0),
  };
}
