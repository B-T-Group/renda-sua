import type { CatalogInventoryItem } from '../types/inventoryCatalog';
import {
  effectiveVariantUnitPrice,
  unitPriceWithListingDeal,
} from '../types/business/itemVariant';
import { isShopperBaseVariantId } from './shopperVariantSelection';

/**
 * Store pickup / eat-in prices (order-type commissions: pickup pays a lower commission).
 *
 * The inventory API sends client_pickup_price, client_pickup_original_price,
 * client_pickup_discounted_price, and client_pickup_price on variant overrides and catalog
 * variants, next to the delivery buyer prices that applyBuyerPrices already swapped into
 * selling_price / original_price / discounted_price / price. These helpers price a selection
 * at pickup with exactly the same rules as the delivery price (options, overrides, deals), by
 * pricing a copy of the row whose prices are the pickup ones. Display only: checkout uses the
 * server preflight.
 */

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

type Row = Record<string, unknown>;

/** The row priced at pickup, or null when the API sent no pickup price. */
export function pickupCatalogItem(item: CatalogInventoryItem): CatalogInventoryItem | null {
  const row = item as unknown as Row;
  const base = finite(row.client_pickup_price);
  if (base === null) return null;
  const original = finite(row.client_pickup_original_price);
  const discounted = finite(row.client_pickup_discounted_price);
  return {
    ...item,
    selling_price: base,
    ...(original !== null ? { original_price: original } : {}),
    ...(discounted !== null ? { discounted_price: discounted } : {}),
    variant_price_overrides: item.variant_price_overrides?.map((o) => {
      const p = finite((o as unknown as Row).client_pickup_price);
      return p === null ? o : { ...o, selling_price: p };
    }),
    item: {
      ...item.item,
      item_variants: item.item.item_variants?.map((v) => {
        const p = finite((v as unknown as Row).client_pickup_price);
        return p === null ? v : { ...v, price: p };
      }),
    },
  };
}

/** Unit price of a selection (base when null) on an already-priced row, deal applied. */
export function unitPriceForSelection(
  item: CatalogInventoryItem,
  variantId: string | null | undefined
): number {
  if (!variantId || isShopperBaseVariantId(variantId)) {
    return unitPriceWithListingDeal(
      item.selling_price,
      item.selling_price,
      item.hasActiveDeal,
      item.original_price,
      item.discounted_price
    ).unit;
  }
  const variant = item.item.item_variants?.find((c) => c.id === variantId);
  const override = item.variant_price_overrides?.find((c) => c.item_variant_id === variantId);
  return unitPriceWithListingDeal(
    effectiveVariantUnitPrice(variant, item.selling_price, override),
    item.selling_price,
    item.hasActiveDeal,
    item.original_price,
    item.discounted_price
  ).unit;
}

/** Pickup unit price of a selection, or null when the row has no pickup price. */
export function catalogPickupUnitPrice(
  item: CatalogInventoryItem,
  variantId: string | null | undefined
): number | null {
  const pickup = pickupCatalogItem(item);
  return pickup ? unitPriceForSelection(pickup, variantId) : null;
}

/** Lowest pickup price across the base and the given options ("From X" before a pick). */
export function catalogPickupFromPrice(
  item: CatalogInventoryItem,
  variantIds: string[]
): number | null {
  const pickup = pickupCatalogItem(item);
  if (!pickup) return null;
  return Math.min(
    pickup.selling_price,
    ...variantIds.map((id) => unitPriceForSelection(pickup, id))
  );
}

/** True when the item can be picked up (or eaten in) at the store. */
export function itemOffersPickup(item: CatalogInventoryItem): boolean {
  return item.item?.pay_at_pickup_enabled === true;
}

/** A store that only does pickup / eat-in (never delivery), from its fulfilment summary. */
export function isPickupOnlyFulfillment(
  fulfillment: { delivery: boolean; pickup: boolean; eat_in: boolean } | null | undefined
): boolean {
  return Boolean(fulfillment && !fulfillment.delivery && (fulfillment.pickup || fulfillment.eat_in));
}

/**
 * Item page of a pickup-only store: the row priced at pickup, so the main price, the deal
 * strike-through, the "From" price, the sticky bar and the cart line all show the pickup buyer
 * price with no "with pickup" line. Unchanged when the store delivers, the item can't be picked
 * up, the store summary is unknown (older backend), or the API sent no pickup price. During the
 * 0 % launch promo the pickup and delivery prices are equal, so nothing visibly changes.
 */
export function itemForPickupOnlyStore<T extends CatalogInventoryItem | null>(item: T): T {
  if (!item || !itemOffersPickup(item) || !isPickupOnlyFulfillment(item.store_fulfillment)) {
    return item;
  }
  return (pickupCatalogItem(item) ?? item) as T;
}

/**
 * The pickup price worth showing beside the delivery price: only when the item offers pickup
 * and the pickup price is lower (never during the launch promo, where both are the same).
 */
export function pickupPriceToShow(
  deliveryPrice: number,
  pickupPrice: number | null,
  offersPickup: boolean
): number | null {
  if (!offersPickup || pickupPrice == null) return null;
  return pickupPrice < deliveryPrice ? pickupPrice : null;
}

/** Cart line price for the chosen fulfillment (pickup price when known, else delivery). */
export function cartLineUnitPrice(
  line: { itemData: { price: number; pickupPrice?: number } },
  fulfillment: string
): number {
  if (fulfillment === 'pickup' && typeof line.itemData.pickupPrice === 'number') {
    return line.itemData.pickupPrice;
  }
  return line.itemData.price;
}

/**
 * Checkout item subtotal for the chosen fulfillment. Pickup uses the server preflight group
 * subtotals when they are loaded (what the order will charge), else the cart's pickup prices.
 */
export function checkoutItemsSubtotal(params: {
  lines: Array<{ quantity: number; itemData: { price: number; pickupPrice?: number } }>;
  fulfillment: string;
  preflightGroupSubtotals?: Array<number | null | undefined> | null;
}): number {
  const { lines, fulfillment, preflightGroupSubtotals } = params;
  if (fulfillment === 'pickup' && preflightGroupSubtotals && preflightGroupSubtotals.length > 0) {
    const values = preflightGroupSubtotals.map((v) => finite(v));
    if (values.every((v) => v !== null)) {
      return (values as number[]).reduce((s, v) => s + v, 0);
    }
  }
  return lines.reduce((s, l) => s + cartLineUnitPrice(l, fulfillment) * l.quantity, 0);
}

/**
 * Single-item (buy-now) checkout price for the chosen fulfillment, like the cart checkout:
 * pickup / eat-in uses the server preflight group subtotal once loaded (what the order will
 * charge), else the item's pickup buyer price times the quantity. Delivery and shipping keep
 * the delivery price. Display only. During the 0 % launch promo pickup equals delivery.
 */
export function singleCheckoutLineSubtotal(params: {
  item: CatalogInventoryItem;
  variantId: string | null | undefined;
  quantity: number;
  deliveryUnitPrice: number;
  fulfillment: string;
  preflightGroupSubtotal?: number | null;
}): number {
  const { item, variantId, quantity, deliveryUnitPrice, fulfillment, preflightGroupSubtotal } =
    params;
  const deliverySubtotal = deliveryUnitPrice * quantity;
  if (fulfillment !== 'pickup') return deliverySubtotal;
  const server = finite(preflightGroupSubtotal);
  if (server !== null) return server;
  const pickup = catalogPickupUnitPrice(item, variantId);
  return pickup !== null ? pickup * quantity : deliverySubtotal;
}

/** Unit price shown for a line subtotal (rounded to cents for currencies with decimals). */
export function unitPriceFromLineSubtotal(lineSubtotal: number, quantity: number): number {
  if (!(quantity > 0)) return lineSubtotal;
  return Math.round((lineSubtotal / quantity) * 100) / 100;
}
