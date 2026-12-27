/**
 * Price & options and Stock by location editors: drafts, checks and save plans.
 *
 * How the backend stores it (verified on DEV, 2026-12-04):
 * - each location has one parent row (item_variant_id null). Its selling_price is what
 *   customers pay at that location for the base ("Default") option, and its quantity is
 *   the Default option's stock;
 * - each option has its own row per location (its own stock);
 * - an option's price is, in order: the location override, the option price, the
 *   location's Default price. item.price is only the starting price for new locations.
 *
 * Samuel (2026-12-04): changing the Default price updates every location's Default price.
 */

export type PlanRow = {
  id: string;
  business_location_id?: string | null;
  business_location?: {
    id?: string;
    name?: string | null;
    is_restaurant?: boolean | null;
    commission_pricing_mode?: 'added_to_price' | 'included_in_price' | null;
  } | null;
  item_variant_id?: string | null;
  quantity?: number | null;
  reserved_quantity?: number | null;
  reorder_point?: number | null;
  selling_price?: number | null;
  is_active?: boolean | null;
  variant_price_overrides?: Array<{ item_variant_id?: string | null; selling_price?: number | null }> | null;
};

export type PlanVariant = {
  id: string;
  name?: string | null;
  price?: number | null;
  is_active?: boolean | null;
  sort_order?: number | null;
};

export type PlanItem = {
  price?: number | null;
  item_variants?: PlanVariant[] | null;
  business_inventories?: PlanRow[] | null;
};

const DEFAULT_LOW_THRESHOLD = 5;

export function planVariants(item: PlanItem): PlanVariant[] {
  return [...(item.item_variants ?? [])]
    .filter((v) => v.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

function locationId(row: PlanRow): string {
  return row.business_location_id ?? row.business_location?.id ?? '';
}

function byLocation(item: PlanItem): Array<{ id: string; name: string; rows: PlanRow[] }> {
  const map = new Map<string, PlanRow[]>();
  for (const row of item.business_inventories ?? []) {
    const id = locationId(row);
    if (!id) continue;
    map.set(id, [...(map.get(id) ?? []), row]);
  }
  return [...map.entries()]
    .map(([id, rows]) => ({
      id,
      rows,
      name: rows.find((r) => r.business_location?.name)?.business_location?.name ?? '',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function fmt(value: number | null | undefined): string {
  return value == null || !Number.isFinite(Number(value)) ? '' : String(Number(value));
}

/** '' → null (not set); a valid amount → number; anything else → NaN. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (clean === '') return null;
  if (!/^\d+(\.\d+)?$/.test(clean)) return Number.NaN;
  return Number(clean);
}

function sameAmount(a: number | null, b: number | null | undefined): boolean {
  return a === (b == null ? null : Number(b));
}

// ---------------------------------------------------------------- Price

export type LocationPriceDraft = {
  locationId: string;
  locationName: string;
  commissionPricingMode?: 'added_to_price' | 'included_in_price' | null;
  /** Parent row: holds the location's Default price and the option overrides. */
  inventoryId: string;
  base: string;
  /** variantId → override ('' = use the option price). */
  overrides: Record<string, string>;
};

export type PriceDraft = {
  base: string;
  /** variantId → option price ('' = same as Default). */
  options: Record<string, string>;
  locations: LocationPriceDraft[];
};

export function priceDraftFrom(item: PlanItem): PriceDraft {
  const variants = planVariants(item);
  const locations: LocationPriceDraft[] = [];
  for (const loc of byLocation(item)) {
    const parent = loc.rows.find((r) => !r.item_variant_id);
    if (!parent) continue;
    const overrides: Record<string, string> = {};
    for (const v of variants) {
      const found = parent.variant_price_overrides?.find((o) => o.item_variant_id === v.id);
      overrides[v.id] = fmt(found?.selling_price);
    }
    locations.push({
      locationId: loc.id,
      locationName: loc.name,
      commissionPricingMode:
        loc.rows.find((r) => r.business_location?.commission_pricing_mode)
          ?.business_location?.commission_pricing_mode ?? null,
      inventoryId: parent.id,
      base: fmt(parent.selling_price ?? item.price),
      overrides,
    });
  }
  return {
    base: fmt(item.price),
    options: Object.fromEntries(variants.map((v) => [v.id, fmt(v.price)])),
    locations,
  };
}

/** New Default price; every location's Default price follows it. */
export function setBasePrice(draft: PriceDraft, value: string): PriceDraft {
  return { ...draft, base: value, locations: draft.locations.map((l) => ({ ...l, base: value })) };
}

export function setOptionPrice(draft: PriceDraft, variantId: string, value: string): PriceDraft {
  return { ...draft, options: { ...draft.options, [variantId]: value } };
}

export function setLocationBase(draft: PriceDraft, locId: string, value: string): PriceDraft {
  return {
    ...draft,
    locations: draft.locations.map((l) => (l.locationId === locId ? { ...l, base: value } : l)),
  };
}

export function setLocationOverride(draft: PriceDraft, locId: string, variantId: string, value: string): PriceDraft {
  return {
    ...draft,
    locations: draft.locations.map((l) =>
      l.locationId === locId ? { ...l, overrides: { ...l.overrides, [variantId]: value } } : l
    ),
  };
}

/** Locations whose prices differ from the Default/option prices (shown open). */
export function locationHasOwnPrices(draft: PriceDraft, loc: LocationPriceDraft): boolean {
  if (parseAmount(loc.base) !== parseAmount(draft.base)) return true;
  return Object.values(loc.overrides).some((v) => v.trim() !== '');
}

/** Price a customer pays for an option at a location, from the draft (null for Default). */
export function effectivePrice(draft: PriceDraft, loc: LocationPriceDraft, variantId: string | null): number | null {
  const base = parseAmount(loc.base);
  if (!variantId) return base;
  const override = parseAmount(loc.overrides[variantId] ?? '');
  if (override != null && !Number.isNaN(override)) return override;
  const option = parseAmount(draft.options[variantId] ?? '');
  if (option != null && !Number.isNaN(option)) return option;
  return base;
}

export type PriceField =
  | { kind: 'base' }
  | { kind: 'option'; variantId: string }
  | { kind: 'location'; locationId: string }
  | { kind: 'override'; locationId: string; variantId: string };

export type PriceIssue = { field: PriceField; problem: 'required' | 'invalid' };

function requiredPrice(text: string): PriceIssue['problem'] | null {
  const n = parseAmount(text);
  if (n == null) return 'required';
  if (Number.isNaN(n) || n <= 0) return 'invalid';
  return null;
}

function optionalPrice(text: string): PriceIssue['problem'] | null {
  const n = parseAmount(text);
  if (n == null) return null;
  if (Number.isNaN(n) || n <= 0) return 'invalid';
  return null;
}

export function priceIssues(draft: PriceDraft): PriceIssue[] {
  const issues: PriceIssue[] = [];
  const base = requiredPrice(draft.base);
  if (base) issues.push({ field: { kind: 'base' }, problem: base });
  for (const [variantId, text] of Object.entries(draft.options)) {
    const p = optionalPrice(text);
    if (p) issues.push({ field: { kind: 'option', variantId }, problem: p });
  }
  for (const loc of draft.locations) {
    const p = requiredPrice(loc.base);
    if (p) issues.push({ field: { kind: 'location', locationId: loc.locationId }, problem: p });
    for (const [variantId, text] of Object.entries(loc.overrides)) {
      const o = optionalPrice(text);
      if (o) issues.push({ field: { kind: 'override', locationId: loc.locationId, variantId }, problem: o });
    }
  }
  return issues;
}

export function priceIssueFor(issues: PriceIssue[], field: PriceField): PriceIssue['problem'] | null {
  const key = JSON.stringify(field);
  return issues.find((i) => JSON.stringify(i.field) === key)?.problem ?? null;
}

export type PriceOp =
  | { kind: 'item'; price: number }
  | { kind: 'option'; variantId: string; price: number | null }
  | { kind: 'location'; inventoryId: string; sellingPrice: number }
  | { kind: 'overrides'; inventoryId: string; overrides: Array<{ item_variant_id: string; selling_price: number | null }> };

/** Only what changed. Never touches unit_cost. Call after priceIssues() is empty. */
export function planPriceSave(item: PlanItem, draft: PriceDraft): PriceOp[] {
  const ops: PriceOp[] = [];
  const base = parseAmount(draft.base);
  if (base != null && !sameAmount(base, item.price)) ops.push({ kind: 'item', price: base });
  for (const v of planVariants(item)) {
    const next = parseAmount(draft.options[v.id] ?? '');
    if (!sameAmount(next, v.price)) ops.push({ kind: 'option', variantId: v.id, price: next });
  }
  const rows = new Map((item.business_inventories ?? []).map((r) => [r.id, r]));
  for (const loc of draft.locations) {
    const row = rows.get(loc.inventoryId);
    const next = parseAmount(loc.base);
    if (next != null && !sameAmount(next, row?.selling_price)) {
      ops.push({ kind: 'location', inventoryId: loc.inventoryId, sellingPrice: next });
    }
    const changed: Array<{ item_variant_id: string; selling_price: number | null }> = [];
    for (const [variantId, text] of Object.entries(loc.overrides)) {
      const current = row?.variant_price_overrides?.find((o) => o.item_variant_id === variantId)?.selling_price;
      const value = parseAmount(text);
      if (!sameAmount(value, current)) changed.push({ item_variant_id: variantId, selling_price: value });
    }
    if (changed.length) ops.push({ kind: 'overrides', inventoryId: loc.inventoryId, overrides: changed });
  }
  return ops;
}

// ---------------------------------------------------------------- Stock

export type StockLine = {
  /** null when this option has no stock row at the location yet. */
  rowId: string | null;
  /** null for the Default option. */
  variantId: string | null;
  name: string | null;
  quantity: string;
  reserved: number;
  reorderPoint: number;
};

export type LocationStockDraft = {
  locationId: string;
  locationName: string;
  parentId: string | null;
  active: boolean;
  lines: StockLine[];
  /** All row ids at the location (options first, parent last), for removal. */
  rowIds: string[];
};

function line(row: PlanRow | undefined, variant: PlanVariant | null): StockLine {
  return {
    rowId: row?.id ?? null,
    variantId: variant?.id ?? null,
    name: variant?.name ?? null,
    quantity: row ? String(Number(row.quantity ?? 0)) : '',
    reserved: Number(row?.reserved_quantity ?? 0),
    reorderPoint: Number(row?.reorder_point ?? DEFAULT_LOW_THRESHOLD),
  };
}

export function stockDraftFrom(item: PlanItem): LocationStockDraft[] {
  const variants = planVariants(item);
  return byLocation(item).map((loc) => {
    const parent = loc.rows.find((r) => !r.item_variant_id);
    const lines = [
      line(parent, null),
      ...variants.map((v) => line(loc.rows.find((r) => r.item_variant_id === v.id), v)),
    ];
    const shown = variants.length ? loc.rows : parent ? [parent] : [];
    return {
      locationId: loc.id,
      locationName: loc.name,
      parentId: parent?.id ?? null,
      active: shown.some((r) => r.is_active !== false),
      lines,
      rowIds: [
        ...loc.rows.filter((r) => r.item_variant_id).map((r) => r.id),
        ...(parent ? [parent.id] : []),
      ],
    };
  });
}

export function parseCount(text: string): number {
  const clean = text.trim();
  return /^\d+$/.test(clean) ? Number(clean) : Number.NaN;
}

export function lineAvailable(l: StockLine): number {
  const q = parseCount(l.quantity);
  return Number.isNaN(q) ? 0 : Math.max(0, q - l.reserved);
}

export function lineIsLow(l: StockLine): boolean {
  if (!l.rowId) return false;
  const available = lineAvailable(l);
  return available > 0 && available <= l.reorderPoint;
}

export function lineIsOut(l: StockLine): boolean {
  return l.rowId != null && !Number.isNaN(parseCount(l.quantity)) && lineAvailable(l) === 0;
}

export function stepQuantity(text: string, delta: number): string {
  const q = parseCount(text);
  return String(Math.max(0, (Number.isNaN(q) ? 0 : q) + delta));
}

export function setLineQuantity(draft: LocationStockDraft[], locId: string, rowId: string, value: string): LocationStockDraft[] {
  return draft.map((loc) =>
    loc.locationId !== locId
      ? loc
      : { ...loc, lines: loc.lines.map((l) => (l.rowId === rowId ? { ...l, quantity: value } : l)) }
  );
}

export function setLocationActive(draft: LocationStockDraft[], locId: string, active: boolean): LocationStockDraft[] {
  return draft.map((loc) => (loc.locationId === locId ? { ...loc, active } : loc));
}

export type StockIssue = { rowId: string; problem: 'invalid' | 'belowReserved' };

export function stockIssues(draft: LocationStockDraft[]): StockIssue[] {
  const issues: StockIssue[] = [];
  for (const loc of draft) {
    for (const l of loc.lines) {
      if (!l.rowId) continue;
      const q = parseCount(l.quantity);
      if (Number.isNaN(q)) issues.push({ rowId: l.rowId, problem: 'invalid' });
      else if (q < l.reserved) issues.push({ rowId: l.rowId, problem: 'belowReserved' });
    }
  }
  return issues;
}

export type StockOp = { inventoryId: string; patch: { quantity?: number; is_active?: boolean } };

/** Only changed rows. The on/off switch applies to every row at the location. */
export function planStockSave(item: PlanItem, draft: LocationStockDraft[]): StockOp[] {
  const rows = new Map((item.business_inventories ?? []).map((r) => [r.id, r]));
  const ops: StockOp[] = [];
  for (const loc of draft) {
    for (const l of loc.lines) {
      if (!l.rowId) continue;
      const row = rows.get(l.rowId);
      if (!row) continue;
      const patch: StockOp['patch'] = {};
      const q = parseCount(l.quantity);
      if (!Number.isNaN(q) && q !== Number(row.quantity ?? 0)) patch.quantity = q;
      if (loc.active !== (row.is_active !== false)) patch.is_active = loc.active;
      if (Object.keys(patch).length) ops.push({ inventoryId: l.rowId, patch });
    }
  }
  return ops;
}

export type StockDraftTotals = { available: number; reserved: number; lowCount: number; outCount: number };

export function locationStockTotals(loc: LocationStockDraft): StockDraftTotals {
  const lines = loc.lines.filter((l) => l.rowId);
  return {
    available: lines.reduce((n, l) => n + lineAvailable(l), 0),
    reserved: lines.reduce((n, l) => n + l.reserved, 0),
    lowCount: lines.filter(lineIsLow).length,
    outCount: lines.filter(lineIsOut).length,
  };
}
