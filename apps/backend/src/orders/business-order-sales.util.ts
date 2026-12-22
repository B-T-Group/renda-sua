import {
  businessOrderItemsAmount,
  isNetPricedOrder,
} from './business-order-amount.util';

export interface SalesImageLike {
  image_url?: string | null;
  display_url?: string | null;
  image_type?: string | null;
}

export interface SalesLineLike {
  id?: string | null;
  item_id?: string | null;
  item_variant_id?: string | null;
  item_name?: string | null;
  variant_name?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  total_price?: number | string | null;
  merchant_unit_price?: number | string | null;
  variant_snapshot?: { image_url?: string | null } | null;
  item?: { item_images?: SalesImageLike[] | null } | null;
}

export interface SalesOrderLike {
  id: string;
  order_number?: string | null;
  created_at?: string;
  current_status?: string | null;
  currency?: string | null;
  business_id?: string | null;
  business_location_id?: string | null;
  pricing_version?: number | string | null;
  subtotal?: number | string | null;
  merchant_items_subtotal?: number | string | null;
  item_tax_amount?: number | string | null;
  fulfillment_method?: string | null;
  fulfillment_timing?: string | null;
  payment_timing?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  reconciliation_status?: string | null;
  eat_in?: boolean | null;
  table_label?: string | null;
  is_cooked_food_pickup?: boolean | null;
  client?: {
    user?: { first_name?: string | null; last_name?: string | null } | null;
  } | null;
  business_location?: { id: string; name?: string | null } | null;
  order_items?: SalesLineLike[] | null;
  [key: string]: unknown;
}

export interface BusinessSalesOrderRow {
  id: string;
  order_number: string | null;
  created_at: string;
  current_status: string | null;
  currency: string | null;
  business_id: string | null;
  business_location_id: string | null;
  business_location: { id: string; name: string | null } | null;
  client_name: string | null;
  fulfillment_method: string | null;
  fulfillment_timing: string | null;
  payment_timing: string | null;
  payment_status: string | null;
  payment_method: string | null;
  reconciliation_status: string | null;
  eat_in: boolean | null;
  table_label: string | null;
  is_cooked_food_pickup: boolean | null;
  pricing_version: number;
  /** What the business sees for the items (never the service fee or commission). */
  merchant_amount: number;
  /** Item tax owed to the business, separate from merchant_amount. */
  item_tax_amount: number;
  item_count: number;
  items: Array<{
    id: string | null;
    item_id: string | null;
    item_variant_id: string | null;
    item_name: string | null;
    variant_name: string | null;
    quantity: number;
    thumbnail_url: string | null;
  }>;
}

export interface BusinessSalesItemRow {
  item_id: string | null;
  item_variant_id: string | null;
  item_name: string;
  variant_name: string | null;
  thumbnail_url: string | null;
  quantity_sold: number;
  order_count: number;
  merchant_revenue: number;
  currency: string | null;
}

export interface BusinessSalesSummary {
  order_count: number;
  total_items_sold: number;
  merchant_revenue: number;
  item_tax_total: number;
}

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Thumbnail the list rows use: variant image, else main image display_url, else image_url. */
export function salesLineThumbnail(line: SalesLineLike): string | null {
  const snap = line.variant_snapshot?.image_url?.trim();
  if (snap) return snap;
  const imgs = line.item?.item_images ?? [];
  if (!imgs.length) return null;
  const best = imgs.find((i) => i.image_type === 'main') ?? imgs[0];
  return (best?.display_url ?? best?.image_url)?.trim() || null;
}

/**
 * Item amount the business sees for the order, matching Home's salesToday:
 * net-priced orders use merchant_items_subtotal (falling back to the line sum),
 * legacy orders use subtotal. Never the service fee, commission or delivery fee.
 */
export function salesOrderMerchantAmount(order: SalesOrderLike): number {
  return businessOrderItemsAmount(order);
}

/**
 * Revenue of one line at the business's own price.
 * - Net-priced order: merchant_unit_price * quantity. If the line has no
 *   merchant_unit_price, the buyer price is scaled by the order's
 *   merchant / buyer subtotal ratio, so commission is never counted.
 * - Legacy order: total_price (unit_price * quantity when missing).
 */
export function salesLineMerchantRevenue(
  order: SalesOrderLike,
  line: SalesLineLike
): number {
  const qty = finite(line.quantity) ?? 0;
  if (isNetPricedOrder(order)) {
    const own = finite(line.merchant_unit_price);
    if (own != null) return round2(own * qty);
    const buyerLine =
      finite(line.total_price) ?? (finite(line.unit_price) ?? 0) * qty;
    const buyerSubtotal = finite(order.subtotal) ?? 0;
    const merchant = finite(order.merchant_items_subtotal);
    if (merchant != null && buyerSubtotal > 0) {
      return round2(buyerLine * (merchant / buyerSubtotal));
    }
    return 0;
  }
  const total = finite(line.total_price);
  if (total != null) return round2(total);
  return round2((finite(line.unit_price) ?? 0) * qty);
}

function clientName(order: SalesOrderLike): string | null {
  const u = order.client?.user;
  const name = [u?.first_name, u?.last_name]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(' ');
  return name || null;
}

export function toSalesOrderRow(order: SalesOrderLike): BusinessSalesOrderRow {
  const lines = order.order_items ?? [];
  return {
    id: order.id,
    order_number: order.order_number ?? null,
    created_at: order.created_at ?? '',
    current_status: order.current_status ?? null,
    currency: order.currency ?? null,
    business_id: order.business_id ?? null,
    business_location_id: order.business_location_id ?? null,
    business_location: order.business_location
      ? {
          id: order.business_location.id,
          name: order.business_location.name ?? null,
        }
      : null,
    client_name: clientName(order),
    fulfillment_method: order.fulfillment_method ?? null,
    fulfillment_timing: order.fulfillment_timing ?? null,
    payment_timing: order.payment_timing ?? null,
    payment_status: order.payment_status ?? null,
    payment_method: order.payment_method ?? null,
    reconciliation_status: order.reconciliation_status ?? null,
    eat_in: order.eat_in ?? null,
    table_label: order.table_label ?? null,
    is_cooked_food_pickup: order.is_cooked_food_pickup ?? null,
    pricing_version: finite(order.pricing_version) ?? 1,
    merchant_amount: salesOrderMerchantAmount(order),
    item_tax_amount: round2(finite(order.item_tax_amount) ?? 0),
    item_count: lines.reduce((s, l) => s + (finite(l.quantity) ?? 0), 0),
    items: lines.map((l) => ({
      id: l.id ?? null,
      item_id: l.item_id ?? null,
      item_variant_id: l.item_variant_id ?? null,
      item_name: l.item_name ?? null,
      variant_name: l.variant_name ?? null,
      quantity: finite(l.quantity) ?? 0,
      thumbnail_url: salesLineThumbnail(l),
    })),
  };
}

function itemKey(line: SalesLineLike): string {
  if (line.item_id) return `${line.item_id}|${line.item_variant_id ?? ''}`;
  return `name:${(line.item_name ?? '').trim().toLowerCase()}|${(
    line.variant_name ?? ''
  )
    .trim()
    .toLowerCase()}`;
}

/** Per item + variant sales, sorted by merchant revenue then quantity, both desc. */
export function groupSalesByItem(
  orders: SalesOrderLike[],
  currency: string | null
): BusinessSalesItemRow[] {
  const groups = new Map<
    string,
    BusinessSalesItemRow & { orders: Set<string> }
  >();
  for (const order of orders) {
    for (const line of order.order_items ?? []) {
      const key = itemKey(line);
      let g = groups.get(key);
      if (!g) {
        g = {
          item_id: line.item_id ?? null,
          item_variant_id: line.item_variant_id ?? null,
          item_name: line.item_name?.trim() || 'Item',
          variant_name: line.variant_name?.trim() || null,
          thumbnail_url: salesLineThumbnail(line),
          quantity_sold: 0,
          order_count: 0,
          merchant_revenue: 0,
          currency: order.currency ?? currency,
          orders: new Set<string>(),
        };
        groups.set(key, g);
      }
      if (!g.thumbnail_url) g.thumbnail_url = salesLineThumbnail(line);
      g.quantity_sold += finite(line.quantity) ?? 0;
      g.merchant_revenue += salesLineMerchantRevenue(order, line);
      g.orders.add(order.id);
    }
  }
  return [...groups.values()]
    .map(({ orders: ids, ...g }) => ({
      ...g,
      order_count: ids.size,
      merchant_revenue: round2(g.merchant_revenue),
    }))
    .sort(
      (a, b) =>
        b.merchant_revenue - a.merchant_revenue ||
        b.quantity_sold - a.quantity_sold ||
        a.item_name.localeCompare(b.item_name)
    );
}

export function summarizeSales(orders: SalesOrderLike[]): BusinessSalesSummary {
  let items = 0;
  let revenue = 0;
  let tax = 0;
  for (const o of orders) {
    revenue += salesOrderMerchantAmount(o);
    tax += finite(o.item_tax_amount) ?? 0;
    for (const l of o.order_items ?? []) items += finite(l.quantity) ?? 0;
  }
  return {
    order_count: orders.length,
    total_items_sold: items,
    merchant_revenue: round2(revenue),
    item_tax_total: round2(tax),
  };
}

/** Most common order currency, else the fallback. */
export function pickSalesCurrency(
  orders: Array<{ currency?: string | null }>,
  fallback: string | null
): string | null {
  const counts = new Map<string, number>();
  for (const o of orders) {
    if (o.currency) counts.set(o.currency, (counts.get(o.currency) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestN = 0;
  for (const [c, n] of counts) {
    if (n > bestN) {
      best = c;
      bestN = n;
    }
  }
  return best ?? fallback;
}
