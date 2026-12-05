import { isFoodCategoryName } from '../../constants/food';

/** Everything the web Delivery & payment drawer owns, as the user types it. */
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
  cookedFood: boolean;
  prepMinutes: string;
  exportAvailable: boolean;
  exportMarkets: string[];
};

export type DeliveryContext = {
  /** Item sits in the restaurant category, so it is food even without the cooked-dish switch. */
  foodCategory: boolean;
  /** Stripe countries pay online: no pay at delivery, tax category shown. */
  isStripeRail: boolean;
  currency: string;
};

export type DeliveryError = 'shippingPrice' | 'depositPercent' | 'minQty' | 'maxQty' | 'prepMinutes';

export type DeliveryItemLike = {
  currency?: string | null;
  is_cooked_food?: boolean | null;
  item_sub_category?: { item_category?: { name?: string | null } | null } | null;
  pay_at_pickup_enabled?: boolean | null;
  pay_on_delivery_enabled?: boolean | null;
  shipping_enabled?: boolean | null;
  shipping_price?: number | null;
  initial_deposit_enabled?: boolean | null;
  initial_deposit_percent?: number | null;
  min_order_quantity?: number | null;
  max_order_quantity?: number | null;
  is_fragile?: boolean | null;
  is_perishable?: boolean | null;
  requires_special_handling?: boolean | null;
  stripe_tax_code_id?: string | null;
  preparation_minutes?: number | null;
  export_available?: boolean | null;
  export_markets?: Array<{ country_code: string }> | null;
};

export function deliveryContext(item: DeliveryItemLike, isStripeRail: boolean): DeliveryContext {
  return {
    foodCategory: isFoodCategoryName(item.item_sub_category?.item_category?.name),
    isStripeRail,
    currency: item.currency || 'XAF',
  };
}

/** Cooked food: no deposit, min quantity is always 1, preparation time shown. */
export function isFood(values: Pick<DeliveryValues, 'cookedFood'>, ctx: DeliveryContext): boolean {
  return values.cookedFood || ctx.foodCategory;
}

export function deliveryValuesFromItem(item: DeliveryItemLike): DeliveryValues {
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
    cookedFood: item.is_cooked_food === true,
    prepMinutes: item.preparation_minutes != null ? String(item.preparation_minutes) : '',
    exportAvailable: item.export_available === true,
    exportMarkets: (item.export_markets ?? []).map((m) => m.country_code.toUpperCase()),
  };
}

function wholeNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number.parseInt(trimmed, 10);
}

function money(value: string): number | null {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed || !/^\d+(\.\d+)?$/.test(trimmed)) return null;
  return Number.parseFloat(trimmed);
}

/** Every field to fix, in screen order. Empty when the values can be saved. */
export function deliveryErrors(values: DeliveryValues, ctx: DeliveryContext): DeliveryError[] {
  const errors: DeliveryError[] = [];
  const food = isFood(values, ctx);
  if (values.shipping && money(values.shippingPrice) == null) errors.push('shippingPrice');
  if (!food && values.deposit) {
    const percent = wholeNumber(values.depositPercent);
    if (percent == null || percent < 1 || percent > 25) errors.push('depositPercent');
  }
  const min = food ? 1 : wholeNumber(values.minQty);
  if (min == null || min < 1) errors.push('minQty');
  if (values.maxQty.trim()) {
    const max = wholeNumber(values.maxQty);
    if (max == null || max < 1 || (min != null && max < min)) errors.push('maxQty');
  }
  if (food && values.prepMinutes.trim()) {
    const minutes = wholeNumber(values.prepMinutes);
    if (minutes == null || minutes > 1440) errors.push('prepMinutes');
  }
  return errors;
}

/**
 * The PATCH body. Only this drawer's fields, so saving never resets another section.
 * Call after deliveryErrors() came back empty.
 */
export function buildDeliveryPayload(values: DeliveryValues, ctx: DeliveryContext): Record<string, unknown> {
  const food = isFood(values, ctx);
  const depositOn = !food && values.deposit;
  const payload: Record<string, unknown> = {
    pay_at_pickup_enabled: values.pickup,
    shipping_enabled: values.shipping,
    initial_deposit_enabled: depositOn,
    initial_deposit_percent: depositOn ? wholeNumber(values.depositPercent) : null,
    min_order_quantity: food ? 1 : wholeNumber(values.minQty) ?? 1,
    max_order_quantity: values.maxQty.trim() ? wholeNumber(values.maxQty) : null,
    is_fragile: values.fragile,
    is_perishable: values.perishable,
    requires_special_handling: values.specialHandling,
    is_cooked_food: values.cookedFood,
    preparation_minutes: food && values.prepMinutes.trim() ? wholeNumber(values.prepMinutes) : null,
    export_available: values.exportAvailable,
  };
  // Like the old form: markets clear when export is off, so no stale markets stay behind.
  payload['export_market_country_codes'] = values.exportAvailable ? values.exportMarkets : [];
  if (values.shipping) {
    payload['shipping_price'] = money(values.shippingPrice);
    payload['shipping_currency'] = ctx.currency;
  }
  // Pay at delivery is a mobile-money option; Stripe countries keep whatever is stored.
  if (!ctx.isStripeRail) payload['pay_on_delivery_enabled'] = values.payAtDelivery;
  if (ctx.isStripeRail && values.taxCodeId) payload['stripe_tax_code_id'] = values.taxCodeId;
  return payload;
}
