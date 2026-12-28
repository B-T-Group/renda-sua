import { capturePostHogEvent } from '../services/posthog';
export interface CartAnalyticsLine {
  inventoryItemId: string;
  variantId?: string;
  quantity: number;
  businessId: string;
  businessLocationId: string;
  sellerCountry?: string;
  itemData: {
    price: number;
    currency: string;
    contentCategory?: string;
    discountedPrice?: number;
    hasActiveDeal?: boolean;
    originalPrice?: number;
  };
}

export type CartAddSource =
  | 'add_to_cart'
  | 'cart_quantity'
  | 'bulk'
  | 'reorder'
  | 'assistant';

export function cartAnalyticsProperties(
  line: CartAnalyticsLine,
  addedQuantity: number,
  cartItemCount: number,
  source: CartAddSource
): Record<string, unknown> {
  const d = line.itemData;
  const unitPrice =
    d.hasActiveDeal &&
    typeof d.originalPrice === 'number' &&
    typeof d.discountedPrice === 'number'
      ? d.discountedPrice
      : Number(d.price) || 0;
  return {
    inventory_item_id: line.inventoryItemId,
    variant_id: line.variantId ?? null,
    business_id: line.businessId,
    business_location_id: line.businessLocationId,
    quantity: addedQuantity,
    unit_price: unitPrice,
    value: Math.round(unitPrice * addedQuantity * 100) / 100,
    currency: d.currency,
    category: d.contentCategory ?? null,
    country_code: line.sellerCountry ?? null,
    cart_item_count: cartItemCount,
    add_source: source,
  };
}

export function cartCount(lines: ReadonlyArray<{ quantity: number }>): number {
  return lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
}

export function trackAddToCart(
  line: CartAnalyticsLine,
  addedQuantity: number,
  cart: ReadonlyArray<{ quantity: number }>,
  source: CartAddSource = 'add_to_cart'
): void {
  try {
    if (!(addedQuantity > 0)) return;
    capturePostHogEvent(
      'add_to_cart',
      cartAnalyticsProperties(line, addedQuantity, cartCount(cart), source)
    );
  } catch {
    // Analytics must never interrupt adding to the cart.
  }
}
