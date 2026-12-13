/**
 * Amounts a business may see for an order (Samuel, 2026-12-13): never the client's
 * service fee, and never the delivery fee (the business does not receive it).
 *
 * - Legacy orders (pricing_version < 2): the item subtotal.
 * - Net-priced orders (pricing_version 2): the business's own item price
 *   (merchant_items_subtotal), not the buyer item subtotal that includes commission.
 */
export interface BusinessAmountOrderLike {
  pricing_version?: number | string | null;
  merchant_items_subtotal?: number | string | null;
  subtotal?: number | string | null;
  order_items?: Array<{
    total_price?: number | string | null;
    unit_price?: number | string | null;
    merchant_unit_price?: number | string | null;
    quantity?: number | string | null;
  }> | null;
}

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isNetPricedOrder(order: BusinessAmountOrderLike): boolean {
  return (finite(order.pricing_version) ?? 1) >= 2;
}

/** Item amount the business sees for the order (no service fee, no delivery fee). */
export function businessOrderItemsAmount(order: BusinessAmountOrderLike): number {
  const net = isNetPricedOrder(order);
  if (net) {
    const merchant = finite(order.merchant_items_subtotal);
    if (merchant != null && merchant > 0) return round2(merchant);
  }
  const subtotal = finite(order.subtotal);
  if (!net && subtotal != null && subtotal > 0) return round2(subtotal);
  const lines = order.order_items ?? [];
  if (lines.length > 0) {
    const sum = lines.reduce((acc, line) => {
      const qty = finite(line.quantity) ?? 0;
      const own = net ? finite(line.merchant_unit_price) : null;
      if (own != null) return acc + own * (qty || 1);
      const total = finite(line.total_price);
      if (total != null) return acc + total;
      return acc + (finite(line.unit_price) ?? 0) * qty;
    }, 0);
    if (sum > 0) return round2(sum);
  }
  // Last resort (payload without item amounts): the subtotal, never total_amount.
  if (subtotal != null && subtotal > 0) return round2(subtotal);
  return 0;
}

/**
 * True when the payload carries enough to compute the business amount.
 * Incoming-order alerts and failed-delivery rows only get subtotal /
 * merchant_items_subtotal once the backend PR lands.
 */
export function hasBusinessOrderItemsAmount(order: BusinessAmountOrderLike): boolean {
  return businessOrderItemsAmount(order) > 0;
}
