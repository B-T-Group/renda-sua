/**
 * Checkout resolver types.
 *
 * These mirror the backend CheckoutPreflightResponseDto so the mobile app
 * never duplicates payment-rail business rules. All decisions come from
 * POST /orders/checkout/preflight. The UI simply renders what the resolver
 * returns.
 */

export type CheckoutMethod = 'STRIPE' | 'MOBILE_MONEY';
export type VerificationMethod = 'EMAIL' | 'PHONE';
export type PaymentRail = 'stripe' | 'mobile_money';
export type PaymentTiming = 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
export type CheckoutPaymentMethod = 'online' | 'cash_at_pickup' | 'cash_at_delivery';
export type FulfillmentMethod = 'delivery' | 'pickup' | 'shipping';

/** Stable error codes returned by the preflight endpoint and enforced by POST /orders. */
export type CheckoutErrorCode =
  | 'INVENTORY_FETCH_FAILED'
  | 'INVENTORY_NOT_FOUND'
  | 'ITEM_NOT_FOUND'
  | 'ITEM_UNAVAILABLE'
  | 'INSUFFICIENT_STOCK'
  | 'MAX_ORDER_QUANTITY_EXCEEDED'
  | 'UNSUPPORTED_COUNTRY_COMBINATION'
  | 'MIXED_COUNTRY_CART'
  | 'MIXED_PAYMENT_RAILS'
  | 'MIXED_COMMISSION_PRICING_MODES'
  | 'DELIVERY_COUNTRY_MISMATCH'
  | 'MISSING_PAYMENT_CAPABILITY'
  | 'STRIPE_UNAVAILABLE'
  | 'MOBILE_MONEY_UNAVAILABLE'
  | 'MOBILE_MONEY_PHONE_UNSUPPORTED'
  | 'INVALID_ADDRESS'
  | 'CHECKOUT_COUNTRY_CHANGED'
  | 'CART_REVALIDATION_REQUIRED'
  | 'PAY_AT_DELIVERY_UNAVAILABLE'
  | 'PICKUP_UNAVAILABLE'
  | 'SHIPPING_UNAVAILABLE'
  | 'SHIPPING_REQUIRES_PAY_NOW'
  | 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED'
  | 'PHONE_NUMBER_REQUIRED'
  | 'DISCOUNT_CODE_INVALID'
  | 'DISCOUNT_CODE_SELF_USE_NOT_ALLOWED'
  | 'STRIPE_RETRY_UNSUPPORTED'
  | 'MERCHANT_NOT_ACCEPTING_ORDERS'
  | 'CASH_PICKUP_MAX_OPEN_ORDERS'
  | 'CASH_PICKUP_COOLDOWN'
  | 'CASH_PICKUP_DISABLED'
  | 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED'
  | 'CASH_ONLY_MARKET_PICKUP_ONLY'
  | 'CASH_AT_PICKUP_PICKUP_ONLY'
  | 'CASH_AT_PICKUP_NOT_ENABLED'
  | 'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED'
  | 'CASH_AT_DELIVERY_NO_INTERNAL_AGENT'
  | 'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED'
  | string; // forward-compatible

export interface CookedFoodStoreClosedHourSlot {
  day_of_week: number;
  start_time: string;
  end_time: string;
}

export interface CookedFoodStoreClosedDetails {
  timezone: string;
  next_opens_at: string | null;
  hours: CookedFoodStoreClosedHourSlot[];
}

export interface CheckoutBlocker {
  code: CheckoutErrorCode;
  message: string;
  details?: CookedFoodStoreClosedDetails;
}

/**
 * Per-item after-tax amounts (Stripe Tax markets such as Canada only). Display only: the group
 * total stays before tax. Absent for Mobile Money markets, pay at delivery/pickup, or when the
 * estimate is unavailable, and every screen must render as before when it is missing.
 */
export interface CheckoutTaxPreviewLine {
  business_inventory_id: string;
  item_variant_id?: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  /** The item's own tax plus its share of the tax on Rendasua's commission. */
  line_tax: number;
  line_total_after_tax: number;
  unit_price_after_tax: number;
}

export interface CheckoutTaxPreview {
  currency: string;
  items: CheckoutTaxPreviewLine[];
  /** Tax on the service fee (not part of any item). */
  service_fee_tax: number;
  total_tax: number;
}

export interface CheckoutItemLine {
  business_inventory_id: string;
  quantity: number;
  item_variant_id?: string;
  unit_price: number;
  line_total: number;
  item_name?: string;
  seller_country: string;
}

/**
 * Reason-blind delivery availability from the backend rules engine. When
 * `available` is false, show the generic "Delivery is currently unavailable."
 * copy and steer the user to store pickup — no internal reason is exposed.
 */
/** #594: a scheduled slot a dedicated agent covers when ASAP delivery is unavailable. */
export interface DedicatedCoveredSlot {
  /** Local date (YYYY-MM-DD) in the seller timezone. */
  date: string;
  /** delivery_time_slots.id, sent as delivery_window.slot_id. */
  slot_id: string;
  slot_key?: 'morning' | 'afternoon' | 'evening' | string;
  /** Local HH:MM. */
  start: string;
  end: string;
  pickup_time?: string | null;
}

export interface CheckoutDeliveryAvailability {
  available: boolean;
  estimated_delivery_minutes: number | null;
  /** #594 (flag on only): ASAP delivery passes today's rules; same value as `available`. */
  delivery_asap_available?: boolean;
  /** #594 (flag on only): scheduled slots a dedicated agent covers when ASAP is unavailable. */
  dedicated_covered_slots?: DedicatedCoveredSlot[];
  /** Only when `available` is false: coarse client-safe reason category. */
  unavailable_category?: 'out_of_range' | 'no_agent' | 'unavailable' | null;
}

export interface CheckoutGroup {
  business_id: string;
  business_name?: string;
  currency: string;
  /** Authoritative rail based on seller/business-owner country. */
  payment_rail: PaymentRail;
  allowed_payment_timings: PaymentTiming[];
  requires_payment_phone: boolean;
  seller_country: string;
  /** State/province of the seller primary location. Used to fetch pickup/delivery slots. */
  seller_state?: string;
  /** Business location id for this group, used to filter slots by operating hours. */
  business_location_id?: string;
  subtotal: number;
  /** Delivery or shipping fee the order will charge. Null for pickup or when it could not be quoted. */
  delivery_fee?: number | null;
  /** True when delivery_fee is the flat fallback because distance lookup failed. */
  delivery_fee_estimated?: boolean;
  is_first_order_client?: boolean;
  /** Flat service fee included in total. 0 when this seller country has no fee. */
  service_fee?: number;
  total: number;
  mobile_money_provider?: string | null;
  /** Null when the requested fulfillment is pickup. */
  delivery_availability?: CheckoutDeliveryAvailability | null;
  /** True when every item in this group supports store pickup checkout. */
  pickup_eligible?: boolean;
  /** True when every item in this group supports carrier shipping checkout. */
  shipping_eligible?: boolean;
  items: CheckoutItemLine[];
  /** Per-item after-tax prices (Canada). Absent elsewhere. */
  tax_preview?: CheckoutTaxPreview | null;
  asap_available?: boolean;
  asap_disabled_reason?: 'merchant_closed' | 'too_close_to_close' | 'merchant_paused';
  opens_at?: string | null;
  estimated_prep_minutes?: number;
  estimated_ready_at?: string;
  estimated_fulfill_by?: string;
  schedule_required?: boolean;
  /** False when this group contains cooked food (ASAP-only). */
  schedule_allowed?: boolean;
  /** True when pay-after applies on MoMo (cooked food or flagged location) — no deposit. */
  pay_after_merchant_confirm_eligible?: boolean;
  pay_after_agent_assigned_eligible?: boolean;
  /** True when every line is cooked food (kitchen wording); false for flagged-location goods. */
  all_cooked_food?: boolean;
  /** True when Cash at Pickup is eligible for this seller group. */
  cash_at_pickup_eligible?: boolean;
  /** True when this seller group is priced as Cash at Pickup ($0 commission, $0 service fee). */
  cash_at_pickup_active?: boolean;
  /** True when Cash at Delivery is eligible for this seller group. */
  cash_at_delivery_eligible?: boolean;
  /** True when Cash at Delivery is actively selected for this seller group. */
  cash_at_delivery_active?: boolean;
  /** Configurable max order total eligible for Cash at Delivery. */
  cash_at_delivery_max_order_amount?: number | null;
  /** True when internal agent is available but order total exceeds max order amount. */
  cash_at_delivery_max_exceeded?: boolean;
  /** True when the seller country has no active online payment rail. */
  cash_only_market?: boolean;
  /** True when the seller country has an active online payment rail. */
  has_active_online_rail?: boolean;
  /** Optional per-location maximum Cash at Pickup order total. */
  max_cash_order_amount?: number | null;
  /** Eat in / take out can be offered: pickup-eligible and all cooked food or all from a restaurant location. */
  eat_in_eligible?: boolean;
  may_delay_confirmation?: boolean;
  /** MoMo deposit configuration (when available). */
  deposit_required?: boolean | null;
  deposit_amount?: number | null;
  deposit_paid?: number | null;
  amount_due?: number | null;
  deposit_minimum_applied?: boolean | null;
  deposit_percent?: number | null;
  deposit_status?: 'none' | 'pending' | 'paid' | 'failed' | 'forfeited' | 'refunded' | null;
}

export interface CheckoutDiscountPreview {
  valid: boolean;
  percentage?: number;
  discount_amount?: number;
  message?: string;
}

/**
 * Diaspora checkout context returned from backend when order is cross-border
 * and/or intended for a recipient different from the payer.
 */
export interface CheckoutDiaspora {
  /** True when this is a diaspora order (cross-border or someone-else receiving). */
  is_diaspora: boolean;
  /** ISO country code of the payer (e.g. "CA", "US"). */
  payer_country?: string;
  /** ISO country code where order will be fulfilled (e.g. "GA", "CM"). */
  fulfillment_country?: string;
  /** Payment rail source identifier (e.g. "stripe"). */
  rail_source?: string;
  /** Optional indicative FX charge estimate from backend (display only). */
  payer_charge_estimate?: {
    amount: number;
    currency: string;
    exchange_rate?: number;
  } | null;
  /** True when recipient contact details are required for this order. */
  requires_recipient_contact?: boolean;
}

/**
 * Normalized checkout configuration returned from POST /orders/checkout/preflight.
 *
 * The UI must drive all rendering from this object.
 * Do NOT embed payment-rail logic in screens or hooks.
 */
export interface ResolvedCheckoutConfig {
  success: boolean;
  can_proceed: boolean;
  blocking_errors: CheckoutBlocker[];
  /** Authoritative checkout method for this order. Drives the full UI path. */
  checkout_method: CheckoutMethod;
  /** The cart has alcohol: the buyer must confirm they are of legal drinking age. */
  requires_age_confirmation?: boolean;
  /**
   * Verification method for guest checkout. STRIPE ? email only. MOBILE_MONEY ? phone only.
   * Never let the user change this.
   */
  verification_method: VerificationMethod;
  item_countries?: string[];
  delivery_country?: string | null;
  groups: CheckoutGroup[];
  discount?: CheckoutDiscountPreview | null;
  /** Buyer rail (informational only; does NOT drive checkout). */
  buyer_rail?: PaymentRail | null;
  can_pay_with_wallet?: boolean | null;
  wallet_balance?: number | null;
  requires_address_for_payment: boolean;
  requires_payment_phone: boolean;
  /** True = no in-app Stripe retry; guide user to order detail screen. */
  stripe_retry_unsupported?: boolean;
  stripe_manual_capture?: boolean;
  tax_notice?: 'calculated_at_checkout' | null;
  /**
   * Aggregated delivery availability across all seller groups. Null when the
   * requested fulfillment is pickup.
   */
  delivery_availability?: CheckoutDeliveryAvailability | null;
  asap_available?: boolean;
  asap_disabled_reason?: 'merchant_closed' | 'too_close_to_close' | 'merchant_paused';
  opens_at?: string | null;
  estimated_prep_minutes?: number;
  estimated_ready_at?: string;
  estimated_fulfill_by?: string;
  schedule_required?: boolean;
  /** False when the cart includes cooked food (ASAP-only). */
  schedule_allowed?: boolean;
  /** True when every group is cooked-food MoMo pay-after (no deposit). */
  pay_after_merchant_confirm_eligible?: boolean;
  pay_after_agent_assigned_eligible?: boolean;
  /** Diaspora checkout context (when cross-border or someone-else receiving). */
  diaspora?: CheckoutDiaspora | null;
  /** True when MoMo pay-now for delivery is enabled (default false; hide full pay-now). */
  momo_pay_now_delivery_enabled?: boolean | null;
  /** Server-authoritative deposit amount. UI always prefers this when present. */
  deposit_required?: boolean | null;
  deposit_amount?: number | null;
  deposit_paid?: number | null;
  amount_due?: number | null;
  deposit_minimum_applied?: boolean | null;
  deposit_percent?: number | null;
  deposit_status?: 'none' | 'pending' | 'paid' | 'failed' | 'forfeited' | 'refunded' | null;
  /** True when Cash at Pickup is eligible for all groups in this checkout. */
  cash_at_pickup_eligible?: boolean;
  /** True when this preflight is priced as Cash at Pickup ($0 commission, $0 service fee). */
  cash_at_pickup_active?: boolean;
  cash_at_delivery_eligible?: boolean;
  cash_at_delivery_active?: boolean;
  cash_at_delivery_max_order_amount?: number | null;
  cash_at_delivery_max_exceeded?: boolean;
  /** True when the market has no active online payment rail (cash-only market). */
  cash_only_market?: boolean;
  /** True when the market has an active online payment rail. */
  has_active_online_rail?: boolean;
  /** Hoisted per-location maximum Cash at Pickup order total. */
  max_cash_order_amount?: number | null;
  /** Authenticated buyer Cash at Pickup standing. */
  cash_at_pickup_standing?: {
    eligible: boolean;
    strikes_90d: number;
    open_cash_orders: number;
    max_open_cash_orders: number;
    cooldown_until: string | null;
    disabled: boolean;
  } | null;
  /** Purchase credits that will auto-apply to item subtotals. */
  purchase_credits?: {
    total: number;
    currency: string;
    allocations?: Array<{
      amount: number;
      applicability: string;
      businessId: string | null;
    }>;
  } | null;
}

/** Input shape for POST /orders/checkout/preflight */
export interface CheckoutPreflightRequest {
  items: Array<{
    business_inventory_id: string;
    quantity: number;
    item_variant_id?: string;
  }>;
  delivery_address_id?: string;
  provisional_country?: string;
  fulfillment_method?: FulfillmentMethod;
  payment_timing?: PaymentTiming;
  payment_method?: CheckoutPaymentMethod;
  mobile_payment_phone_id?: string;
  /** @deprecated Prefer mobile_payment_phone_id */
  phone_number?: string;
  discount_code?: string;
  requires_fast_delivery?: boolean;
}

/** Quick summary for wizard phase computation. */
export interface CheckoutWizardPhase {
  phase: 'loading' | 'country_blocked' | 'address' | 'phone' | 'checkout' | 'error';
  blockingError?: CheckoutBlocker;
}
