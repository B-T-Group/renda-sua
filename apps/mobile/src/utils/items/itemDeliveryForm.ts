import type { BusinessCatalogItem, UpdateBusinessItemPayload } from '../../types/business/items';
import { isFoodCategoryName } from '../foodAvailability';
import { parseShippingPrice } from '../itemFulfillment';

/** Everything the Delivery & payment editor owns, as the user types it. */
export type DeliveryValues = {
  pickup: boolean;
  shipping: boolean;
  shippingPrice: string;
  payAtDelivery: boolean;
  deposit: boolean;
  depositPercent: string;
  minQty: string;
  maxQty: string;
  fragile: boolean;
  perishable: boolean;
  specialHandling: boolean;
  taxCodeId: string | null;
};

export type DeliveryContext = {
  /** Cooked food (flag or legacy Food category): no deposit, min quantity is always 1. */
  isFood: boolean;
  /** Stripe countries pay online: no pay at delivery, tax category shown. */
  isStripeRail: boolean;
  currency: string;
};

export type DeliveryError = 'shippingPrice' | 'depositPercent' | 'minQty' | 'maxQty';

export function deliveryContext(
  item: Pick<BusinessCatalogItem, 'is_cooked_food' | 'item_sub_category' | 'currency'>,
  isStripeRail: boolean
): DeliveryContext {
  return {
    isFood: item.is_cooked_food === true || isFoodCategoryName(item.item_sub_category?.item_category?.name),
    isStripeRail,
    currency: item.currency || 'XAF',
  };
}

export function deliveryValuesFromItem(item: BusinessCatalogItem): DeliveryValues {
  return {
    pickup: item.pay_at_pickup_enabled === true,
    shipping: item.shipping_enabled === true,
    shippingPrice: item.shipping_price != null ? String(item.shipping_price) : '',
    payAtDelivery: item.pay_on_delivery_enabled === true,
    deposit: item.initial_deposit_enabled === true,
    depositPercent: item.initial_deposit_percent != null ? String(item.initial_deposit_percent) : '',
    minQty: String(item.min_order_quantity ?? 1),
    maxQty: item.max_order_quantity != null ? String(item.max_order_quantity) : '',
    fragile: item.is_fragile === true,
    perishable: item.is_perishable === true,
    specialHandling: item.requires_special_handling === true,
    taxCodeId: item.stripe_tax_code_id ?? null,
  };
}

function wholeNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number.parseInt(trimmed, 10);
}

/** Every field to fix, in screen order. Empty when the values can be saved. */
export function deliveryErrors(values: DeliveryValues, ctx: DeliveryContext): DeliveryError[] {
  const errors: DeliveryError[] = [];
  if (values.shipping && parseShippingPrice(values.shippingPrice) == null) errors.push('shippingPrice');
  if (!ctx.isFood && values.deposit) {
    const percent = wholeNumber(values.depositPercent);
    if (percent == null || percent < 1 || percent > 25) errors.push('depositPercent');
  }
  const min = ctx.isFood ? 1 : wholeNumber(values.minQty);
  if (min == null || min < 1) errors.push('minQty');
  if (values.maxQty.trim()) {
    const max = wholeNumber(values.maxQty);
    if (max == null || (min != null && max < min) || max < 1) errors.push('maxQty');
  }
  return errors;
}

/**
 * The PATCH body. Only this editor's fields, so saving never resets another section.
 * Call after deliveryErrors() came back empty.
 */
export function buildDeliveryPayload(values: DeliveryValues, ctx: DeliveryContext): UpdateBusinessItemPayload {
  const depositOn = !ctx.isFood && values.deposit;
  const payload: UpdateBusinessItemPayload = {
    pay_at_pickup_enabled: values.pickup,
    shipping_enabled: values.shipping,
    initial_deposit_enabled: depositOn,
    initial_deposit_percent: depositOn ? wholeNumber(values.depositPercent) : null,
    min_order_quantity: ctx.isFood ? 1 : wholeNumber(values.minQty) ?? 1,
    max_order_quantity: values.maxQty.trim() ? wholeNumber(values.maxQty) : null,
    is_fragile: values.fragile,
    is_perishable: values.perishable,
    requires_special_handling: values.specialHandling,
  };
  if (values.shipping) {
    payload.shipping_price = parseShippingPrice(values.shippingPrice);
    payload.shipping_currency = ctx.currency;
  }
  // Pay at delivery is a mobile-money option; Stripe countries keep whatever is stored.
  if (!ctx.isStripeRail) payload.pay_on_delivery_enabled = values.payAtDelivery;
  if (ctx.isStripeRail && values.taxCodeId) payload.stripe_tax_code_id = values.taxCodeId;
  return payload;
}
