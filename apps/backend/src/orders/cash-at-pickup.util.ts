import {
  isCookedFoodFulfillmentOrder,
  lineIsCookedFood,
} from '../food/cooked-food-flag.util';

export const CASH_AT_PICKUP_PAYMENT_METHOD = 'cash_at_pickup';
export const CASH_AT_PICKUP_PAYMENT_SOURCE = 'cash';
export const CASH_AT_PICKUP_MAX_OPEN_ORDERS = 2;
export const CASH_AT_PICKUP_STRIKE_WINDOW_DAYS = 90;
export const CASH_AT_PICKUP_COOLDOWN_DAYS = 14;
export const CASH_AT_PICKUP_COOLDOWN_STRIKE_THRESHOLD = 2;
export const CASH_AT_PICKUP_DISABLE_STRIKE_THRESHOLD = 3;
export const CASH_AT_PICKUP_FORGIVENESS_COMPLETED_COUNT = 5;
export const CASH_AT_PICKUP_DISPUTE_WINDOW_HOURS = 24;

export const CASH_PICKUP_NOSHOW_GRACE_MINUTES_FOOD_KEY =
  'cash_pickup_noshow_grace_minutes_food';
export const CASH_PICKUP_NOSHOW_GRACE_MINUTES_RETAIL_KEY =
  'cash_pickup_noshow_grace_minutes_retail';
export const CASH_PICKUP_STALE_EXPIRE_HOURS_KEY =
  'cash_pickup_stale_expire_hours';

export const DEFAULT_CASH_PICKUP_GRACE_MINUTES_FOOD = 45;
export const DEFAULT_CASH_PICKUP_GRACE_MINUTES_RETAIL = 120;
export const DEFAULT_CASH_PICKUP_STALE_EXPIRE_HOURS = 24;

export type CashPickupBlockerCode =
  | 'CASH_PICKUP_PHONE_UNVERIFIED'
  | 'CASH_PICKUP_MAX_OPEN_ORDERS'
  | 'CASH_PICKUP_COOLDOWN'
  | 'CASH_PICKUP_DISABLED';

export type CashStrikePenaltyLevel = 'warning' | 'cooldown_14d' | 'disabled';

export interface BuyerCashStanding {
  eligible: boolean;
  blockerCode: CashPickupBlockerCode | null;
  blockerMessage: string | null;
  strikes90d: number;
  openCashOrdersCount: number;
  maxOpenCashOrders: number;
  completedCashOrdersCount: number;
  cooldownUntil: string | null;
  disabled: boolean;
}

export interface BuyerReliabilitySummary {
  completed_orders_count: number;
  noshow_strikes_90d: number;
  is_new_buyer: boolean;
}

export interface CashPickupNoshowClock {
  graceMinutes: number;
  hours: number;
  readyAt: string | null;
  opensAt: string | null;
  canCancel: boolean;
}

export function isCashAtPickupOrder(
  order: { payment_method?: string | null } | null | undefined
): boolean {
  return order?.payment_method === CASH_AT_PICKUP_PAYMENT_METHOD;
}

export const CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED =
  'CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED' as const;

/**
 * Cash at Pickup orders are paid in cash at the counter and completed by the merchant.
 * Every online / Mobile Money / Stripe / wallet payment path on an existing order must
 * refuse them so Rendasua never pays aggregator fees on a $0-commission cash order.
 */
export function cashAtPickupOnlinePaymentNotAllowedError(): {
  success: false;
  error: typeof CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED;
  message: string;
} {
  return {
    success: false,
    error: CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED,
    message:
      'This is a Cash at Pickup order. It is paid in cash at pickup and completed by the store, so it cannot be paid online.',
  };
}

export function isCashAtPickupRequested(input: {
  payment_method?: string | null;
}): boolean {
  return (
    String(input.payment_method ?? '')
      .trim()
      .toLowerCase() === CASH_AT_PICKUP_PAYMENT_METHOD
  );
}

/**
 * In cash-only markets (no active online rail), Cash at Pickup is always on.
 * In online-ready markets, merchants can opt out per location (default: true).
 */
export function isLocationCashAtPickupEnabled(
  location: { allow_cash_at_pickup?: boolean | null } | null | undefined,
  hasActiveOnlineRail: boolean
): boolean {
  if (!hasActiveOnlineRail) return true;
  return location?.allow_cash_at_pickup !== false;
}

export type CashPickupLocationSettings = {
  id?: string | null;
  allow_cash_at_pickup?: boolean | null;
  max_cash_order_amount?: number | string | null;
};

/** Unique cart locations. Hasura `_in` does not preserve cart order. */
export function cashPickupLocationsFromInventory(
  rows: Array<{
    business_location?: CashPickupLocationSettings | null;
  } | null | undefined>
): CashPickupLocationSettings[] {
  const seen = new Set<string>();
  const locations: CashPickupLocationSettings[] = [];
  for (const row of rows) {
    const location = row?.business_location;
    if (!location) continue;
    if (location.id) {
      if (seen.has(location.id)) continue;
      seen.add(location.id);
    }
    locations.push(location);
  }
  return locations;
}

export function areCartLocationsCashAtPickupEnabled(
  locations: Array<CashPickupLocationSettings | null | undefined>,
  hasActiveOnlineRail: boolean
): boolean {
  if (locations.length === 0) {
    return isLocationCashAtPickupEnabled(null, hasActiveOnlineRail);
  }
  return locations.every((location) =>
    isLocationCashAtPickupEnabled(location, hasActiveOnlineRail)
  );
}

/** Lowest positive cap across cart locations; null means no cap. */
export function strictestMaxCashOrderAmount(
  locations: Array<{
    max_cash_order_amount?: number | string | null;
  } | null | undefined>
): number | null {
  let minCap: number | null = null;
  for (const location of locations) {
    const cap = Number(location?.max_cash_order_amount);
    if (!Number.isFinite(cap) || cap <= 0) continue;
    minCap = minCap == null ? cap : Math.min(minCap, cap);
  }
  return minCap;
}

export function checkMaxCashOrderAmount(
  orderTotal: number,
  maxCashOrderAmount: number | string | null | undefined
): { exceeded: boolean; maxAmount: number | null } {
  if (maxCashOrderAmount == null || maxCashOrderAmount === '') {
    return { exceeded: false, maxAmount: null };
  }
  const cap = Number(maxCashOrderAmount);
  if (!Number.isFinite(cap) || cap <= 0) {
    return { exceeded: false, maxAmount: null };
  }
  return { exceeded: orderTotal > cap, maxAmount: cap };
}

export function computeStrikeCooldownUntil(
  latestStrikeCreatedAt: string | null | undefined
): string | null {
  if (!latestStrikeCreatedAt) return null;
  const ms = Date.parse(latestStrikeCreatedAt);
  if (!Number.isFinite(ms)) return null;
  return new Date(
    ms + CASH_AT_PICKUP_COOLDOWN_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
}

export function penaltyForStrikeCount(
  strikes90d: number
): CashStrikePenaltyLevel {
  if (strikes90d >= CASH_AT_PICKUP_DISABLE_STRIKE_THRESHOLD) return 'disabled';
  if (strikes90d >= CASH_AT_PICKUP_COOLDOWN_STRIKE_THRESHOLD) {
    return 'cooldown_14d';
  }
  return 'warning';
}

export function evaluateBuyerCashStanding(params: {
  activeStrikes90d: Array<{ created_at: string }>;
  openCashOrdersCount: number;
  completedCashOrdersCount: number;
  hasVerifiedPhone: boolean;
  now?: Date;
}): BuyerCashStanding {
  const now = params.now ?? new Date();
  const cutoffMs =
    now.getTime() - CASH_AT_PICKUP_STRIKE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  const recentStrikes = params.activeStrikes90d
    .filter((s) => {
      const ms = Date.parse(s.created_at);
      return Number.isFinite(ms) && ms >= cutoffMs;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const strikes90d = recentStrikes.length;
  const disabled = strikes90d >= CASH_AT_PICKUP_DISABLE_STRIKE_THRESHOLD;

  let cooldownUntil: string | null = null;
  if (
    !disabled &&
    strikes90d >= CASH_AT_PICKUP_COOLDOWN_STRIKE_THRESHOLD &&
    recentStrikes[0]
  ) {
    const candidate = computeStrikeCooldownUntil(recentStrikes[0].created_at);
    if (candidate && Date.parse(candidate) > now.getTime()) {
      cooldownUntil = candidate;
    }
  }

  let blockerCode: CashPickupBlockerCode | null = null;
  let blockerMessage: string | null = null;

  if (!params.hasVerifiedPhone) {
    blockerCode = 'CASH_PICKUP_PHONE_UNVERIFIED';
    blockerMessage =
      'Verify your phone number before placing a Cash at Pickup order.';
  } else if (disabled) {
    blockerCode = 'CASH_PICKUP_DISABLED';
    blockerMessage =
      'Cash at Pickup is currently disabled on your account due to repeated missed pickups. Use online payment or contact support.';
  } else if (cooldownUntil) {
    blockerCode = 'CASH_PICKUP_COOLDOWN';
    blockerMessage =
      'Cash at Pickup is temporarily paused on your account following missed pickups. You can still pay online where available.';
  } else if (params.openCashOrdersCount >= CASH_AT_PICKUP_MAX_OPEN_ORDERS) {
    blockerCode = 'CASH_PICKUP_MAX_OPEN_ORDERS';
    blockerMessage = `You can have at most ${CASH_AT_PICKUP_MAX_OPEN_ORDERS} open Cash at Pickup orders at a time. Complete or cancel an open order first.`;
  }

  return {
    eligible: blockerCode === null,
    blockerCode,
    blockerMessage,
    strikes90d,
    openCashOrdersCount: params.openCashOrdersCount,
    maxOpenCashOrders: CASH_AT_PICKUP_MAX_OPEN_ORDERS,
    completedCashOrdersCount: params.completedCashOrdersCount,
    cooldownUntil,
    disabled,
  };
}

export function buildBuyerReliabilitySummary(params: {
  completedOrdersCount: number;
  noshowStrikes90d: number;
}): BuyerReliabilitySummary {
  const completed = Math.max(0, Math.floor(params.completedOrdersCount || 0));
  const strikes = Math.max(0, Math.floor(params.noshowStrikes90d || 0));
  return {
    completed_orders_count: completed,
    noshow_strikes_90d: strikes,
    is_new_buyer: completed === 0 && strikes === 0,
  };
}

export function isOrderFoodOrRestaurantForCashGrace(order: {
  eat_in?: boolean | null;
  is_cooked_food_pickup?: boolean | null;
  fulfillment_method?: string | null;
  business_location?: { is_restaurant?: boolean | null } | null;
  order_items?: Array<{
    is_cooked_food?: boolean | null;
    item?: {
      is_cooked_food?: boolean | null;
      item_sub_category?: {
        item_category?: { name?: string | null } | null;
      } | null;
    } | null;
  }> | null;
}): boolean {
  if (order.eat_in === true) return true;
  if (order.is_cooked_food_pickup === true) return true;
  if (order.business_location?.is_restaurant === true) return true;
  const items = order.order_items ?? [];
  if (
    items.some(
      (oi) =>
        oi.is_cooked_food === true ||
        lineIsCookedFood({
          is_cooked_food: oi.item?.is_cooked_food,
          item_sub_category: oi.item?.item_sub_category,
        })
    )
  ) {
    return true;
  }
  return isCookedFoodFulfillmentOrder({
    fulfillmentMethod: order.fulfillment_method ?? 'pickup',
    itemFlags: items.map((oi) => ({
      is_cooked_food: oi.is_cooked_food ?? oi.item?.is_cooked_food,
      item_sub_category: oi.item?.item_sub_category,
    })),
  });
}

export function resolveCashPickupGraceMinutes(
  isFoodOrRestaurant: boolean,
  configuredFoodMinutes?: number | null,
  configuredRetailMinutes?: number | null
): number {
  const raw = isFoodOrRestaurant
    ? configuredFoodMinutes
    : configuredRetailMinutes;
  const fallback = isFoodOrRestaurant
    ? DEFAULT_CASH_PICKUP_GRACE_MINUTES_FOOD
    : DEFAULT_CASH_PICKUP_GRACE_MINUTES_RETAIL;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 15 || n > 1440) return fallback;
  return Math.round(n);
}

export function evaluateCashPickupNoshowClock(
  readyAt: Date | null,
  graceMinutes: number,
  now = new Date()
): CashPickupNoshowClock {
  const hours = Number((graceMinutes / 60).toFixed(2));
  if (!readyAt || Number.isNaN(readyAt.getTime())) {
    return {
      graceMinutes,
      hours,
      readyAt: null,
      opensAt: null,
      canCancel: false,
    };
  }
  const opens = new Date(readyAt.getTime() + graceMinutes * 60 * 1000);
  return {
    graceMinutes,
    hours,
    readyAt: readyAt.toISOString(),
    opensAt: opens.toISOString(),
    canCancel: now.getTime() >= opens.getTime(),
  };
}

export function isWithinDisputeWindow(
  strikeCreatedAt: string,
  now = new Date()
): boolean {
  const createdMs = Date.parse(strikeCreatedAt);
  if (!Number.isFinite(createdMs)) return false;
  return (
    now.getTime() - createdMs <=
    CASH_AT_PICKUP_DISPUTE_WINDOW_HOURS * 60 * 60 * 1000
  );
}
