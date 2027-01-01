import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO31661Alpha2,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

export class CheckoutPreflightItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  business_inventory_id!: string;

  @ApiProperty({ minimum: 1 })
  @IsNumber()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  item_variant_id?: string;
}

export class CheckoutRecipientDto {
  @ApiPropertyOptional({ description: 'Name of the person receiving the order.' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description:
      'Recipient phone. Accepts a local number when the delivery country is known; normalized to E.164.',
  })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'Optional recipient email.' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Send recipient updates over WhatsApp instead of SMS.',
  })
  @IsOptional()
  @IsBoolean()
  notify_whatsapp?: boolean;
}

export class CheckoutPreflightDto {
  @ApiProperty({ type: [CheckoutPreflightItemDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CheckoutPreflightItemDto)
  items!: CheckoutPreflightItemDto[];

  @ApiPropertyOptional({
    description:
      'Delivery address UUID (authenticated). When absent, provisional_country must be supplied for guest pre-auth validation.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  delivery_address_id?: string;

  @ApiPropertyOptional({
    description:
      'Guest shopping country (ISO 3166-1 alpha-2). Used for pre-auth country validation and verification method selection. Required when delivery_address_id is absent.',
  })
  @IsOptional()
  @IsISO31661Alpha2()
  provisional_country?: string;

  @ApiPropertyOptional({
    enum: ['delivery', 'pickup', 'shipping'],
    default: 'delivery',
    description: 'delivery = agent-based local delivery, pickup = store pickup, shipping = carrier shipping with tracking',
  })
  @IsOptional()
  @IsIn(['delivery', 'pickup', 'shipping'])
  fulfillment_method?: 'delivery' | 'pickup' | 'shipping';

  @ApiPropertyOptional({
    enum: ['pay_now', 'pay_at_delivery', 'pay_at_pickup'],
    default: 'pay_now',
  })
  @IsOptional()
  @IsIn(['pay_now', 'pay_at_delivery', 'pay_at_pickup'])
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';

  @ApiPropertyOptional({
    enum: ['online', 'cash_at_pickup', 'cash_at_delivery'],
    description:
      'Optional payment method override. Use cash_at_pickup for zero-fee Cash at Pickup / Eat-In orders, or cash_at_delivery for pay on delivery.',
  })
  @IsOptional()
  @IsIn(['online', 'cash_at_pickup', 'cash_at_delivery'])
  payment_method?: 'online' | 'cash_at_pickup' | 'cash_at_delivery';

  @ApiPropertyOptional({
    description:
      'Client Mobile Money registry phone id. Preferred over raw phone_number for checkout.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  mobile_payment_phone_id?: string;

  @ApiPropertyOptional({
    description:
      'E.164 phone number. Supplied to validate Mobile Money provider availability and phone-country alignment before checkout.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  phone_number?: string;

  @ApiPropertyOptional({ description: 'Discount code to pre-validate.' })
  @IsOptional()
  @IsString()
  discount_code?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requires_fast_delivery?: boolean;

  @ApiPropertyOptional({
    description: 'Shared with Pixel eventID for Meta CAPI InitiateCheckout dedupe',
  })
  @IsOptional()
  @IsString()
  eventId?: string;

  @ApiPropertyOptional({
    description: 'Meta _fbc cookie (Click ID); do not hash',
  })
  @IsOptional()
  @IsString()
  fbc?: string;

  @ApiPropertyOptional({
    description: 'Meta _fbp cookie (Browser ID); do not hash',
  })
  @IsOptional()
  @IsString()
  fbp?: string;

  @ApiPropertyOptional({
    description: 'Page URL for Meta event_source_url',
  })
  @IsOptional()
  @IsString()
  eventSourceUrl?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Set when the order will require a verified (internal) delivery agent, so availability is evaluated against the same agent pool as order creation.',
  })
  @IsOptional()
  @IsBoolean()
  verified_agent_delivery?: boolean;

  @ApiPropertyOptional({
    description:
      'ISO 3166-1 alpha-2 billing country of the payer. Drives diaspora rail selection and FX presentment; independent of the delivery country.',
  })
  @IsOptional()
  @IsISO31661Alpha2()
  payer_country?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Set when the shopper is buying for a different recipient.',
  })
  @IsOptional()
  @IsBoolean()
  sending_to_someone_else?: boolean;

  @ApiPropertyOptional({ type: CheckoutRecipientDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckoutRecipientDto)
  recipient?: CheckoutRecipientDto;
}

// ---------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------

export enum CheckoutMethod {
  STRIPE = 'STRIPE',
  MOBILE_MONEY = 'MOBILE_MONEY',
}

export enum VerificationMethod {
  EMAIL = 'EMAIL',
  PHONE = 'PHONE',
}

export class CookedFoodStoreClosedHourSlotDto {
  @ApiProperty({
    description: 'Day of week (0 = Sunday … 6 = Saturday).',
    example: 1,
  })
  day_of_week!: number;

  @ApiProperty({ description: 'Local start time HH:mm', example: '11:30' })
  start_time!: string;

  @ApiProperty({ description: 'Local end time HH:mm', example: '16:00' })
  end_time!: string;
}

export class CookedFoodStoreClosedDetailsDto {
  @ApiProperty({
    description: 'IANA timezone for the kitchen schedule.',
    example: 'Africa/Douala',
  })
  timezone!: string;

  @ApiPropertyOptional({
    description: 'ISO timestamp of the next opening, or null if unknown.',
    nullable: true,
  })
  next_opens_at!: string | null;

  @ApiProperty({
    type: [CookedFoodStoreClosedHourSlotDto],
    description: 'Weekly serving windows (food slots preferred over store hours).',
  })
  hours!: CookedFoodStoreClosedHourSlotDto[];
}

export class CheckoutBlockerDto {
  @ApiProperty({
    description: 'Machine-readable stable error code.',
    example: 'MIXED_COUNTRY_CART',
  })
  code!: string;

  @ApiProperty({ description: 'Human-readable message (English default).' })
  message!: string;

  @ApiPropertyOptional({
    description:
      'Structured payload for specific codes (e.g. COOKED_FOOD_STORE_CLOSED).',
    type: CookedFoodStoreClosedDetailsDto,
  })
  details?: CookedFoodStoreClosedDetailsDto;
}

/** #594 AC-C1b: a scheduled slot a dedicated agent covers for this cart. */
export class DedicatedCoveredSlotDto {
  @ApiProperty({ description: 'Local date (YYYY-MM-DD) in the seller country timezone.' })
  date!: string;

  @ApiProperty({ description: 'delivery_time_slots.id; send it as delivery_window.slot_id.' })
  slot_id!: string;

  @ApiProperty({ enum: ['morning', 'afternoon', 'evening'] })
  slot_key!: 'morning' | 'afternoon' | 'evening';

  @ApiProperty({ description: 'Slot start, local HH:MM.' })
  start!: string;

  @ApiProperty({ description: 'Slot end, local HH:MM.' })
  end!: string;

  @ApiProperty({ description: 'Business pickup time for this slot, local HH:MM.' })
  pickup_time!: string;
}

export class DeliveryAvailabilityDto {
  @ApiProperty({
    description:
      'Whether delivery can currently be offered. When false, clients should show "Delivery is currently unavailable." and steer to store pickup. No internal reason is ever exposed.',
  })
  available!: boolean;

  @ApiPropertyOptional({
    description: 'Estimated delivery time in minutes when known.',
    nullable: true,
  })
  estimated_delivery_minutes!: number | null;

  @ApiPropertyOptional({
    enum: ['out_of_range', 'no_agent', 'unavailable'],
    description:
      'Only when `available` is false: coarse, client-safe reason category. out_of_range = the checked address is outside the store delivery zone; no_agent = no delivery agent near the store right now; unavailable = anything else. Internal reasons and rule ids are never exposed.',
  })
  unavailable_category?: 'out_of_range' | 'no_agent' | 'unavailable';

  @ApiPropertyOptional({
    description:
      '#594, only when dedicated agents are enabled for the seller country: whether ASAP delivery passes today\'s rules (same value as `available`). Named apart from the store-hours `asap_available`.',
  })
  delivery_asap_available?: boolean;

  @ApiPropertyOptional({
    description:
      '#594, only when dedicated agents are enabled: scheduled slots (next 3 local days) a dedicated agent covers when ASAP delivery is unavailable because no agent is nearby. Empty when ASAP delivery is available, scheduling is not allowed, or delivery is blocked for another reason. Order create accepts delivery only for one of these slots when `delivery_asap_available` is false.',
    type: [DedicatedCoveredSlotDto],
  })
  dedicated_covered_slots?: DedicatedCoveredSlotDto[];
}

export class CheckoutItemLineDto {
  @ApiProperty()
  business_inventory_id!: string;

  @ApiProperty()
  quantity!: number;

  @ApiPropertyOptional()
  item_variant_id?: string;

  @ApiProperty()
  unit_price!: number;

  @ApiProperty()
  line_total!: number;

  @ApiPropertyOptional()
  item_name?: string;

  @ApiProperty({ description: 'ISO 3166-1 alpha-2 country of the seller.' })
  seller_country!: string;
}

export class CheckoutTaxPreviewLineDto {
  @ApiProperty()
  business_inventory_id!: string;

  @ApiPropertyOptional()
  item_variant_id?: string;

  @ApiProperty()
  quantity!: number;

  @ApiProperty({ description: 'Buyer unit price before tax (same as the item line unit_price).' })
  unit_price!: number;

  @ApiProperty({ description: 'Buyer line total before tax.' })
  line_total!: number;

  @ApiProperty({
    description:
      "The item's own tax plus its share of the tax on Rendasua's commission. Tax on the service fee is not included.",
  })
  line_tax!: number;

  @ApiProperty({ description: 'line_total + line_tax.' })
  line_total_after_tax!: number;

  @ApiProperty({ description: 'line_total_after_tax / quantity, rounded to the minor unit.' })
  unit_price_after_tax!: number;
}

export class CheckoutTaxPreviewDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty({ type: [CheckoutTaxPreviewLineDto] })
  items!: CheckoutTaxPreviewLineDto[];

  @ApiProperty({ description: 'Tax on the service fee (not part of any item line).' })
  service_fee_tax!: number;

  @ApiProperty({
    description:
      'Total tax for the group. sum(items.line_tax) + service_fee_tax = total_tax, exactly.',
  })
  total_tax!: number;
}

export class CheckoutGroupDto {
  @ApiProperty()
  business_id!: string;

  @ApiPropertyOptional()
  business_name?: string;

  @ApiProperty({ description: 'ISO 4217 currency for this seller group.' })
  currency!: string;

  @ApiProperty({
    enum: ['stripe', 'mobile_money'],
    description:
      'Payment rail resolved from the business owner country. This is the authoritative rail used when POST /orders is called.',
  })
  payment_rail!: 'stripe' | 'mobile_money';

  @ApiProperty({
    type: [String],
    enum: ['pay_now', 'pay_at_delivery', 'pay_at_pickup'],
    description:
      'Payment timings allowed for this group based on item flags and seller rail.',
  })
  allowed_payment_timings!: Array<'pay_now' | 'pay_at_delivery' | 'pay_at_pickup'>;

  @ApiProperty({ description: 'Stripe-rail sellers do not require a payment phone.' })
  requires_payment_phone!: boolean;

  @ApiProperty({
    description: 'ISO 3166-1 alpha-2 country code of the seller primary location.',
  })
  seller_country!: string;

  @ApiPropertyOptional({
    description:
      'State/province of the seller primary location. Used to fetch pickup/delivery slots for this group.',
  })
  seller_state?: string;

  @ApiPropertyOptional({
    description:
      'Business location id for this group (first location when a business has multiple). Used to filter available slots by operating hours.',
  })
  business_location_id?: string;

  @ApiProperty()
  subtotal!: number;

  @ApiPropertyOptional({
    description:
      'Delivery fee createOrder will charge (distance, tiers, first-order promo, waiver included). Null when no address, or the fee could not be quoted.',
  })
  delivery_fee?: number | null;

  @ApiPropertyOptional({
    description:
      'True when the delivery fee is the flat fallback because the distance lookup failed. The order uses the same fallback.',
  })
  delivery_fee_estimated?: boolean;

  @ApiPropertyOptional()
  is_first_order_client?: boolean;

  @ApiProperty({
    description:
      'Flat Rendasua service fee for this order, snapshotted from configuration. 0 when the seller country has no fee.',
  })
  service_fee!: number;

  @ApiProperty()
  total!: number;

  @ApiPropertyOptional({
    description:
      'True when a MoMo reservation deposit is required for this group (MoMo rail + pay_at_delivery/pickup).',
  })
  deposit_required?: boolean;

  @ApiPropertyOptional({
    description:
      'Deposit amount in the group currency when deposit_required is true.',
  })
  deposit_amount?: number;

  @ApiPropertyOptional({
    description:
      'Remaining amount due after deposit (total - deposit_amount).',
  })
  amount_due?: number;

  @ApiPropertyOptional({
    description:
      'True when the charged deposit was raised to the 150 XAF Mobile Money minimum.',
  })
  deposit_minimum_applied?: boolean;

  @ApiPropertyOptional({
    description:
      'Shared item deposit percent when every opted-in line uses the same rate. Null when rates differ or the minimum applied.',
    nullable: true,
  })
  deposit_percent?: number | null;

  @ApiPropertyOptional({
    description:
      'True when MoMo pay_now is enabled for delivery in this market. False means pay_now is hidden for MoMo + delivery.',
  })
  momo_pay_now_delivery_enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'Mobile Money provider selected for the supplied phone number. Null when rail is Stripe or phone not supplied.',
    example: 'freemopay',
  })
  mobile_money_provider?: string | null;

  @ApiPropertyOptional({
    type: DeliveryAvailabilityDto,
    description:
      'Delivery availability for this seller group. Null when the requested fulfillment is pickup.',
    nullable: true,
  })
  delivery_availability?: DeliveryAvailabilityDto | null;

  @ApiPropertyOptional({
    description:
      'True when every item in this group supports store pickup checkout.',
  })
  pickup_eligible?: boolean;

  @ApiPropertyOptional({
    description:
      'True when every item in this group supports carrier shipping checkout.',
  })
  shipping_eligible?: boolean;

  @ApiProperty({ type: [CheckoutItemLineDto] })
  items!: CheckoutItemLineDto[];

  @ApiPropertyOptional({
    type: CheckoutTaxPreviewDto,
    description:
      'Stripe Tax markets only (Canada): each item with its after-tax price. Present only for a pay-now Stripe group with a full tax address; absent for Mobile Money markets and whenever the estimate is unavailable. Display only, the amount charged is unchanged and the group total stays before tax.',
  })
  tax_preview?: CheckoutTaxPreviewDto;

  @ApiPropertyOptional({
    description: 'True when this seller can fulfill as soon as possible right now.',
  })
  asap_available?: boolean;

  @ApiPropertyOptional({
    enum: ['merchant_closed', 'too_close_to_close', 'merchant_paused'],
  })
  asap_disabled_reason?: 'merchant_closed' | 'too_close_to_close' | 'merchant_paused';

  @ApiPropertyOptional({ description: 'ISO timestamp when the store next opens.' })
  opens_at?: string | null;

  @ApiPropertyOptional()
  estimated_prep_minutes?: number;

  @ApiPropertyOptional()
  estimated_ready_at?: string;

  @ApiPropertyOptional()
  estimated_fulfill_by?: string;

  @ApiProperty({
    description: 'True when the client must pick a future slot (store closed or closing soon).',
  })
  schedule_required?: boolean;

  @ApiPropertyOptional({
    description:
      'False when this group contains cooked food. Cooked food is ASAP-only; scheduling is disabled.',
  })
  schedule_allowed?: boolean;

  @ApiPropertyOptional({
    description:
      'True when every line is cooked food on the mobile-money rail — no deposit; pay after kitchen confirm.',
  })
  pay_after_merchant_confirm_eligible?: boolean;

  @ApiPropertyOptional({
    description:
      'True when non-restaurant MoMo Pay Now + Delivery will request payment only after merchant READY and agent acceptance.',
  })
  pay_after_agent_assigned_eligible?: boolean;

  @ApiPropertyOptional({
    description:
      'True when every line in this group is cooked food. Clients use it to pick kitchen vs store wording for pay-after copy.',
  })
  all_cooked_food?: boolean;

  @ApiPropertyOptional({
    description: 'True when Cash at Pickup is eligible for this seller group.',
  })
  cash_at_pickup_eligible?: boolean;

  @ApiPropertyOptional({
    description: 'True when this seller group is currently priced as Cash at Pickup ($0 commission, $0 service fee).',
  })
  cash_at_pickup_active?: boolean;

  @ApiPropertyOptional({
    description: 'True when Cash at Delivery is eligible for this seller group (internal delivery agent available and under owed limit).',
  })
  cash_at_delivery_eligible?: boolean;

  @ApiPropertyOptional({
    description: 'True when Cash at Delivery is actively selected for this seller group.',
  })
  cash_at_delivery_active?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Configurable maximum client-payable order total eligible for Cash at Delivery in this currency/country.',
  })
  cash_at_delivery_max_order_amount?: number | null;

  @ApiPropertyOptional({
    description: 'True when an internal agent is available for Cash at Delivery, but the order total exceeds cash_at_delivery_max_order_amount.',
  })
  cash_at_delivery_max_exceeded?: boolean;

  @ApiPropertyOptional({
    description: 'True when the seller country has no active online payment rail (Cash at Pickup is the sole payment method).',
  })
  cash_only_market?: boolean;

  @ApiPropertyOptional({
    description: 'True when the seller country has an active online payment rail (Stripe or Mobile Money).',
  })
  has_active_online_rail?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Optional per-location maximum Cash at Pickup order total.',
  })
  max_cash_order_amount?: number | null;

  @ApiPropertyOptional({
    description:
      'True when the group can be ordered to eat in: every line allows pickup and all lines are sold by a restaurant location (business_locations.is_restaurant). Same rule as the eat_in check on order create.',
  })
  eat_in_eligible?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the merchant has been inactive longer than merchant_presence_delay_note_days. Display only; never blocks checkout.',
  })
  may_delay_confirmation?: boolean;
}

export class PayerChargeEstimateDto {
  @ApiProperty({ description: 'Payer presentment currency, e.g. CAD.' })
  currency!: string;

  @ApiProperty({ description: 'Indicative amount in the payer currency.' })
  amount!: number;

  @ApiProperty({ description: '1 unit of the merchant currency in payer currency.' })
  rate!: number;

  @ApiProperty({
    enum: ['indicative_config'],
    description:
      'Provenance of the rate. Indicative only — Stripe charges the merchant currency and the card issuer sets the final rate.',
  })
  source!: 'indicative_config';
}

export class CheckoutDiasporaDto {
  @ApiProperty({
    description:
      'True when the payer is billing from a Stripe country while the merchant settles in a mobile-money country.',
  })
  is_diaspora!: boolean;

  @ApiPropertyOptional({ description: 'Resolved payer billing country.' })
  payer_country?: string | null;

  @ApiPropertyOptional({ description: 'Country where the order is fulfilled.' })
  fulfillment_country?: string | null;

  @ApiProperty({
    enum: ['seller', 'payer'],
    description:
      'Which side unlocked the rail. `payer` means diaspora routing put a mobile-money merchant on Stripe.',
  })
  rail_source!: 'seller' | 'payer';

  @ApiPropertyOptional({
    type: PayerChargeEstimateDto,
    nullable: true,
    description:
      'Indicative payer-currency total for the checkout FX line. Null when no rate is configured.',
  })
  payer_charge_estimate?: PayerChargeEstimateDto | null;

  @ApiProperty({
    description:
      'True when the shopper must supply recipient name and phone before paying.',
  })
  requires_recipient_contact!: boolean;
}

export class CheckoutDiscountPreviewDto {
  @ApiProperty()
  valid!: boolean;

  @ApiPropertyOptional({ description: 'Discount percentage (0-100).' })
  percentage?: number;

  @ApiPropertyOptional({ description: 'Discount amount off total.' })
  discount_amount?: number;

  @ApiPropertyOptional()
  message?: string;
}

export class CheckoutPreflightResponseDto {
  @ApiProperty()
  success!: boolean;

  @ApiProperty({ description: 'False when any blocking_errors are present.' })
  can_proceed!: boolean;

  @ApiProperty({ type: [CheckoutBlockerDto] })
  blocking_errors!: CheckoutBlockerDto[];

  @ApiProperty({
    enum: CheckoutMethod,
    description:
      'Authoritative checkout method derived from seller/order rail. STRIPE requires email verification for guests; MOBILE_MONEY requires phone.',
  })
  checkout_method!: CheckoutMethod;

  @ApiProperty({
    enum: VerificationMethod,
    description:
      'Recommended identity verification method for guest checkout. Driven by checkout_method; never user-selectable.',
  })
  verification_method!: VerificationMethod;

  @ApiPropertyOptional({
    description:
      'Item countries found in the cart. Used for early country mismatch display.',
    type: [String],
  })
  item_countries?: string[];

  @ApiPropertyOptional({
    description:
      'Delivery country from the resolved address or provisional_country.',
  })
  delivery_country?: string | null;

  @ApiProperty({ type: [CheckoutGroupDto] })
  groups!: CheckoutGroupDto[];

  @ApiPropertyOptional({ type: CheckoutDiscountPreviewDto })
  discount?: CheckoutDiscountPreviewDto | null;

  @ApiPropertyOptional({
    description:
      'Buyer/user payment rail (informational only, from /stripe-connect/status logic). Does NOT drive checkout; seller rail in each group is authoritative.',
    enum: ['stripe', 'mobile_money'],
  })
  buyer_rail?: 'stripe' | 'mobile_money' | null;

  @ApiPropertyOptional({
    description:
      'True when buyer wallet balance covers the estimated total. Only set for authenticated requests.',
  })
  can_pay_with_wallet?: boolean | null;

  @ApiPropertyOptional({
    description:
      'Available wallet balance for the order currency. Only set for authenticated requests.',
  })
  wallet_balance?: number | null;

  @ApiPropertyOptional({
    description: 'Purchase credits that will auto-apply to item subtotals. Not withdrawable and not applied to reservation deposits.',
  })
  purchase_credits?: {
    total: number;
    currency: string;
    allocations?: Array<{
      amount: number;
      applicability: string;
      businessId: string | null;
    }>;
  } | null;

  @ApiProperty({
    description:
      'Whether a delivery address is required before the payment method can be confirmed. Always true for delivery orders.',
  })
  requires_address_for_payment!: boolean;

  @ApiProperty({
    description:
      'True when at least one seller group requires a Mobile Money phone number.',
  })
  requires_payment_phone!: boolean;

  @ApiPropertyOptional({
    description:
      'Suggested E.164 Mobile Money number for this checkout (registry default or profile).',
  })
  suggested_payment_phone?: string | null;

  @ApiPropertyOptional({
    description:
      'Registry id for suggested_payment_phone when the number is already linked.',
    format: 'uuid',
  })
  suggested_payment_phone_id?: string | null;

  @ApiPropertyOptional({
    enum: ['registry', 'profile', 'none'],
    description: 'Where suggested_payment_phone came from.',
  })
  payment_phone_source?: 'registry' | 'profile' | 'none';

  @ApiPropertyOptional({
    description:
      'True when Stripe retry is not yet supported for orders that fail payment. Consumers should surface this to guide the user to pay from order details.',
  })
  stripe_retry_unsupported?: boolean;

  @ApiPropertyOptional({
    description:
      'True when Stripe manual capture is enabled (card authorized at checkout, charged after agent assignment).',
  })
  stripe_manual_capture?: boolean;

  @ApiPropertyOptional({
    description:
      'When set, sales tax is calculated at Stripe checkout and is not included in group totals.',
    enum: ['calculated_at_checkout'],
  })
  tax_notice?: 'calculated_at_checkout' | null;

  @ApiPropertyOptional({
    type: DeliveryAvailabilityDto,
    description:
      'Aggregated delivery availability across all seller groups (available only when every group can deliver). Null when the requested fulfillment is pickup.',
    nullable: true,
  })
  delivery_availability?: DeliveryAvailabilityDto | null;

  @ApiPropertyOptional({
    description: 'True when every seller group can fulfill ASAP right now.',
  })
  asap_available?: boolean;

  @ApiPropertyOptional({
    enum: ['merchant_closed', 'too_close_to_close', 'merchant_paused'],
  })
  asap_disabled_reason?: 'merchant_closed' | 'too_close_to_close' | 'merchant_paused';

  @ApiPropertyOptional()
  opens_at?: string | null;

  @ApiPropertyOptional()
  estimated_prep_minutes?: number;

  @ApiPropertyOptional()
  estimated_ready_at?: string;

  @ApiPropertyOptional()
  estimated_fulfill_by?: string;

  @ApiPropertyOptional({
    description: 'True when checkout must collect a future slot.',
  })
  schedule_required?: boolean;

  @ApiPropertyOptional({
    description:
      'False when the cart includes cooked food. Cooked food is ASAP-only.',
  })
  schedule_allowed?: boolean;

  @ApiPropertyOptional({
    description:
      'True when every seller group is cooked-food MoMo pay-after (no deposit; charge after kitchen confirm).',
  })
  pay_after_merchant_confirm_eligible?: boolean;

  @ApiPropertyOptional({
    description:
      'True when every seller group is eligible for deferred Pay Now + Delivery (pay after READY and agent acceptance).',
  })
  pay_after_agent_assigned_eligible?: boolean;

  @ApiPropertyOptional({
    type: CheckoutDiasporaDto,
    nullable: true,
    description:
      'Payer-vs-recipient context for diaspora checkout. Null when the payer and the fulfillment market resolve to the same rail.',
  })
  diaspora?: CheckoutDiasporaDto | null;

  @ApiPropertyOptional({
    description:
      'Hoisted from the first seller group: true when a MoMo reservation deposit is required.',
  })
  deposit_required?: boolean;

  @ApiPropertyOptional({
    description:
      'Hoisted from the first seller group: deposit amount when deposit_required is true.',
  })
  deposit_amount?: number;

  @ApiPropertyOptional({
    description:
      'Hoisted from the first seller group: remaining amount due after deposit (total - deposit_amount).',
  })
  amount_due?: number;

  @ApiPropertyOptional({
    description:
      'Hoisted from the first seller group: true when the 150 XAF minimum was applied.',
  })
  deposit_minimum_applied?: boolean;

  @ApiPropertyOptional({
    description:
      'Hoisted from the first seller group: shared item deposit percent, or null when rates differ.',
    nullable: true,
  })
  deposit_percent?: number | null;

  @ApiPropertyOptional({
    description:
      'Hoisted from the first seller group: true when MoMo pay_now is enabled for delivery in this market.',
  })
  momo_pay_now_delivery_enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the cart contains alcohol: checkout shows "I confirm I\'m of legal drinking age" and POST /orders needs alcohol_age_confirmed: true.',
  })
  requires_age_confirmation?: boolean;

  @ApiPropertyOptional({
    description: 'True when Cash at Pickup is eligible for all groups in this checkout.',
  })
  cash_at_pickup_eligible?: boolean;

  @ApiPropertyOptional({
    description: 'True when this preflight is priced as Cash at Pickup ($0 commission, $0 service fee).',
  })
  cash_at_pickup_active?: boolean;

  @ApiPropertyOptional({ description: 'True when every seller group offers Cash at Delivery. Always false for card/Stripe-rail sellers.' })
  cash_at_delivery_eligible?: boolean;

  @ApiPropertyOptional()
  cash_at_delivery_active?: boolean;

  @ApiPropertyOptional({ nullable: true })
  cash_at_delivery_max_order_amount?: number | null;

  @ApiPropertyOptional()
  cash_at_delivery_max_exceeded?: boolean;

  @ApiPropertyOptional({
    description: 'True when the market has no active online payment rail (cash-only market).',
  })
  cash_only_market?: boolean;

  @ApiPropertyOptional({
    description: 'True when the market has an active online payment rail.',
  })
  has_active_online_rail?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Hoisted per-location maximum Cash at Pickup order total.',
  })
  max_cash_order_amount?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Authenticated buyer Cash at Pickup standing (strikes, open cash orders, cooldown).',
  })
  cash_at_pickup_standing?: {
    eligible: boolean;
    strikes_90d: number;
    open_cash_orders: number;
    max_open_cash_orders: number;
    cooldown_until: string | null;
    disabled: boolean;
  } | null;
}
