import { isFoodCatalogItem } from '../../constants/food';

/**
 * Item edit model shared by the item page hub and its section editors.
 *
 * Stock rows as the backend stores them (verified on DEV, 2026-12-04):
 * - one parent row per location (item_variant_id null): the listing customers see,
 *   the location's price, and the stock of the base ("Default") option;
 * - one row per option per location (item_variant_id set), seeded from the parent.
 * Customers pay the location's parent-row price (or an option price / override);
 * item.price is only the default for new locations.
 */
export type StockRow = {
  id?: string;
  business_location_id?: string | null;
  business_location?: { id?: string; name?: string | null } | null;
  item_variant_id?: string | null;
  quantity?: number | null;
  reserved_quantity?: number | null;
  computed_available_quantity?: number | null;
  selling_price?: number | null;
  reorder_point?: number | null;
  is_active?: boolean | null;
  variant_price_overrides?: Array<{ item_variant_id?: string; selling_price?: number | null }> | null;
};

export type VariantLike = {
  id: string;
  name?: string | null;
  price?: number | null;
  is_active?: boolean | null;
  sort_order?: number | null;
};

export type ItemEditLike = {
  name?: string | null;
  price?: number | null;
  is_cooked_food?: boolean | null;
  item_sub_category_id?: number | null;
  item_sub_category?: {
    id?: number;
    name?: string | null;
    item_category?: { id?: number; name?: string | null } | null;
  } | null;
  item_images?: Array<{ image_url?: string | null; image_type?: string | null }> | null;
  item_tags?: unknown[] | null;
  item_variants?: VariantLike[] | null;
  business_inventories?: StockRow[] | null;
  pay_at_pickup_enabled?: boolean | null;
  pay_on_delivery_enabled?: boolean | null;
  shipping_enabled?: boolean | null;
};

export type OptionStock = {
  variantId: string | null;
  name: string | null;
  available: number;
  reserved: number;
  low: boolean;
};

export type LocationStock = {
  locationId: string;
  locationName: string;
  parent: StockRow | null;
  /** Base option first, then each active option. Empty when the item has no options. */
  options: OptionStock[];
  available: number;
  reserved: number;
  lowCount: number;
  active: boolean;
};

export const DEFAULT_LOW_THRESHOLD = 5;

export function activeVariants(variants: VariantLike[] | null | undefined): VariantLike[] {
  return [...(variants ?? [])]
    .filter((v) => v.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

export function rowAvailable(row: StockRow | null | undefined): number {
  if (!row) return 0;
  const computed = row.computed_available_quantity;
  if (computed != null && Number.isFinite(Number(computed))) return Number(computed);
  return Number(row.quantity ?? 0) - Number(row.reserved_quantity ?? 0);
}

export function rowIsLow(row: StockRow | null | undefined): boolean {
  if (!row || row.is_active === false) return false;
  const available = rowAvailable(row);
  return available > 0 && available <= (row.reorder_point ?? DEFAULT_LOW_THRESHOLD);
}

function option(variant: VariantLike | null, row: StockRow | null): OptionStock {
  return {
    variantId: variant?.id ?? null,
    name: variant?.name ?? null,
    available: rowAvailable(row),
    reserved: Number(row?.reserved_quantity ?? 0),
    low: rowIsLow(row),
  };
}

function buildLocation(id: string, rows: StockRow[], variants: VariantLike[]): LocationStock {
  const parent = rows.find((row) => !row.item_variant_id) ?? null;
  const locationName = rows.find((row) => row.business_location?.name)?.business_location?.name ?? '';
  const options =
    variants.length === 0
      ? []
      : [
          option(null, parent),
          ...variants.map((v) => option(v, rows.find((row) => row.item_variant_id === v.id) ?? null)),
        ];
  const list = options.length ? options : [option(null, parent)];
  return {
    locationId: id,
    locationName,
    parent,
    options,
    available: list.reduce((n, o) => n + o.available, 0),
    reserved: list.reduce((n, o) => n + o.reserved, 0),
    lowCount: list.filter((o) => o.low).length,
    active: variants.length === 0 ? parent != null && parent.is_active !== false : rows.some((r) => r.is_active !== false),
  };
}

/** One entry per location, sorted by name. Option rows never show as extra locations. */
export function groupStockByLocation(item: ItemEditLike): LocationStock[] {
  const variants = activeVariants(item.item_variants);
  const byLocation = new Map<string, StockRow[]>();
  for (const row of item.business_inventories ?? []) {
    const id = row.business_location_id ?? row.business_location?.id ?? '';
    if (!id) continue;
    byLocation.set(id, [...(byLocation.get(id) ?? []), row]);
  }
  return [...byLocation.entries()]
    .map(([id, rows]) => buildLocation(id, rows, variants))
    .sort((a, b) => a.locationName.localeCompare(b.locationName));
}

export type StockTotals = { available: number; reserved: number; locations: number; lowCount: number };

export function stockTotals(groups: LocationStock[]): StockTotals {
  const active = groups.filter((g) => g.active);
  return {
    available: active.reduce((n, g) => n + Math.max(0, g.available), 0),
    reserved: active.reduce((n, g) => n + g.reserved, 0),
    locations: active.length,
    lowCount: active.reduce((n, g) => n + g.lowCount, 0),
  };
}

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

function positive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function hasStock(item: ItemEditLike): boolean {
  const groups = groupStockByLocation(item);
  if (isFoodCatalogItem(item as never)) return groups.some((g) => g.active);
  return stockTotals(groups).available > 0;
}

export function itemReadiness(item: ItemEditLike): ItemReadiness {
  const name = (item.name ?? '').trim().toLowerCase();
  const steps: ItemReadiness['steps'] = [
    { key: 'photos', done: (item.item_images ?? []).some((i) => Boolean(i.image_url)) },
    {
      key: 'basics',
      done: !PLACEHOLDER_NAMES.has(name) && (item.item_sub_category_id ?? item.item_sub_category?.id) != null,
    },
    {
      key: 'price',
      done: positive(item.price) != null || (item.business_inventories ?? []).some((r) => positive(r.selling_price) != null),
    },
    { key: 'stock', done: hasStock(item) },
  ];
  const done = (key: ReadinessKey) => steps.some((s) => s.key === key && s.done);
  const doneCount = steps.filter((s) => s.done).length;
  return { steps, doneCount, total: steps.length, canPublish: done('price') && done('stock'), complete: doneCount === steps.length };
}

export type ItemHubSummary = {
  photos: { count: number; coverSet: boolean };
  basics: { category: string | null; subCategory: string | null; tagCount: number };
  price: { from: number | null; optionCount: number; hasLocationPrice: boolean };
  stock: StockTotals;
  delivery: { pickup: boolean; shipping: boolean; payAtDelivery: boolean };
};

function parentRows(item: ItemEditLike): StockRow[] {
  return (item.business_inventories ?? []).filter((r) => !r.item_variant_id && r.is_active !== false);
}

export function itemHubSummary(item: ItemEditLike): ItemHubSummary {
  const variants = activeVariants(item.item_variants);
  const candidates: number[] = [];
  for (const row of parentRows(item)) {
    const p = positive(row.selling_price);
    if (p != null) candidates.push(p);
    for (const o of row.variant_price_overrides ?? []) {
      const v = positive(o.selling_price);
      if (v != null) candidates.push(v);
    }
  }
  for (const v of variants) {
    const p = positive(v.price);
    if (p != null) candidates.push(p);
  }
  const base = positive(item.price);
  const hasLocationPrice = parentRows(item).some((row) => {
    if ((row.variant_price_overrides ?? []).some((o) => positive(o.selling_price) != null)) return true;
    const p = positive(row.selling_price);
    return base != null && p != null && p !== base;
  });
  const images = item.item_images ?? [];
  return {
    photos: { count: images.length, coverSet: images.some((i) => i.image_type === 'main') },
    basics: {
      category: item.item_sub_category?.item_category?.name ?? null,
      subCategory: item.item_sub_category?.name ?? null,
      tagCount: item.item_tags?.length ?? 0,
    },
    price: { from: candidates.length ? Math.min(...candidates) : base, optionCount: variants.length, hasLocationPrice },
    stock: stockTotals(groupStockByLocation(item)),
    delivery: {
      pickup: item.pay_at_pickup_enabled === true,
      shipping: item.shipping_enabled === true,
      payAtDelivery: item.pay_on_delivery_enabled === true,
    },
  };
}

export type PhotoDraft = { coverId: string | null; deleted: string[] };

/** Cover first, then deletes, so the item never ends up without a cover mid-save. */
export function planPhotoSave(
  currentCoverId: string | null,
  draft: PhotoDraft
): Array<{ kind: 'cover' | 'delete'; id: string }> {
  const steps: Array<{ kind: 'cover' | 'delete'; id: string }> = [];
  if (draft.coverId && draft.coverId !== currentCoverId && !draft.deleted.includes(draft.coverId)) {
    steps.push({ kind: 'cover', id: draft.coverId });
  }
  for (const id of draft.deleted) steps.push({ kind: 'delete', id });
  return steps;
}

export const BASICS_FIELDS = [
  'name',
  'description',
  'item_sub_category_id',
  'brand_id',
  'model',
  'sku',
  'weight',
  'weight_unit',
  'dimensions',
] as const;

export type BasicsValues = {
  name: string;
  description: string;
  item_sub_category_id: number | null;
  brand_id: string | null;
  model: string;
  sku: string;
  weight: string;
  weight_unit: string;
  dimensions: string;
  /** Hex colour, '' for none. Optional so callers without a colour field leave it untouched. */
  color?: string;
};

/**
 * Only the Basics fields, cleaned up for PATCH (never price, stock, delivery or visibility).
 * Web keeps item names in capitals, like the full item form (Samuel, 2026-12-04).
 */
export function basicsPayload(values: BasicsValues): Record<string, unknown> {
  const text = (v: string) => (v.trim() ? v.trim() : null);
  const weight = Number(values.weight);
  return {
    name: values.name.trim().toUpperCase(),
    description: values.description.trim(),
    item_sub_category_id: values.item_sub_category_id,
    brand_id: values.brand_id || null,
    model: text(values.model),
    sku: text(values.sku),
    weight: values.weight.trim() && Number.isFinite(weight) ? weight : null,
    weight_unit: text(values.weight_unit),
    dimensions: text(values.dimensions),
    ...(values.color !== undefined ? { color: text(values.color) } : {}),
  };
}
