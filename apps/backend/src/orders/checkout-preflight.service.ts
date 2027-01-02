import { ItemPriceNegotiationsService } from '../item-conversations/item-price-negotiations.service';
import {
  computeMerchantNetForOffer,
  negotiatedLineIdentity,
  negotiatedLineMatches,
  resolveApplicableNegotiatedPrice,
} from '../item-conversations/price-negotiation.util';
/**
 * Checkout Preflight Service
 *
 * Authoritative pre-order checkout resolver. Determines payment rail,
 * verification method, payment timing eligibility, fee estimates, and
 * blocking errors without creating any orders or transactions.
 *
 * All business rules here must stay aligned with OrdersService.createOrder.
 * If you change a rule in one, change it in both.
 */
import {
  anyLocationPayAtConfirm,
  PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY,
  resolvePayAfterConfirm,
} from '../food/pay-after-confirm.util';
import { isPayAfterAgentAssignedCandidate } from './pay-after-agent-assigned.util';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { FulfillmentPromiseService } from './fulfillment-promise.service';
import { pauseSwitchBlocks } from './location-pause.util';
import {
  deliveryHasPayableMethod,
  linesPickupEligible,
} from './fulfillment-eligibility.util';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { buildDeliveryAvailabilityContext } from '../delivery-availability/build-delivery-availability-context';
import { DeliveryAvailabilityService } from '../delivery-availability/delivery-availability.service';
import {
  DeliveryAvailabilityResult,
  toPublicDeliveryAvailability,
} from '../delivery-availability/delivery-availability.types';
import {
  DedicatedCheckoutCoverageService,
  type DedicatedCoveredSlot,
} from '../dedicated-agents/dedicated-checkout-coverage.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PurchaseCreditsService } from '../payment-programs/purchase-credits.service';
import { MetaConversionsService } from '../meta-conversions/meta-conversions.service';
import { mapCountryToMobileMoneyProvider } from '../mobile-payments/item-country.util';
import { MobilePaymentsService } from '../mobile-payments/mobile-payments.service';
import { MobilePaymentPhonesService } from '../mobile-payment-phones/mobile-payment-phones.service';
import { PaymentMethodFeeConfigService } from '../payment-method-fees/payment-method-fee-config.service';
import { StripeConfig, Configuration } from '../config/configuration';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { StripeTaxCheckoutBuilderService } from '../stripe-tax/stripe-tax-checkout-builder.service';
import {
  CheckoutBlockerDto,
  CheckoutDiasporaDto,
  CheckoutDiscountPreviewDto,
  CheckoutGroupDto,
  CheckoutItemLineDto,
  CheckoutMethod,
  CheckoutPreflightDto,
  CheckoutPreflightResponseDto,
  CheckoutTaxPreviewDto,
  DeliveryAvailabilityDto,
  VerificationMethod,
} from './dto/checkout-preflight.dto';
import { FxEstimateService } from '../diaspora/fx-estimate.service';
import { DepositCalculationService } from './deposit-calculation.service';
import { ServiceFeeService } from './service-fee.service';
import { OrdersService } from './orders.service';
import { comparableCountry, isoCountryCode } from './delivery-pricing.util';
import {
  DIASPORA_ERROR_CODES,
  normalizeCountryCode,
  normalizeRecipientPhone,
  recipientPhoneCountryMismatch,
} from '../diaspora/diaspora-order.util';
import {
  resolveEffectiveUnitPrice,
  resolveLegacyClientAnchor,
  sumBaseUnitsForItem,
  sumStockUnitsByInventory,
} from '../item-variants/variant-pricing.util';
import {
  resolveShopperVariant,
  ShopperVariantResolveException,
} from './resolve-shopper-variant.util';
import {
  fetchStripeEnabledCountries,
  isLocationPurchaseEnabled,
} from '../inventory-items/inventory-catalog-eligibility.util';
import { checkFoodOrderable } from '../food/food-order-guard.util';
import {
  buildCookedFoodStoreClosedDetails,
  buildCookedFoodStoreClosedMessage,
} from '../food/cooked-food-closed-message.util';
import { checkoutServingWindow } from '../food/restaurant-checkout-slots.util';
import type { FoodAvailabilitySlot } from '../food/food-availability.util';
import { cookedFoodIgnoresStock } from '../food/food-inventory-quantity.util';
import {
  anyLineIsCookedFood,
  isCookedFoodFulfillmentOrder,
  lineIsCookedFood,
  linesAllowEatIn,
} from '../food/cooked-food-flag.util';
import type { DepositLineInput } from './deposit-calculation.service';
import { resolveItemCountry } from '../mobile-payments/item-country.util';
import { validatePhoneNumber } from '../mobile-payments/phone-validation.util';
import { VariantInventoryService } from '../item-variants/variant-inventory.service';
import {
  clientUnitPrice,
  merchantUnitPriceFromListed,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../order-pricing/order-pricing.util';
import { listingCommissionBpsFor } from '../commissions/business-account-type';
import { StripeTaxCalculationService } from '../stripe-tax/stripe-tax-calculation.service';
import type { CheckoutTaxPreviewLineInput } from '../stripe-tax/stripe-tax-calculation.service';
import { stripeTaxCodeForOrderLine } from '../stripe-tax/cooked-food-tax-code.util';
import { requiresAlcoholAgeConfirmation } from './alcohol-age.util';
import { CashAtPickupService } from './cash-at-pickup.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import {
  CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED,
  CASH_AT_DELIVERY_NO_INTERNAL_AGENT,
  checkCashAtDeliveryMaxOrderAmount,
  defaultCashAtDeliveryMaxOrderAmount,
  isCashAtDeliveryRequested,
  isLegacyPayAtDeliveryRequest,
} from './cash-at-delivery.util';
import { EligibleAgentsQueryService } from '../delivery-availability/eligible-agents-query.service';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { normalizeDeliveryCountryCode } from './delivery-pricing.util';
import {
  checkMaxCashOrderAmount,
  isCashAtPickupRequested,
  isLocationCashAtPickupEnabled,
} from './cash-at-pickup.util';

const BUSINESS_INVENTORY_PREFLIGHT_QUERY = `
  query GetInventoryForPreflight($ids: [uuid!]!) {
    business_inventory(where: { id: { _in: $ids }, is_active: { _eq: true } }) {
      id
      selling_price
      legacy_client_price
      legacy_commission_bps
      commission_bps
      legacy_client_price
      legacy_commission_bps
      computed_available_quantity
      is_active
      item_variant_id
      variant_price_overrides {
        id
        item_variant_id
        selling_price
        legacy_client_price
        legacy_commission_bps
      }
      business_location {
        id
        business_id
        is_active
        is_restaurant
        allow_cash_at_pickup
        max_cash_order_amount
        commission_pricing_mode
        hours_confirmed
        pay_at_confirm
        operating_hours
        mobile_payment_phone {
          is_verified
        }
        accepting_orders
        paused_until
        business {
          id
          name
          can_accept_orders
          accepting_orders
          paused_until
          is_tax_exempt
          default_estimated_prep_minutes
          user { id country }
        }
        address { country state city latitude longitude address_line_1 address_line_2 postal_code }
      }
      food_settings {
        marked_unavailable_at
        availability_slots(order_by: [{ day_of_week: asc }, { start_time: asc }]) {
          day_of_week
          start_time
          end_time
        }
      }
      item {
        id
        name
        currency
        weight
        max_order_quantity
        preparation_minutes
        pay_on_delivery_enabled
        export_available
        moderation_status
        pay_at_pickup_enabled
        stripe_tax_code_id
        shipping_enabled
        shipping_price
        shipping_currency
        is_cooked_food
        initial_deposit_enabled
        initial_deposit_percent
        item_sub_category {
          name
          item_category { name }
        }
        item_variants(where: { is_active: { _eq: true } }, order_by: { sort_order: asc }) {
          id
          name
          price
          legacy_client_price
          legacy_commission_bps
          quantity
          weight
          is_default
        }
      }
        item_variant {
        id
        name
        price
        legacy_client_price
        legacy_commission_bps
        quantity
      }
    }
  }
`;

type TaxAddressRecord = {
  address_line_1: string;
  address_line_2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
};

/** A full address for Stripe Tax, or null when a required part is missing. */
function toTaxAddressRecord(addr: any): TaxAddressRecord | null {
  const part = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const line1 = part(addr?.address_line_1);
  const city = part(addr?.city);
  const state = part(addr?.state);
  const postal = part(addr?.postal_code);
  const country = part(addr?.country);
  if (!line1 || !city || !state || !postal || !country) return null;
  return {
    address_line_1: line1,
    address_line_2: part(addr?.address_line_2) || null,
    city,
    state,
    postal_code: postal,
    country,
  };
}

const ADDRESS_COUNTRY_QUERY = `
  query GetAddressCountry($addressId: uuid!) {
    addresses_by_pk(id: $addressId) {
      country
      state
      latitude
      longitude
      address_line_1
      address_line_2
      city
      postal_code
    }
  }
`;

@Injectable()
export class CheckoutPreflightService {
  private readonly logger = new Logger(CheckoutPreflightService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly paymentRoutingService: PaymentRoutingService,
    private readonly mobilePaymentsService: MobilePaymentsService,
    private readonly mobilePaymentPhonesService: MobilePaymentPhonesService,
    private readonly loyaltyService: LoyaltyService,
    private readonly configService: ConfigService,
    private readonly taxCheckoutBuilder: StripeTaxCheckoutBuilderService,
    private readonly deliveryAvailabilityService: DeliveryAvailabilityService,
    private readonly metaConversionsService: MetaConversionsService,
    private readonly fulfillmentPromiseService: FulfillmentPromiseService,
    private readonly fxEstimateService: FxEstimateService,
    private readonly depositCalculationService: DepositCalculationService,
    private readonly serviceFeeService: ServiceFeeService,
    private readonly variantInventory: VariantInventoryService,
    private readonly ordersService: OrdersService,
    @Optional()
    private readonly purchaseCreditsService?: PurchaseCreditsService,
    @Optional()
    private readonly dedicatedCheckoutCoverage?: DedicatedCheckoutCoverageService,
    @Optional()
    private readonly itemPriceNegotiationsService?: ItemPriceNegotiationsService,
    @Optional()
    private readonly taxCalculationService?: StripeTaxCalculationService,
    @Optional()
    private readonly cashAtPickupService?: CashAtPickupService,
    @Optional()
    private readonly paymentMethodFeeConfigService?: PaymentMethodFeeConfigService,
    @Optional()
    private readonly eligibleAgentsQueryService?: EligibleAgentsQueryService,
    @Optional()
    private readonly deliveryConfigService?: DeliveryConfigService,
    @Optional()
    private readonly agentCashLedgerService?: AgentCashLedgerService
  ) {}

  private async hasAvailableInternalAgentForCashDelivery(params: {
    group: { inventoryRows: any[] };
    currency: string;
    sellerCountry: string;
    sellerState: string;
  }): Promise<boolean> {
    if (!this.eligibleAgentsQueryService) return false;
    const loc = params.group.inventoryRows?.[0]?.business_location;
    const lat = loc?.address?.latitude != null ? Number(loc.address.latitude) : null;
    const lon = loc?.address?.longitude != null ? Number(loc.address.longitude) : null;
    if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return false;
    }
    try {
      const radiusKm = this.deliveryConfigService
        ? await this.deliveryConfigService.getDeliveryAvailabilityRadiusKm(
            normalizeDeliveryCountryCode(params.sellerCountry)
          )
        : undefined;
      const candidates = await this.eligibleAgentsQueryService.findEligibleAgents({
        originLat: lat,
        originLon: lon,
        targetCountry: params.sellerCountry,
        targetState: params.sellerState,
        internalOnly: true,
        maxDistanceKm: radiusKm,
      });
      if (candidates.length === 0) return false;
      if (!this.agentCashLedgerService) return true;
      const blocked = await this.agentCashLedgerService.getBlockedAgentIds(
        candidates.map((c) => c.agentId),
        params.currency
      );
      return candidates.some((c) => !blocked.has(c.agentId));
    } catch (error) {
      this.logger.warn(
        `Cash at delivery internal agent check failed: ${error instanceof Error ? error.message : String(error)}`
      );
      return false;
    }
  }

  private async safeUserId(): Promise<string | null> {
    try {
      const user = await this.hasuraUserService.getUser();
      return user?.id ?? null;
    } catch {
      return null;
    }
  }

  private async previewPurchaseCredits(
    userId: string | null,
    groups: Array<{ business_id: string; subtotal: number; currency?: string }>
  ): Promise<{
    total: number;
    currency: string;
    allocations: Array<{
      amount: number;
      applicability: string;
      businessId: string | null;
    }>;
  } | null> {
    if (!userId || !this.purchaseCreditsService || groups.length === 0) return null;
    const currency = groups[0].currency;
    if (!currency) return null;
    const lines = groups.map((group) => ({
      businessId: group.business_id,
      subtotal: Number(group.subtotal || 0),
    }));
    const maxTotal = lines.reduce((sum, line) => sum + line.subtotal, 0);
    if (maxTotal <= 0) return null;
    const plan = await this.purchaseCreditsService.plan({
      userId,
      currency,
      lines,
      maxTotal,
    });
    return {
      total: plan.total,
      currency,
      allocations: plan.allocations.map((row) => ({
        amount: row.amount,
        applicability: row.applicability,
        businessId: row.businessId,
      })),
    };
  }

  private walletCoversDue(
    paymentTiming: string | undefined,
    walletBalance: number,
    gross: number,
    discount: number,
    credits: number
  ): boolean {
    if (paymentTiming === 'pay_at_delivery' || paymentTiming === 'pay_at_pickup') {
      return false;
    }
    const payable = Math.max(0, Number((gross - discount).toFixed(2)));
    const applied = Math.min(Math.max(0, credits), payable);
    const due = Math.max(0, Number((payable - applied).toFixed(2)));
    return walletBalance >= due;
  }

  async resolve(
    dto: CheckoutPreflightDto,
    isAuthenticated: boolean,
    meta?: {
      externalId?: string;
      clientIpAddress?: string;
      clientUserAgent?: string;
      actionSource?: 'website' | 'app' | 'other';
      allowUserEnrichment?: boolean;
    }
  ): Promise<CheckoutPreflightResponseDto> {
    const blockers: CheckoutBlockerDto[] = [];
    const missingItems = this.rejectMissingItems(dto, blockers);
    if (missingItems) return missingItems;

    const fulfillment: 'delivery' | 'pickup' | 'shipping' =
      dto.fulfillment_method === 'shipping'
        ? 'shipping'
        : dto.fulfillment_method === 'pickup' ||
            dto.payment_timing === 'pay_at_pickup'
          ? 'pickup'
          : 'delivery';

    // -----------------------------------------------------------------------
    // 1. Load inventory
    // -----------------------------------------------------------------------
    const ids = dto.items.map((i) => i.business_inventory_id);
    let inventories: any[] = [];
    try {
      const result = await this.hasuraSystemService.executeQuery(
        BUSINESS_INVENTORY_PREFLIGHT_QUERY,
        { ids }
      );
      inventories = result.business_inventory ?? [];
    } catch (err: any) {
      this.logger.error('Preflight inventory fetch failed', err?.message);
      blockers.push({
        code: 'INVENTORY_FETCH_FAILED',
        message: 'Could not load product information. Please try again.',
      });
      return this.earlyExit(blockers, dto);
    }

    if (inventories.length === 0) {
      blockers.push({
        code: 'INVENTORY_NOT_FOUND',
        message: 'One or more items are not available.',
      });
      return this.earlyExit(blockers, dto);
    }

    // -----------------------------------------------------------------------
    // 2. Build a map for quick lookup & derive seller countries
    // -----------------------------------------------------------------------
    const inventoryById = new Map<string, any>(
      inventories.map((inv: any) => [inv.id, inv])
    );

    const stripeCountries = await fetchStripeEnabledCountries(
      this.hasuraSystemService
    );

    // Check all requested items are found and active
    for (const line of dto.items) {
      const inv = inventoryById.get(line.business_inventory_id);
      if (!inv) {
        blockers.push({
          code: 'ITEM_NOT_FOUND',
          message: `Item ${line.business_inventory_id} was not found or is unavailable.`,
        });
      } else if (!inv.is_active) {
        blockers.push({
          code: 'ITEM_UNAVAILABLE',
          message: `${inv.item?.name ?? 'An item'} is not currently available.`,
        });
      } else if (inv.item?.moderation_status !== 'approved') {
        // F-M7: draft/pending/rejected items are hidden from browse; never sellable
        blockers.push({
          code: 'ITEM_UNAVAILABLE',
          message: `${inv.item?.name ?? 'An item'} is not currently available.`,
        });
      } else if (inv.item?.export_available === true) {
        blockers.push({
          code: 'EXPORT_AVAILABLE_ITEM',
          message: `${inv.item?.name ?? 'An item'} cannot be purchased. Submit interest instead.`,
        });
      } else if (inv.business_location?.is_active !== true) {
        blockers.push({
          code: 'ITEM_UNAVAILABLE',
          message: `${inv.item?.name ?? 'An item'} is not currently available.`,
        });
      } else if (
        !isLocationPurchaseEnabled(inv.business_location, stripeCountries)
      ) {
        blockers.push({
          code: 'LOCATION_PAYMENTS_COMING_SOON',
          message: `${inv.item?.name ?? 'An item'} is not available for purchase yet. Payments at this location are coming soon.`,
        });
      } else {
        const foodBlock = checkFoodOrderable(inv);
        if (foodBlock) blockers.push(foodBlock);
      }
    }

    if (blockers.length > 0) return this.earlyExit(blockers, dto);

    // Order creation applies reserved prices to the inventory row the buyer submitted.
    // Retargeting only selects the stock row, so keep the submitted row for preview pricing.
    const submittedInventoryIds = new WeakMap<object, string>();
    for (const line of dto.items) {
      submittedInventoryIds.set(line, line.business_inventory_id);
    }
    const negotiationInventoryId = (
      line: object & { business_inventory_id: string }
    ): string => submittedInventoryIds.get(line) ?? line.business_inventory_id;

    await this.variantInventory.retargetLines(dto.items, inventoryById);

    // -----------------------------------------------------------------------
    // 3. Derive per-business groups
    // -----------------------------------------------------------------------
    const businessMap = new Map<
      string,
      {
        businessId: string;
        ownerId: string;
        sellerCountry: string;
        sellerState: string;
        businessLocationId: string;
        businessName: string;
        items: typeof dto.items;
        inventoryRows: any[];
      }
    >();

    for (const line of dto.items) {
      const inv = inventoryById.get(line.business_inventory_id)!;
      const businessId: string = inv.business_location?.business_id;
      const ownerId: string = inv.business_location?.business?.user?.id ?? '';
      // Item country is the listing location; owner country is only a fallback.
      const sellerCountry: string =
        resolveItemCountry(
          inv.business_location?.address?.country,
          inv.business_location?.business?.user?.country
        ) ?? '';
      const sellerState: string = (
        inv.business_location?.address?.state ?? ''
      ).trim();
      const businessLocationId: string = inv.business_location?.id ?? '';
      const businessName: string = inv.business_location?.business?.name ?? '';

      if (!businessMap.has(businessId)) {
        businessMap.set(businessId, {
          businessId,
          ownerId,
          sellerCountry,
          sellerState,
          businessLocationId,
          businessName,
          items: [],
          inventoryRows: [],
        });
      }
      businessMap.get(businessId)!.items.push(line);
      businessMap.get(businessId)!.inventoryRows.push(inv);
    }

    for (const [, group] of businessMap) {
      const checkoutGateEnabled =
        this.configService.get<Configuration['merchantLifecycle']>(
          'merchantLifecycle'
        )?.checkoutGateEnabled !== false;
      if (!checkoutGateEnabled) continue;

      const canAccept =
        group.inventoryRows[0]?.business_location?.business?.can_accept_orders ===
        true;
      if (!canAccept) {
        const label = group.businessName || 'This merchant';
        blockers.push({
          code: 'MERCHANT_NOT_ACCEPTING_ORDERS',
          message: `${label} is currently completing account setup and is not yet accepting orders.`,
        });
      }
    }

    for (const [, group] of businessMap) {
      const loc = group.inventoryRows[0]?.business_location;
      const paused =
        pauseSwitchBlocks(loc?.business?.accepting_orders, loc?.business?.paused_until) ||
        pauseSwitchBlocks(loc?.accepting_orders, loc?.paused_until);
      if (!paused) continue;
      const label = group.businessName || 'This merchant';
      blockers.push({
        code: 'MERCHANT_PAUSED',
        message: `${label} is temporarily not accepting orders. Please try again later.`,
      });
    }

    if (blockers.length > 0) return this.earlyExit(blockers, dto);

    // -----------------------------------------------------------------------
    // 4. Country mismatch: seller vs guest shopping country
    // -----------------------------------------------------------------------
    const sellerCountries = [
      ...new Set([...businessMap.values()].map((g) => g.sellerCountry).filter(Boolean)),
    ];

    const guestCountry = (dto.provisional_country ?? '').trim().toUpperCase();

    if (guestCountry && sellerCountries.length > 0) {
      const mismatchedCountries = sellerCountries.filter((c) => c !== guestCountry);
      if (mismatchedCountries.length > 0) {
        const countryNames = mismatchedCountries.join(', ');
        blockers.push({
          code: 'UNSUPPORTED_COUNTRY_COMBINATION',
          message: `The selected items are only available for delivery within ${countryNames}. Your shopping country is ${guestCountry}.`,
        });
      }
    }

    // Mixed-country cart
    if (sellerCountries.length > 1) {
      blockers.push({
        code: 'MIXED_COUNTRY_CART',
        message:
          'Your cart contains items from different countries. Please check out items from one country at a time.',
      });
    }

    // -----------------------------------------------------------------------
    // 5. Delivery country validation
    // -----------------------------------------------------------------------
    const dropOff = await this.loadDropOff(dto.delivery_address_id);
    let deliveryCountry: string | null = null;

    if (dropOff.country && this.needsShipToAddress(fulfillment)) {
      deliveryCountry = dropOff.country;
      this.pushCountryMismatch(blockers, deliveryCountry, sellerCountries);
    }

    // -----------------------------------------------------------------------
    // 6. Resolve payment rail per seller group
    // -----------------------------------------------------------------------
    const payerCountry = await this.resolvePayerCountry(dto, isAuthenticated);
    const fulfillmentCountry =
      isoCountryCode(deliveryCountry) ??
      isoCountryCode(guestCountry) ??
      isoCountryCode(sellerCountries[0]);

    const groupRails = new Map<string, 'stripe' | 'mobile_money'>();
    let diasporaRailSource: 'seller' | 'payer' = 'seller';
    for (const [businessId, group] of businessMap) {
      // Resolve rail from the seller's country (already on the inventory row),
      // not via a user-level address lookup which can miss records. A payer
      // billing from a Stripe country can also unlock Stripe for a
      // mobile-money merchant — see PaymentRoutingService.resolveOrderRail.
      const resolution = await this.paymentRoutingService.resolveOrderRail({
        sellerCountry: group.sellerCountry || null,
        payerCountry,
      });
      if (resolution.isDiaspora) diasporaRailSource = 'payer';
      groupRails.set(businessId, resolution.rail);
    }
    const isDiaspora = diasporaRailSource === 'payer';

    this.collectRecipientBlockers(dto, fulfillmentCountry, blockers, isDiaspora);
    if (
      isDiaspora &&
      this.needsShipToAddress(fulfillment) &&
      !dto.delivery_address_id?.trim()
    ) {
      blockers.push({
        code: DIASPORA_ERROR_CODES.recipientAddressRequired,
        message:
          'Select or enter the recipient address in the destination country.',
      });
    }
    if (isDiaspora && (dto.payment_timing ?? 'pay_now') !== 'pay_now') {
      blockers.push({
        code: DIASPORA_ERROR_CODES.requiresPayNow,
        message:
          'Orders paid from abroad must be paid online at checkout. Pay at delivery and pay at pickup are not available.',
      });
    }

    // Determine overall checkout method (all groups must agree, or we pick dominant)
    const rails = [...groupRails.values()];
    const allStripe = rails.every((r) => r === 'stripe');
    const anyStripe = rails.some((r) => r === 'stripe');
    const anyMoMo = rails.some((r) => r === 'mobile_money');

    if (anyStripe && anyMoMo) {
      // Mixed-rail cart is only a blocker if there are multiple groups; single-group carts always have a single rail
      if (businessMap.size > 1) {
        blockers.push({
          code: 'MIXED_PAYMENT_RAILS',
          message:
            'Your cart contains items from sellers that use different payment methods. Please check out items from one seller at a time.',
        });
      }
    }

    const checkoutMethod: CheckoutMethod = allStripe
      ? CheckoutMethod.STRIPE
      : CheckoutMethod.MOBILE_MONEY;

    const verificationMethod: VerificationMethod =
      checkoutMethod === CheckoutMethod.STRIPE
        ? VerificationMethod.EMAIL
        : VerificationMethod.PHONE;

    // -----------------------------------------------------------------------
    // 7. Delivery availability per seller group (rule-based, reason-blind)
    // -----------------------------------------------------------------------
    const availabilityByBusiness =
      await this.evaluateGroupsDeliveryAvailability(
        businessMap,
        dto,
        dropOff.coords,
        dropOff.country
      );

    // -----------------------------------------------------------------------
    // 8. Build per-group summaries
    // -----------------------------------------------------------------------
    const groups: CheckoutGroupDto[] = [];
    let requiresPaymentPhoneOverall = false;
    const cookedFoodClosedMeta = new Map<
      string,
      {
        timezone: string;
        operatingHours: unknown;
        foodSlots: FoodAvailabilitySlot[];
      }
    >();

    for (const [businessId, group] of businessMap) {
      const rail = groupRails.get(businessId) ?? 'mobile_money';
      const railRequiresPhone =
        rail === 'mobile_money' ||
        dto.payment_timing === 'pay_at_delivery' ||
        dto.payment_timing === 'pay_at_pickup';

      const currency: string = group.inventoryRows[0]?.item?.currency ?? 'XAF';

      // Payment timings allowed
      const allPayOnDelivery = group.inventoryRows.every(
        (inv: any) => inv.item?.pay_on_delivery_enabled === true
      );
      const allPayAtPickup = linesPickupEligible(
        group.inventoryRows.map((inv: any) => inv.item)
      );
      const allShippingEnabled = group.inventoryRows.every(
        (inv: any) =>
          inv.item?.shipping_enabled === true &&
          this.isValidShippingPrice(inv.item?.shipping_price)
      );

      const hasActiveOnlineRail =
        typeof this.paymentRoutingService.hasActiveOnlinePaymentRail ===
        'function'
          ? await this.paymentRoutingService.hasActiveOnlinePaymentRail(
              group.sellerCountry
            )
          : true;
      const cashOnlyMarket = !hasActiveOnlineRail;
      const groupLocation = group.inventoryRows[0]?.business_location;
      const groupPricingModes = [
        ...new Set(
          group.inventoryRows.map((row: any) =>
            normalizeCommissionPricingMode(
              row.business_location?.commission_pricing_mode
            )
          )
        ),
      ];
      if (groupPricingModes.length > 1) {
        blockers.push({
          code: 'MIXED_COMMISSION_PRICING_MODES',
          message:
            'Items from store locations with different commission pricing modes cannot be combined in the same order.',
        });
      }
      const groupPricingMode: CommissionPricingMode =
        groupPricingModes[0] ?? 'added_to_price';
      const locationCashEnabled = isLocationCashAtPickupEnabled(
        groupLocation,
        hasActiveOnlineRail
      );
      const cashAtPickupRequested = isCashAtPickupRequested(dto);
      const cashAtPickupEligible =
        !isDiaspora && allPayAtPickup && locationCashEnabled;
      const cashAtPickupActive =
        (cashAtPickupRequested || (cashOnlyMarket && fulfillment === 'pickup')) &&
        fulfillment === 'pickup' &&
        !isDiaspora;

      const mappedPayAtDelivery = isLegacyPayAtDeliveryRequest({
        input: dto,
        fulfillment,
        rail,
        isDiaspora,
        payAfterConfirm:
          (fulfillment === 'delivery' &&
            rail === 'mobile_money' &&
            anyLocationPayAtConfirm(group.inventoryRows) &&
            (await this.isMarketFlagEnabled(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY, null))) ||
          isCookedFoodFulfillmentOrder({
            fulfillmentMethod: fulfillment,
            itemFlags: group.inventoryRows.map((row: any) => row.item),
          }),
      });
      const cashAtDeliveryRequested =
        isCashAtDeliveryRequested(dto) || mappedPayAtDelivery;
      // Card/Stripe-rail sellers never offer any payment-at-delivery option.
      const cashAtDeliverySupportedByRail = rail === 'mobile_money';
      const internalAgentAvailableForCashDelivery =
        cashAtDeliverySupportedByRail && !isDiaspora && fulfillment !== 'shipping'
          ? await this.hasAvailableInternalAgentForCashDelivery({
              group,
              currency,
              sellerCountry: fulfillmentCountry ?? '',
              sellerState: groupLocation?.address?.state ?? '',
            })
          : false;
      const cashAtDeliveryEligible =
        cashAtDeliverySupportedByRail &&
        !isDiaspora &&
        fulfillment !== 'shipping' &&
        internalAgentAvailableForCashDelivery;
      const cashAtDeliveryActive =
        cashAtDeliverySupportedByRail &&
        cashAtDeliveryRequested &&
        fulfillment === 'delivery' &&
        !isDiaspora;

      if (!cashAtPickupActive && !cashAtDeliveryActive && railRequiresPhone) {
        requiresPaymentPhoneOverall = true;
      }

      if (cashAtDeliveryRequested && fulfillment !== 'delivery') {
        blockers.push({
          code: 'CASH_AT_DELIVERY_DELIVERY_ONLY',
          message:
            'Cash at Delivery is only available for delivery orders.',
        });
      } else if (cashAtDeliveryRequested && isDiaspora) {
        blockers.push({
          code: 'CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED',
          message:
            'Cash at Delivery is not available for diaspora orders paid from abroad.',
        });
      } else if (cashAtDeliveryRequested && !cashAtDeliverySupportedByRail) {
        blockers.push({
          code: 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED',
          message: 'Cash at Delivery is not available for card payment sellers.',
        });
      } else if (cashAtDeliveryRequested && !internalAgentAvailableForCashDelivery) {
        blockers.push({
          code: CASH_AT_DELIVERY_NO_INTERNAL_AGENT,
          message:
            'Cash at Delivery is currently unavailable because no internal delivery agent is available nearby.',
        });
      }

      if (cashAtPickupRequested && fulfillment !== 'pickup') {
        blockers.push({
          code: 'CASH_AT_PICKUP_PICKUP_ONLY',
          message:
            'Cash at Pickup is only available for store pickup and eat-in orders.',
        });
      } else if (cashAtPickupRequested && isDiaspora) {
        blockers.push({
          code: 'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED',
          message:
            'Cash at Pickup is not available for diaspora orders paid from abroad.',
        });
      } else if (cashAtPickupRequested && !locationCashEnabled) {
        blockers.push({
          code: 'CASH_AT_PICKUP_NOT_ENABLED',
          message: `Cash at Pickup is not enabled at ${group.businessName || 'this store'}.`,
        });
      }
      if (cashOnlyMarket && fulfillment !== 'pickup' && !(fulfillment === 'delivery' && cashAtDeliveryEligible)) {
        blockers.push({
          code: 'CASH_ONLY_MARKET_PICKUP_ONLY',
          message:
            'Online delivery payment is not yet available in this market. Please select Store Pickup or Eat-In with Cash at Pickup.',
        });
      }
      
      // Check momo_pay_now_delivery_enabled flag for this fulfillment country
      const momoPayNowDeliveryEnabled = await this.isMarketFlagEnabled(
        'momo_pay_now_delivery_enabled',
        fulfillmentCountry
      );
      
      // Per-location pay-at-confirm (kill switch on, any line's location flagged):
      // MoMo pay-before-delivery is allowed even where the market flag is off.
      const locationPayAfter =
        rail === 'mobile_money' &&
        !isDiaspora &&
        fulfillment !== 'shipping' &&
        anyLocationPayAtConfirm(group.inventoryRows) &&
        (await this.isMarketFlagEnabled(
          PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY,
          null
        ));

      const allowedPaymentTimings: Array<'pay_now' | 'pay_at_delivery' | 'pay_at_pickup'> = [];
      
      // Add pay_now if:
      // - Rail is Stripe (always allowed), OR
      // - Rail is MoMo AND (fulfillment is NOT delivery OR flag is enabled)
      if (
        rail === 'stripe' ||
        (rail === 'mobile_money' &&
          (fulfillment !== 'delivery' ||
            momoPayNowDeliveryEnabled ||
            locationPayAfter))
      ) {
        allowedPaymentTimings.push('pay_now');
      }
      
      if (
        rail !== 'stripe' &&
        (cashAtDeliveryEligible ||
          (allPayOnDelivery &&
            (locationPayAfter ||
              isCookedFoodFulfillmentOrder({
                fulfillmentMethod: fulfillment,
                itemFlags: group.inventoryRows.map((row: any) => row.item),
              }))))
      ) allowedPaymentTimings.push('pay_at_delivery');
      if (allPayAtPickup && rail !== 'stripe') allowedPaymentTimings.push('pay_at_pickup');

      // Does delivery have ANY payable method for this group? Independent of the
      // requested fulfillment (the allowed list above is built for the requested one):
      // card rail, MoMo pay-now (market flag or flagged location), or pay at delivery.
      // When false the only thing a shopper could pay with is pay_at_pickup, which
      // createOrder rejects for delivery, so delivery must not be offered at all.
      // locationPayAfter is false for a shipping request, so evaluate the location
      // rule again here without the shipping exclusion.
      const deliveryLocationPayAfter =
        locationPayAfter ||
        (rail === 'mobile_money' &&
          !isDiaspora &&
          anyLocationPayAtConfirm(group.inventoryRows) &&
          (await this.isMarketFlagEnabled(
            PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY,
            null
          )));

      // Safety: If no payment timings available (shouldn't happen in valid config), block checkout
      if (allowedPaymentTimings.length === 0) {
        blockers.push({
          code: 'NO_PAYMENT_TIMING_AVAILABLE',
          message: `No payment options are available for items from ${group.businessName || businessId}. Please contact support.`,
        });
      }

      // Validate requested payment timing
      // When omitted, prefer PAD/pickup over pay_now if those are available
      const requestedTiming =
        dto.payment_timing ??
        (allowedPaymentTimings.includes('pay_at_delivery')
          ? 'pay_at_delivery'
          : allowedPaymentTimings.includes('pay_at_pickup')
            ? 'pay_at_pickup'
            : 'pay_now');
      if (requestedTiming === 'pay_at_delivery' && !allPayOnDelivery && !cashAtDeliveryActive) {
        blockers.push({
          code: 'PAY_AT_DELIVERY_UNAVAILABLE',
          message: `Pay at delivery is not available for all items from ${group.businessName || businessId}.`,
        });
      }
      if (requestedTiming === 'pay_at_pickup' && !allPayAtPickup) {
        blockers.push({
          code: 'PAY_AT_PICKUP_UNAVAILABLE',
          message: `Pay at pickup is not available for all items from ${group.businessName || businessId}.`,
        });
      }
      if (
        requestedTiming === 'pay_at_delivery' &&
        rail === 'stripe' &&
        !(cashAtDeliveryRequested && fulfillment === 'delivery')
      ) {
        blockers.push({
          code: 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED',
          message: `Pay at delivery is not supported for card payment sellers.`,
        });
      }
      if (requestedTiming === 'pay_at_pickup' && rail === 'stripe' && !cashAtPickupActive) {
        blockers.push({
          code: 'PAY_AT_PICKUP_STRIPE_NOT_SUPPORTED',
          message: `Pay at pickup is not supported for card payment sellers. Pay online when placing your order.`,
        });
      }
      if (fulfillment === 'pickup' && !allPayAtPickup) {
        blockers.push({
          code: 'PICKUP_UNAVAILABLE',
          message: `Store pickup is not available for all items from ${group.businessName || businessId}.`,
        });
      }
      if (fulfillment === 'shipping' && !allShippingEnabled) {
        blockers.push({
          code: 'SHIPPING_UNAVAILABLE',
          message: `Carrier shipping is not available for all items from ${group.businessName || businessId}.`,
        });
      }
      if (fulfillment === 'shipping' && requestedTiming !== 'pay_now') {
        blockers.push({
          code: 'SHIPPING_REQUIRES_PAY_NOW',
          message: `Carrier shipping requires payment at checkout (pay online).`,
        });
      }

      // Stock validation
      const quantityByInv = sumStockUnitsByInventory(
        group.items,
        inventoryById
      );
      for (const inv of group.inventoryRows) {
        const requested = quantityByInv.get(inv.id) ?? 0;
        if (
          !cookedFoodIgnoresStock(
            inv.item?.item_sub_category?.item_category?.name,
            inv.item?.is_cooked_food
          ) &&
          requested > inv.computed_available_quantity
        ) {
          blockers.push({
            code: 'INSUFFICIENT_STOCK',
            message: `Insufficient stock for ${inv.item?.name ?? inv.id}. Available: ${inv.computed_available_quantity}, requested: ${requested}.`,
          });
        }
      }
      this.pushMaxOrderBlockers(group.inventoryRows, quantityByInv, blockers);

      let mobileMoneyProvider: string | null = null;
      if (rail === 'mobile_money') {
        mobileMoneyProvider = await this.mobilePaymentsService.getProviderForCountry(
          group.sellerCountry
        );
      }

      if (rail === 'mobile_money' && !cashAtPickupActive && dto.phone_number?.trim() && group.sellerCountry) {
        const phoneOk = validatePhoneNumber(
          dto.phone_number.trim(),
          group.sellerCountry
        ).isValid;
        if (!phoneOk) {
          blockers.push({
            code: 'MOBILE_MONEY_PHONE_UNSUPPORTED',
            message: `The phone number provided is not supported for Mobile Money payments in ${group.sellerCountry}.`,
          });
        }
      }

      // Build item lines
      const preflightUserId = await this.safeUserId();
      const negotiatedHoldsMap =
        this.itemPriceNegotiationsService && preflightUserId
          ? await this.itemPriceNegotiationsService.findActiveNegotiatedPricesForCheckout(
              preflightUserId,
              group.items.map((l) => negotiationInventoryId(l))
            )
          : new Map();
      const preflightNow = new Date();
      const totalRequestedQtyByInvId = new Map<string, number>();
      for (const l of group.items) {
        const id = negotiationInventoryId(l);
        const hold = negotiatedHoldsMap.get(id);
        if (!hold) continue;
        try {
          const variant = this.resolveVariantForOrderParity(
            l.item_variant_id,
            inventoryById.get(id)
          );
          if (!negotiatedLineMatches(hold, negotiatedLineIdentity(id, variant))) {
            continue;
          }
          totalRequestedQtyByInvId.set(
            id,
            (totalRequestedQtyByInvId.get(id) ?? 0) + l.quantity
          );
        } catch {
          // The line loop below reports invalid variants as blockers.
        }
      }
      const itemLines: CheckoutItemLineDto[] = [];
      const taxPreviewLines: CheckoutTaxPreviewLineInput[] = [];
      for (const line of group.items) {
        const inv = inventoryById.get(line.business_inventory_id)!;
        try {
          const variant = this.resolveVariantForOrderParity(
            line.item_variant_id,
            inv
          );
          // Net pricing: stored prices are merchant prices; the buyer sees merchant
          // price + commission (same rounding as order create). A launch-promo order is
          // charged without commission at create, so it can only come out lower.
          // Pickup / eat-in pay the pickup rate, exactly like order create
          // (listingCommissionBpsFor -> getItemCommissionPercent).
          const listedUnitPrice = resolveEffectiveUnitPrice({
            inventorySellingPrice: inv.selling_price,
            variant,
            overrides: inv.variant_price_overrides ?? [],
          });
          const linePricingMode = normalizeCommissionPricingMode(
            inv.business_location?.commission_pricing_mode
          );
          const lineBps = listingCommissionBpsFor(inv.commission_bps, fulfillment);
          const listedBuyerUnit = cashAtPickupActive
            ? Number(listedUnitPrice)
            : clientUnitPrice(
                listedUnitPrice,
                lineBps,
                currency,
                resolveLegacyClientAnchor({
                  inventory: inv,
                  variant,
                  overrides: inv.variant_price_overrides ?? [],
                }),
                linePricingMode
              );
          const negotiationId = negotiationInventoryId(line);
          let negotiatedLine = negotiatedLineIdentity(negotiationId, variant);
          if (negotiationId !== line.business_inventory_id) {
            negotiatedLine = negotiatedLineIdentity(
              negotiationId,
              this.resolveVariantForOrderParity(
                line.item_variant_id,
                inventoryById.get(negotiationId)
              )
            );
          }
          const negotiatedBuyerUnit = resolveApplicableNegotiatedPrice({
            hold: negotiatedHoldsMap.get(negotiationId),
            requestedQuantity:
              totalRequestedQtyByInvId.get(negotiationId) ?? line.quantity,
            currency,
            listedBuyerPrice: listedBuyerUnit,
            now: preflightNow,
            line: negotiatedLine,
          });
          const unitPrice = negotiatedBuyerUnit ?? listedBuyerUnit;
          const merchantUnitPrice =
            negotiatedBuyerUnit != null
              ? cashAtPickupActive
                ? negotiatedBuyerUnit
                : computeMerchantNetForOffer({
                    offeredBuyerPrice: negotiatedBuyerUnit,
                    commissionRateBps: lineBps,
                    currency,
                    pricingMode: linePricingMode,
                  })
              : cashAtPickupActive
                ? Number(listedUnitPrice)
                : merchantUnitPriceFromListed(
                    listedUnitPrice,
                    lineBps,
                    currency,
                    linePricingMode
                  );
          itemLines.push({
            business_inventory_id: line.business_inventory_id,
            quantity: line.quantity,
            item_variant_id: line.item_variant_id ?? variant?.id,
            unit_price: unitPrice,
            line_total: unitPrice * line.quantity,
            item_name: inv.item?.name,
            seller_country: group.sellerCountry,
          });
          taxPreviewLines.push({
            business_inventory_id: line.business_inventory_id,
            item_variant_id: line.item_variant_id ?? variant?.id,
            name: inv.item?.name ?? 'Item',
            quantity: line.quantity,
            merchantUnitPrice: Number(merchantUnitPrice),
            buyerUnitPrice: unitPrice,
            taxCode: stripeTaxCodeForOrderLine(
              inv.item?.stripe_tax_code_id,
              inv.item?.is_cooked_food === true,
              {
                categoryName: inv.item?.item_sub_category?.item_category?.name,
                subCategoryName: inv.item?.item_sub_category?.name,
                itemName: inv.item?.name,
              }
            ),
          });
        } catch (error: any) {
          blockers.push({
            code: error?.response?.error || error?.error || 'ITEM_VARIANT_INVALID',
            message:
              error?.response?.message ||
              error?.message ||
              'Selected variant is invalid for this product.',
          });
        }
      }
      if (itemLines.length === 0 && group.items.length > 0) {
        continue;
      }

      const subtotal = itemLines.reduce((s, l) => s + l.line_total, 0);

      // Delivery/shipping fee estimate
      let deliveryFee: number | null = null;
      let shippingFee: number | null = null;
      let isFirstOrderClient: boolean | undefined = undefined;
      let deliveryFeeEstimated: boolean | undefined = undefined;
      
      if (fulfillment === 'shipping') {
        // Calculate shipping fee: sum of all item shipping prices * quantities
        shippingFee = 0;
        for (const line of group.items) {
          const inv = inventoryById.get(line.business_inventory_id)!;
          const itemShippingPrice = inv.item?.shipping_price ?? 0;
          shippingFee += itemShippingPrice * line.quantity;
        }
      } else if (dto.delivery_address_id && fulfillment === 'delivery' && isAuthenticated) {
        const quote = await this.quoteDeliveryFee({
          group,
          addressId: dto.delivery_address_id,
          requiresFastDelivery: dto.requires_fast_delivery === true,
          subtotal,
          commissionPricingMode: groupPricingMode,
        });
        if (quote) {
          deliveryFee = quote.deliveryFee;
          isFirstOrderClient = quote.isFirstOrderClient;
          deliveryFeeEstimated = quote.method === 'flat_fee';
        }
      }

      const totalFee = shippingFee ?? deliveryFee ?? 0;
      const serviceFee = await this.quotedServiceFee({
        cashAtPickup: cashAtPickupActive,
        sellerCountry: group.sellerCountry,
        currency,
        rail,
        chargeBase: subtotal + totalFee,
      });
      const grandTotal = subtotal + totalFee + serviceFee;
      const cashDeliveryMaxAmount = cashAtDeliveryEligible
        ? this.agentCashLedgerService
          ? await this.agentCashLedgerService.getMaxOrderAmount(
              currency,
              fulfillmentCountry
            )
          : defaultCashAtDeliveryMaxOrderAmount(currency)
        : null;
      const cashDeliveryCapCheck = checkCashAtDeliveryMaxOrderAmount(
        grandTotal,
        cashDeliveryMaxAmount
      );
      const cashAtDeliveryEligibleWithCap =
        cashAtDeliveryEligible && !cashDeliveryCapCheck.exceeded;
      if (cashDeliveryCapCheck.exceeded && !cashAtDeliveryEligibleWithCap) {
        const cooked = isCookedFoodFulfillmentOrder({
          fulfillmentMethod: fulfillment,
          itemFlags: group.inventoryRows.map((row: any) => row.item),
        });
        if (!cooked && !locationPayAfter) {
          const index = allowedPaymentTimings.indexOf('pay_at_delivery');
          if (index >= 0) allowedPaymentTimings.splice(index, 1);
        }
      }
      if (cashAtDeliveryActive && cashDeliveryCapCheck.exceeded && cashDeliveryCapCheck.maxAmount != null) {
        blockers.push({
          code: CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED,
          message: `Cash at Delivery is available for orders up to ${cashDeliveryCapCheck.maxAmount} ${currency}.`,
        });
      }
      const cashCapCheck = checkMaxCashOrderAmount(
        grandTotal,
        groupLocation?.max_cash_order_amount
      );
      if (cashAtPickupActive && cashCapCheck.exceeded) {
        blockers.push({
          code: 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
          message: `This store accepts Cash at Pickup up to ${cashCapCheck.maxAmount} ${currency}.`,
        });
      }
      const taxPreview = await this.previewGroupTax({
        rail,
        fulfillment,
        paymentTiming: dto.payment_timing,
        dropOffTaxAddress: dropOff.taxAddress,
        location: group.inventoryRows[0]?.business_location,
        currency,
        lines: taxPreviewLines,
        serviceFee,
      });

      const requestedOrAvailableTiming = dto.payment_timing ?? 
        (allowedPaymentTimings.includes('pay_at_delivery') ? 'pay_at_delivery' :
         allowedPaymentTimings.includes('pay_at_pickup') ? 'pay_at_pickup' : 'pay_now');

      // Cooked-food delivery/pickup: no reservation deposit (pay after confirm or full MoMo later).
      const groupIsCookedFood =
        isCookedFoodFulfillmentOrder({
          fulfillmentMethod: fulfillment,
          itemFlags: group.inventoryRows.map(
            (row: {
              item?: {
                is_cooked_food?: boolean | null;
                item_sub_category?: {
                  item_category?: { name?: string | null } | null;
                } | null;
              };
            }) => row.item
          ),
        });

      // Same predicate as createOrder. The preflight does not know the wallet balance
      // or the order total here, so wallet/zero are passed as false (unchanged behaviour).
      const groupIsCookedFoodPayAfter = resolvePayAfterConfirm({
        lines: group.inventoryRows.map((row: { item?: any }) => row.item),
        fulfillment,
        rail,
        canPayWithWallet: false,
        isZeroOrder: false,
        isDiaspora,
        locationPayAtConfirm: locationPayAfter,
      });

      const depositQuote = cashAtPickupActive
        ? null
        : this.quoteMomoItemDeposit({
        rail,
        // Pay-after (cooked or flagged location) never takes a reservation deposit.
        groupIsCookedFood: groupIsCookedFood || groupIsCookedFoodPayAfter,
        timing: requestedOrAvailableTiming,
        currency,
        orderTotal: grandTotal,
        lines: this.depositLinesForGroup(itemLines, inventoryById),
      });
      const depositRequired = !cashAtDeliveryActive && (depositQuote?.depositAmount ?? 0) > 0;

      const location = group.inventoryRows[0]?.business_location;
      const configuredPrep =
        this.configService.get<Configuration['order']>('order')
          ?.defaultEstimatedPrepMinutes ?? 30;
      const prepMinutes =
        typeof location?.business?.default_estimated_prep_minutes === 'number' &&
        location.business.default_estimated_prep_minutes > 0
          ? location.business.default_estimated_prep_minutes
          : configuredPrep;
      const timezone = await this.fulfillmentPromiseService.timezoneForCountry(
        group.sellerCountry
      );
      const groupHasCookedFood = anyLineIsCookedFood(
        group.inventoryRows.map((row: { item?: unknown }) => row.item as any)
      );
      const serving = checkoutServingWindow(group.inventoryRows);
      const foodSlots = serving.slots;
      const asap = this.fulfillmentPromiseService.evaluateAsap({
        operatingHours: location?.operating_hours,
        foodSlots: foodSlots.length > 0 ? foodSlots : undefined,
        servingSlotsRequired: serving.restaurant,
        prepMinutes,
        fulfillmentMethod: fulfillment,
        timezone,
        isFastDelivery: dto.requires_fast_delivery === true,
      });
      if (groupHasCookedFood || serving.restaurant) {
        cookedFoodClosedMeta.set(businessId, {
          timezone,
          operatingHours: location?.operating_hours,
          foodSlots,
        });
      }

      groups.push({
        business_id: businessId,
        business_name: group.businessName || undefined,
        currency,
        payment_rail: rail,
        allowed_payment_timings: allowedPaymentTimings,
        requires_payment_phone: !cashAtPickupActive && railRequiresPhone,
        seller_country: group.sellerCountry,
        seller_state: group.sellerState || undefined,
        business_location_id: group.businessLocationId || undefined,
        subtotal,
        delivery_fee: deliveryFee ?? shippingFee,
        delivery_fee_estimated: deliveryFeeEstimated,
        is_first_order_client: isFirstOrderClient,
        service_fee: serviceFee,
        total: grandTotal,
        deposit_required: depositRequired || undefined,
        deposit_amount: depositRequired ? depositQuote?.depositAmount : undefined,
        amount_due: depositRequired ? depositQuote?.amountDue : undefined,
        deposit_minimum_applied: depositRequired
          ? depositQuote?.minimumApplied
          : undefined,
        deposit_percent: depositRequired ? depositQuote?.percent : undefined,
        momo_pay_now_delivery_enabled: rail === 'mobile_money' && fulfillment === 'delivery' 
          ? momoPayNowDeliveryEnabled 
          : undefined,
        mobile_money_provider: mobileMoneyProvider,
        delivery_availability: await this.groupDeliveryAvailability(
          availabilityByBusiness.get(businessId),
          {
            group,
            rail,
            subtotal,
            currency,
            // Cooked food and pay-after-confirm groups are ASAP only.
            scheduleAllowed: !groupHasCookedFood && !groupIsCookedFoodPayAfter,
            verifiedAgentDelivery: dto.verified_agent_delivery === true,
            // Cooked-food groups keep their own pay-after path (createOrder lets
            // them pay_now for delivery without the market flag): never suppress.
            deliveryPayable:
              hasActiveOnlineRail &&
              deliveryHasPayableMethod({
              rail,
              momoPayNowDeliveryEnabled,
              locationPayAfter: deliveryLocationPayAfter,
              allPayOnDelivery: cashAtDeliveryEligible,
              cookedFoodOrPayAfter:
                groupHasCookedFood ||
                groupIsCookedFood ||
                groupIsCookedFoodPayAfter,
            }),
          }
        ),
        pickup_eligible: allPayAtPickup,
        shipping_eligible: allShippingEnabled,
        items: itemLines,
        ...(taxPreview ? { tax_preview: taxPreview } : {}),
        asap_available: asap.available,
        asap_disabled_reason: asap.reason,
        opens_at: asap.opensAt ?? null,
        estimated_prep_minutes: asap.estimatedPrepMinutes,
        estimated_ready_at: asap.estimatedReadyAt,
        estimated_fulfill_by: asap.estimatedFulfillBy,
        // Cooked food cannot be scheduled; never force a future slot.
        schedule_required:
          groupHasCookedFood || groupIsCookedFoodPayAfter
            ? false
            : asap.scheduleRequired,
        // ASAP only for cooked food and for pay-after-confirm groups (v1).
        schedule_allowed: !groupHasCookedFood && !groupIsCookedFoodPayAfter,
        pay_after_merchant_confirm_eligible: groupIsCookedFoodPayAfter,
        pay_after_agent_assigned_eligible: isPayAfterAgentAssignedCandidate({
          fulfillment,
          paymentTiming: requestedOrAvailableTiming,
          rail,
          isDiaspora,
          canPayWithWallet: false,
          isZeroOrder: false,
          isCashAtDelivery: cashAtDeliveryActive,
          isCashAtPickup: cashAtPickupActive,
          payAfterMerchantConfirm: groupIsCookedFoodPayAfter,
          isRestaurantLocation: group.inventoryRows.some(
            (row: { business_location?: { is_restaurant?: boolean | null } | null }) =>
              row.business_location?.is_restaurant === true
          ),
          cookedFoodFulfillment: groupIsCookedFood,
        }),
        all_cooked_food: groupIsCookedFood,
        cash_at_pickup_eligible: cashAtPickupEligible,
        cash_at_pickup_active: cashAtPickupActive,
        cash_at_delivery_eligible: cashAtDeliveryEligibleWithCap,
        cash_at_delivery_active: cashAtDeliveryActive,
        cash_at_delivery_max_order_amount: cashDeliveryCapCheck.maxAmount,
        cash_at_delivery_max_exceeded: cashDeliveryCapCheck.exceeded,
        cash_only_market: cashOnlyMarket,
        has_active_online_rail: hasActiveOnlineRail,
        max_cash_order_amount: cashCapCheck.maxAmount,
        // Eat in / take out choice: pickup-eligible group whose lines are all
        // sold by a restaurant location (same rule as createOrder).
        eat_in_eligible:
          allPayAtPickup &&
          linesAllowEatIn(
            group.inventoryRows.map((row: any) => ({
              ...row.item,
              location_is_restaurant:
                row.business_location?.is_restaurant === true,
            }))
          ),
      });
    }

    // -----------------------------------------------------------------------
    // 9. Discount pre-validation (authenticated only, best-effort)
    // -----------------------------------------------------------------------
    let discountPreview: CheckoutDiscountPreviewDto | null = null;
    if (dto.discount_code?.trim() && isAuthenticated) {
      try {
        const validation = await this.loyaltyService.validateDiscountCode(
          dto.discount_code.trim()
        );
        if (validation.valid && validation.percentage) {
          const totalBeforeDiscount = groups.reduce(
            (s, g) => s + Number(g.total || 0) - Number(g.service_fee || 0),
            0
          );
          const discountAmount = Number(
            ((totalBeforeDiscount * validation.percentage) / 100).toFixed(2)
          );
          discountPreview = {
            valid: true,
            percentage: validation.percentage,
            discount_amount: discountAmount,
            message: 'Discount code is valid',
          };
        } else {
          discountPreview = { valid: false, message: 'Invalid or already used discount code' };
        }
      } catch {
        discountPreview = { valid: false, message: 'Could not validate discount code' };
      }
    }

    // -----------------------------------------------------------------------
    // 10. Wallet & buyer rail (authenticated only)
    // -----------------------------------------------------------------------
    let buyerRail: 'stripe' | 'mobile_money' | null = null;
    let canPayWithWallet: boolean | null = null;
    let walletBalance: number | null = null;
    let cashAtPickupStanding: {
      eligible: boolean;
      strikes_90d: number;
      open_cash_orders: number;
      max_open_cash_orders: number;
      cooldown_until: string | null;
      disabled: boolean;
    } | null = null;
    const anyCashAtPickupActive = groups.some((g) => g.cash_at_pickup_active === true);
    const anyCashAtPickupEligible = groups.some((g) => g.cash_at_pickup_eligible === true);
    const anyCashAtDeliveryActive = groups.some((g) => g.cash_at_delivery_active === true);
    const anyCashAtDeliveryEligible = groups.some((g) => g.cash_at_delivery_eligible === true);

    if (isAuthenticated) {
      try {
        const user = await this.hasuraUserService.getUser();
        if (user?.id) {
          buyerRail = await this.paymentRoutingService.resolveRailForUser(user.id);
          if (
            this.cashAtPickupService &&
            (anyCashAtPickupActive ||
              anyCashAtPickupEligible ||
              anyCashAtDeliveryActive ||
              anyCashAtDeliveryEligible) &&
            user.client?.id
          ) {
            const standing = await this.cashAtPickupService.getBuyerCashStanding({
              userId: user.id,
              clientId: user.client.id,
            });
            cashAtPickupStanding = {
              eligible: standing.eligible,
              strikes_90d: standing.strikes90d,
              open_cash_orders: standing.openCashOrdersCount,
              max_open_cash_orders: standing.maxOpenCashOrders,
              cooldown_until: standing.cooldownUntil,
              disabled: standing.disabled,
            };
            if (!standing.eligible) {
              for (const g of groups) {
                g.cash_at_delivery_eligible = false;
              }
            }
            if (
              (anyCashAtPickupActive || anyCashAtDeliveryActive) &&
              !standing.eligible &&
              standing.blockerCode
            ) {
              blockers.push({
                code: standing.blockerCode,
                message:
                  standing.blockerMessage ??
                  'Cash payment is currently unavailable for your account.',
              });
            }
          }
          if (groups.length === 1 && groups[0].currency) {
            const account = await this.hasuraSystemService.getAccount(
              user.id,
              groups[0].currency
            );
            walletBalance = Number(account?.available_balance ?? 0);
            canPayWithWallet =
              dto.payment_timing !== 'pay_at_delivery' &&
              dto.payment_timing !== 'pay_at_pickup' &&
              walletBalance >= groups.reduce((s, g) => s + g.total, 0) &&
              groups.reduce((s, g) => s + g.total, 0) > 0;
          }
        }
      } catch (err: any) {
        this.logger.warn('Preflight buyer rail/wallet fetch failed', err?.message);
      }
    }

    const purchaseCredits = await this.previewPurchaseCredits(
      isAuthenticated ? await this.safeUserId() : null,
      groups
    );
    if (walletBalance != null && canPayWithWallet != null) {
      const gross = groups.reduce((sum, group) => sum + Number(group.total || 0), 0);
      const discount = discountPreview?.valid
        ? Number(discountPreview.discount_amount || 0)
        : 0;
      canPayWithWallet =
        gross > 0 &&
        this.walletCoversDue(
          dto.payment_timing,
          walletBalance,
          gross,
          discount,
          purchaseCredits?.total ?? 0
        );
    }

    // -----------------------------------------------------------------------
    // 11. Assemble response
    // -----------------------------------------------------------------------
    const asapGroups = groups.filter((g) => fulfillment !== 'shipping');
    const scheduleAllowed = asapGroups.every(
      (g) => g.schedule_allowed !== false
    );
    const scheduleRequired =
      scheduleAllowed && asapGroups.some((g) => g.schedule_required);
    const asapAvailable =
      fulfillment !== 'shipping' &&
      asapGroups.length > 0 &&
      asapGroups.every((g) => g.asap_available);
    const firstBlocked = asapGroups.find((g) => !g.asap_available);

    for (const group of asapGroups) {
      if (group.schedule_allowed === false && group.asap_available === false) {
        const meta = cookedFoodClosedMeta.get(group.business_id);
        const closedParams = {
          opensAt: group.opens_at,
          timezone: meta?.timezone ?? 'UTC',
          operatingHours: meta?.operatingHours,
          foodSlots: meta?.foodSlots,
        };
        blockers.push({
          code: 'COOKED_FOOD_STORE_CLOSED',
          message: buildCookedFoodStoreClosedMessage(closedParams),
          details: buildCookedFoodStoreClosedDetails(closedParams),
        });
        break;
      }
    }

    const canProceed = blockers.length === 0;
    const stripeManualCapture =
      this.configService.get<StripeConfig>('stripe')?.manualCaptureEnabled ?? false;

    const taxCountry =
      deliveryCountry ?? guestCountry ?? sellerCountries[0] ?? null;
    const taxNotice =
      checkoutMethod === 'STRIPE' &&
      this.taxCheckoutBuilder.isTaxEnabledForCountry(
        this.taxCheckoutBuilder.normalizeCountryCode(taxCountry)
      )
        ? ('calculated_at_checkout' as const)
        : null;

    if (canProceed) {
      this.scheduleInitiateCheckout(dto, groups, meta);
    }

    const paymentPhoneHint = await this.resolveSuggestedPaymentPhone(
      dto,
      isAuthenticated,
      requiresPaymentPhoneOverall
    );

    return {
      success: true,
      can_proceed: canProceed,
      blocking_errors: blockers,
      checkout_method: checkoutMethod,
      verification_method: verificationMethod,
      item_countries: sellerCountries,
      delivery_country: deliveryCountry,
      groups,
      discount: discountPreview,
      buyer_rail: buyerRail,
      can_pay_with_wallet: canPayWithWallet,
      wallet_balance: walletBalance,
      purchase_credits: purchaseCredits,
      requires_address_for_payment: this.needsShipToAddress(fulfillment),
      requires_payment_phone: requiresPaymentPhoneOverall,
      suggested_payment_phone: paymentPhoneHint.suggested_payment_phone,
      suggested_payment_phone_id: paymentPhoneHint.suggested_payment_phone_id,
      payment_phone_source: paymentPhoneHint.payment_phone_source,
      stripe_retry_unsupported: checkoutMethod !== CheckoutMethod.STRIPE,
      stripe_manual_capture: stripeManualCapture,
      tax_notice: taxNotice,
      delivery_availability: this.aggregateDeliveryAvailability(groups),
      asap_available: asapAvailable,
      asap_disabled_reason: firstBlocked?.asap_disabled_reason,
      opens_at: firstBlocked?.opens_at ?? asapGroups[0]?.opens_at ?? null,
      estimated_prep_minutes: asapGroups[0]?.estimated_prep_minutes,
      estimated_ready_at: asapGroups[0]?.estimated_ready_at,
      estimated_fulfill_by: asapGroups[0]?.estimated_fulfill_by,
      schedule_required: scheduleRequired,
      schedule_allowed: scheduleAllowed,
      pay_after_merchant_confirm_eligible:
        groups.length > 0 &&
        groups.every((g) => g.pay_after_merchant_confirm_eligible === true),
      pay_after_agent_assigned_eligible:
        groups.length > 0 &&
        groups.every((g) => g.pay_after_agent_assigned_eligible === true),
      diaspora: this.buildDiasporaBlock({
        dto,
        isDiaspora,
        railSource: diasporaRailSource,
        payerCountry,
        fulfillmentCountry,
        groups,
      }),
      // Hoist first-group deposit fields for single-seller checkout UIs
      deposit_required: groups[0]?.deposit_required,
      deposit_amount: groups[0]?.deposit_amount,
      amount_due: groups[0]?.amount_due,
      deposit_minimum_applied: groups[0]?.deposit_minimum_applied,
      deposit_percent: groups[0]?.deposit_percent,
      momo_pay_now_delivery_enabled: groups[0]?.momo_pay_now_delivery_enabled,
      requires_age_confirmation: requiresAlcoholAgeConfirmation(inventories),
      cash_at_pickup_eligible:
        groups.length > 0 &&
        groups.every((g) => g.cash_at_pickup_eligible === true),
      cash_at_pickup_active: anyCashAtPickupActive,
      // Mobile checkout reads these top-level fields. Computed after the buyer
      // cash standing check has updated the individual seller groups.
      cash_at_delivery_eligible:
        groups.length > 0 &&
        groups.every(
          (g) => g.payment_rail === 'mobile_money' && g.cash_at_delivery_eligible === true
        ),
      cash_at_delivery_active:
        groups.length > 0 &&
        groups.every(
          (g) => g.payment_rail === 'mobile_money' && g.cash_at_delivery_active === true
        ),
      cash_at_delivery_max_order_amount:
        groups[0]?.cash_at_delivery_max_order_amount ?? null,
      cash_at_delivery_max_exceeded:
        groups.length > 0 &&
        groups.every((g) => g.payment_rail === 'mobile_money') &&
        groups.some((g) => g.cash_at_delivery_max_exceeded === true),
      cash_only_market:
        groups.length > 0 && groups.every((g) => g.cash_only_market === true),
      has_active_online_rail:
        groups.length > 0 &&
        groups.some((g) => g.has_active_online_rail === true),
      max_cash_order_amount: groups[0]?.max_cash_order_amount ?? null,
      cash_at_pickup_standing: cashAtPickupStanding,
    };
  }

  /**
   * Billing country of the payer: the explicit checkout selection first, then
   * the authenticated profile country. Never the delivery country.
   */
  private async resolvePayerCountry(
    dto: CheckoutPreflightDto,
    isAuthenticated: boolean
  ): Promise<string | null> {
    const requested = normalizeCountryCode(dto.payer_country);
    if (!isAuthenticated) return requested;
    try {
      const user = await this.hasuraUserService.getUser();
      if (!user?.id) return requested;
      const profile = normalizeCountryCode(
        await this.paymentRoutingService.getUserCountryCode(user.id)
      );
      return this.paymentRoutingService.resolveTrustedPayerCountry({
        profileCountry: profile,
        requestedCountry: requested,
      });
    } catch (err: any) {
      this.logger.warn('Preflight payer country lookup failed', err?.message);
      return requested;
    }
  }

  /** Validates the recipient block so checkout fails before the card is charged. */
  private collectRecipientBlockers(
    dto: CheckoutPreflightDto,
    fulfillmentCountry: string | null,
    blockers: CheckoutBlockerDto[],
    isDiaspora = false
  ): void {
    const name = dto.recipient?.name?.trim();
    const phone = dto.recipient?.phone?.trim();
    // A payer abroad cannot receive the order locally, so diaspora orders
    // always need a recipient even when the client did not flag one.
    const wantsThirdParty =
      isDiaspora ||
      dto.sending_to_someone_else === true ||
      Boolean(name || phone);
    if (!wantsThirdParty) return;

    if (!name || !phone) {
      blockers.push({
        code: DIASPORA_ERROR_CODES.recipientContactRequired,
        message: isDiaspora
          ? 'A recipient name and phone number in the destination country are required for orders paid from abroad.'
          : 'A recipient name and phone number are required when sending to someone else.',
      });
      return;
    }
    const normalized = normalizeRecipientPhone(phone, fulfillmentCountry);
    if (!normalized) {
      blockers.push({
        code: DIASPORA_ERROR_CODES.recipientPhoneInvalid,
        message: `The recipient phone number is not a valid number for ${
          fulfillmentCountry ?? 'the delivery country'
        }.`,
      });
      return;
    }
    if (recipientPhoneCountryMismatch(normalized, fulfillmentCountry)) {
      blockers.push({
        code: DIASPORA_ERROR_CODES.recipientPhoneCountryMismatch,
        message: `The recipient phone number must be a ${
          fulfillmentCountry ?? 'local'
        } number, in the country where the order is delivered or picked up.`,
      });
    }
  }

  /**
   * Payer-vs-recipient context for the checkout banner and FX line. Returned
   * whenever the shopper is buying for someone else or paying from abroad, so
   * the UI has one place to read both facts from.
   */
  private buildDiasporaBlock(params: {
    dto: CheckoutPreflightDto;
    isDiaspora: boolean;
    railSource: 'seller' | 'payer';
    payerCountry: string | null;
    fulfillmentCountry: string | null;
    groups: CheckoutGroupDto[];
  }): CheckoutDiasporaDto | null {
    const requiresRecipientContact =
      params.isDiaspora || params.dto.sending_to_someone_else === true;
    const crossBorder =
      !!params.payerCountry &&
      !!params.fulfillmentCountry &&
      params.payerCountry !== params.fulfillmentCountry;
    if (!params.isDiaspora && !crossBorder && !requiresRecipientContact) {
      return null;
    }

    const total = params.groups.reduce((sum, g) => sum + (g.total || 0), 0);
    const merchantCurrency = params.groups[0]?.currency ?? '';
    return {
      is_diaspora: params.isDiaspora,
      payer_country: params.payerCountry,
      fulfillment_country: params.fulfillmentCountry,
      rail_source: params.railSource,
      payer_charge_estimate: this.fxEstimateService.estimate({
        amount: total,
        merchantCurrency,
        payerCountry: params.payerCountry,
      }),
      requires_recipient_contact: requiresRecipientContact,
    };
  }

  private async loadDropOff(addressId?: string): Promise<{
    country: string | null;
    coords: { lat: number; lon: number } | null;
    taxAddress?: TaxAddressRecord | null;
  }> {
    if (!addressId) return { country: null, coords: null };
    try {
      const addrResult = await this.hasuraSystemService.executeQuery(
        ADDRESS_COUNTRY_QUERY,
        { addressId }
      );
      return this.dropOffFromAddress(addrResult.addresses_by_pk);
    } catch (err: any) {
      this.logger.warn('Preflight address fetch failed', err?.message);
      return { country: null, coords: null };
    }
  }

  private dropOffFromAddress(addr: any): {
    country: string | null;
    coords: { lat: number; lon: number } | null;
    taxAddress?: TaxAddressRecord | null;
  } {
    const country = (addr?.country ?? '').trim().toUpperCase() || null;
    const taxAddress = toTaxAddressRecord(addr);
    if (addr?.latitude == null || addr?.longitude == null) {
      return { country, coords: null, taxAddress };
    }
    return {
      country,
      coords: { lat: Number(addr.latitude), lon: Number(addr.longitude) },
      taxAddress,
    };
  }

  /** Same service-fee line as createOrder: base fee plus a CUSTOMER collection fee. */
  private async quotedServiceFee(params: {
    cashAtPickup: boolean;
    sellerCountry: string | null | undefined;
    currency: string;
    rail: 'stripe' | 'mobile_money';
    chargeBase: number;
  }): Promise<number> {
    if (params.cashAtPickup) return 0;
    const base = await this.serviceFeeService.resolve(
      params.sellerCountry,
      params.currency
    );
    const extra = await this.customerCollectionFee({
      sellerCountry: params.sellerCountry,
      currency: params.currency,
      rail: params.rail,
      amount: Number((params.chargeBase + base).toFixed(2)),
    });
    return Number((base + extra).toFixed(2));
  }

  private async customerCollectionFee(params: {
    sellerCountry: string | null | undefined;
    currency: string;
    rail: 'stripe' | 'mobile_money';
    amount: number;
  }): Promise<number> {
    if (!this.paymentMethodFeeConfigService) return 0;
    const fee = await this.paymentMethodFeeConfigService.computeCollectionFee({
      countryCode: params.sellerCountry,
      provider:
        params.rail === 'stripe'
          ? 'stripe'
          : mapCountryToMobileMoneyProvider(params.sellerCountry),
      currency: params.currency,
      amount: params.amount,
    });
    return fee?.bearer === 'CUSTOMER' ? fee.feeAmount : 0;
  }

  /**
   * Per-item after-tax amounts (Stripe Tax markets, pay-now Stripe groups only). The tax
   * address is the delivery address, or the store's address for pickup / eat-in, exactly as
   * order create picks it. Best effort: null leaves the response without tax_preview.
   */
  private async previewGroupTax(params: {
    rail: 'stripe' | 'mobile_money';
    fulfillment: 'delivery' | 'pickup' | 'shipping';
    paymentTiming?: string;
    dropOffTaxAddress?: TaxAddressRecord | null;
    location?: { address?: unknown; business?: { is_tax_exempt?: boolean | null } | null } | null;
    currency: string;
    lines: CheckoutTaxPreviewLineInput[];
    serviceFee: number;
  }): Promise<CheckoutTaxPreviewDto | null> {
    if (!this.taxCalculationService || params.rail !== 'stripe') return null;
    if ((params.paymentTiming ?? 'pay_now') !== 'pay_now') return null;
    const address = this.needsShipToAddress(params.fulfillment)
      ? params.dropOffTaxAddress
      : toTaxAddressRecord(params.location?.address);
    if (!address) return null;
    const country = this.taxCheckoutBuilder.normalizeCountryCode(address.country);
    if (!this.taxCheckoutBuilder.isTaxEnabledForCountry(country)) return null;
    return this.taxCalculationService.previewCheckoutLineTaxes({
      currency: params.currency,
      deliveryAddress: address,
      lines: params.lines,
      serviceFee: params.serviceFee,
      itemsTaxExempt: params.location?.business?.is_tax_exempt === true,
    });
  }

  private pushCountryMismatch(
    blockers: CheckoutBlockerDto[],
    deliveryCountry: string,
    sellerCountries: string[]
  ): void {
    const dropOff = comparableCountry(deliveryCountry);
    const mismatch = sellerCountries.find(
      (country) => comparableCountry(country) !== dropOff
    );
    if (!dropOff || !mismatch) return;
    blockers.push({
      code: 'DELIVERY_COUNTRY_MISMATCH',
      message: `Your delivery address is in ${deliveryCountry}, but the items are only available for delivery within ${mismatch}. Please use an address in ${mismatch} or change the items in your cart.`,
    });
  }

  private needsShipToAddress(
    fulfillment: 'delivery' | 'pickup' | 'shipping'
  ): boolean {
    return fulfillment === 'delivery' || fulfillment === 'shipping';
  }

  private scheduleInitiateCheckout(
    dto: CheckoutPreflightDto,
    groups: CheckoutGroupDto[],
    meta?: {
      externalId?: string;
      clientIpAddress?: string;
      clientUserAgent?: string;
      actionSource?: 'website' | 'app' | 'other';
      allowUserEnrichment?: boolean;
    }
  ): void {
    // Skip early/catalog preflights; require address, phone, or explicit eventId.
    const intentional =
      !!dto.eventId?.trim() ||
      !!dto.delivery_address_id ||
      !!dto.phone_number?.trim();
    if (!intentional) return;

    const contentIds = dto.items.map((i) => i.business_inventory_id);
    const value = groups.reduce((s, g) => s + (g.total || 0), 0);
    const currency = groups[0]?.currency;
    const numItems = dto.items.reduce((s, i) => s + (i.quantity || 0), 0);
    void this.metaConversionsService.trackInitiateCheckoutSafe({
      eventId: this.resolveCheckoutEventId(dto),
      actionSource: meta?.actionSource ?? 'website',
      contentIds,
      contents: dto.items.map((i) => ({
        id: i.business_inventory_id,
        quantity: i.quantity,
      })),
      value: value > 0 ? value : undefined,
      currency,
      numItems,
      externalId: meta?.externalId,
      clientIpAddress: meta?.clientIpAddress,
      clientUserAgent: meta?.clientUserAgent,
      fbc: dto.fbc,
      fbp: dto.fbp,
      eventSourceUrl: dto.eventSourceUrl,
      allowUserEnrichment: meta?.allowUserEnrichment === true,
    });
  }

  /** Stable id so repeated preflights for the same cart dedupe in Meta. */
  private resolveCheckoutEventId(dto: CheckoutPreflightDto): string {
    if (dto.eventId?.trim()) return dto.eventId.trim();
    const key = dto.items
      .map(
        (i) =>
          `${i.business_inventory_id}:${i.quantity}:${i.item_variant_id ?? ''}`
      )
      .sort()
      .join('|');
    const digest = createHash('sha256').update(key, 'utf8').digest('hex');
    return `checkout-${digest.slice(0, 32)}`;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Evaluates delivery availability for every seller group, including when
   * the shopper has not chosen delivery yet.
   */
  private async evaluateGroupsDeliveryAvailability(
    businessMap: Map<string, any>,
    dto: CheckoutPreflightDto,
    deliveryCoords: { lat: number; lon: number } | null,
    deliveryCountry: string | null
  ): Promise<Map<string, DeliveryAvailabilityResult>> {
    const map = new Map<string, DeliveryAvailabilityResult>();
    await Promise.all(
      [...businessMap.entries()].map(async ([businessId, group]) => {
        map.set(
          businessId,
          await this.deliveryAvailabilityService.evaluate(
            this.groupAvailabilityContext(
              businessId,
              group,
              dto,
              deliveryCoords,
              deliveryCountry
            )
          )
        );
      })
    );
    return map;
  }

  /**
   * Client-safe availability for one seller group. With #594 dedicated agents
   * on for the seller country it adds `delivery_asap_available` (today's
   * rules, unchanged) and `dedicated_covered_slots`: scheduled slots a
   * dedicated agent covers when ASAP is unavailable (schedule-allowed +
   * location). Flag off -> exactly the previous shape.
   */
  private async groupDeliveryAvailability(
    result: DeliveryAvailabilityResult | undefined,
    params: {
      group: {
        inventoryRows: Array<{
          business_location?: { id?: string; address?: { state?: string | null } | null } | null;
        }>;
        sellerCountry?: string;
        businessLocationId?: string;
      };
      rail: 'stripe' | 'mobile_money';
      subtotal: number;
      currency: string;
      scheduleAllowed: boolean;
      verifiedAgentDelivery: boolean;
      /** False when pay_at_pickup is the only allowed method: delivery cannot be paid for. */
      deliveryPayable: boolean;
    }
  ): Promise<DeliveryAvailabilityDto | null> {
    if (!result) return null;
    const publicResult: DeliveryAvailabilityDto =
      toPublicDeliveryAvailability(result);
    const coverage = this.dedicatedCheckoutCoverage;
    const country = params.group.sellerCountry ?? '';
    const coverageEnabled =
      !!coverage && (await coverage.isEnabled(country));
    if (!params.deliveryPayable) {
      // No payable method for delivery: offer neither ASAP nor covered slots.
      // Same reason-blind shape as any other "delivery unavailable".
      const unavailable: DeliveryAvailabilityDto = {
        ...publicResult,
        available: false,
        estimated_delivery_minutes: null,
        unavailable_category: 'unavailable',
      };
      return coverageEnabled
        ? {
            ...unavailable,
            delivery_asap_available: false,
            dedicated_covered_slots: [],
          }
        : unavailable;
    }
    const base = publicResult;
    if (!coverage || !coverageEnabled) return base;

    const location = params.group.inventoryRows[0]?.business_location;
    const locationId: string | undefined =
      location?.id ?? params.group.businessLocationId;
    // ASAP stays reason-blind for `available`. When ASAP is out, still list
    // dedicated covered slots in the horizon so checkout can offer scheduled-only
    // delivery (not only when the ASAP reason is NO_ELIGIBLE_AGENT).
    let covered: DedicatedCoveredSlot[] = [];
    if (!result.available && params.scheduleAllowed && locationId) {
      covered = await coverage.coveredSlots({
        locationId,
        country,
        state: (location?.address?.state ?? '').trim(),
        rail: params.rail,
        subtotal: params.subtotal,
        currency: params.currency,
        verifiedAgentDelivery: params.verifiedAgentDelivery,
      });
    }
    return {
      ...base,
      delivery_asap_available: result.available,
      dedicated_covered_slots: covered,
    };
  }

  private groupAvailabilityContext(
    businessId: string,
    group: { inventoryRows: any[]; sellerCountry?: string },
    dto: CheckoutPreflightDto,
    deliveryCoords: { lat: number; lon: number } | null,
    deliveryCountry: string | null
  ) {
    const address = group.inventoryRows[0]?.business_location?.address;
    return buildDeliveryAvailabilityContext({
      businessId,
      businessLocationId: group.inventoryRows[0]?.business_location?.id,
      sellerCountry: group.sellerCountry,
      sellerState: address?.state,
      sellerCity: address?.city,
      pickupLat: address?.latitude,
      pickupLon: address?.longitude,
      deliveryAddressId: dto.delivery_address_id,
      deliveryLat: deliveryCoords?.lat,
      deliveryLon: deliveryCoords?.lon,
      deliveryCountry,
      itemIds: group.inventoryRows.map((inv: any) => inv?.item?.id),
      inventoryIds: group.inventoryRows.map((inv: any) => inv?.id),
      requiresFastDelivery: dto.requires_fast_delivery === true,
      verifiedAgentDelivery: dto.verified_agent_delivery === true,
      stage: 'preflight',
    });
  }

  /** Delivery is available overall only when every seller group can deliver. */
  private aggregateDeliveryAvailability(
    groups: CheckoutGroupDto[]
  ): DeliveryAvailabilityDto {
    const perGroup = groups.map((g) => g.delivery_availability);
    const available =
      perGroup.length > 0 && perGroup.every((a) => a?.available === true);
    const estimates = perGroup
      .map((a) => a?.estimated_delivery_minutes)
      .filter((v): v is number => v != null);
    const aggregate: DeliveryAvailabilityDto = {
      available,
      estimated_delivery_minutes:
        available && estimates.length > 0 ? Math.max(...estimates) : null,
    };
    if (!available && perGroup.length > 0) {
      // Address problems first: changing the address can fix them.
      const categories = perGroup
        .filter((a) => a && a.available === false)
        .map((a) => a?.unavailable_category ?? 'unavailable');
      aggregate.unavailable_category = categories.includes('out_of_range')
        ? 'out_of_range'
        : categories.includes('no_agent')
          ? 'no_agent'
          : 'unavailable';
    }
    // #594: only when some group carries the dedicated fields (flag on).
    if (!perGroup.some((a) => a?.delivery_asap_available !== undefined)) {
      return aggregate;
    }
    return {
      ...aggregate,
      delivery_asap_available: available,
      dedicated_covered_slots: this.sharedCoveredSlots(perGroup),
    };
  }

  /**
   * Slots (date + slot key) the whole cart can be delivered in when ASAP is
   * unavailable: every group that can't deliver ASAP must list it as covered.
   * Groups that can deliver ASAP don't constrain the slot. Empty when ASAP is
   * available everywhere or any group has no dedicated answer.
   */
  private sharedCoveredSlots(
    perGroup: Array<DeliveryAvailabilityDto | null | undefined>
  ): DedicatedCoveredSlot[] {
    const needing = perGroup.filter((a) => a?.available !== true);
    if (needing.length === 0) return [];
    // A group without the field (flag off there) contributes [] -> no shared slot.
    const key = (s: { date: string; slot_key: string }) => `${s.date}|${s.slot_key}`;
    const [first, ...rest] = needing.map((a) => a?.dedicated_covered_slots ?? []);
    const others = rest.map((list) => new Set(list.map(key)));
    return first.filter((slot) => others.every((set) => set.has(key(slot))));
  }

  /** NODE-NESTJS-4F: the public route has no body ValidationPipe, so guard a missing items array here. */
  private rejectMissingItems(
    dto: CheckoutPreflightDto,
    blockers: CheckoutBlockerDto[]
  ): CheckoutPreflightResponseDto | null {
    if (Array.isArray(dto?.items)) return null;
    blockers.push({
      code: 'ITEMS_REQUIRED',
      message: 'Add at least one item to continue checkout.',
    });
    return this.earlyExit(blockers, dto);
  }

  private earlyExit(
    blockers: CheckoutBlockerDto[],
    dto: CheckoutPreflightDto
  ): CheckoutPreflightResponseDto {
    return {
      success: true,
      can_proceed: false,
      blocking_errors: blockers,
      checkout_method: CheckoutMethod.MOBILE_MONEY,
      verification_method: VerificationMethod.PHONE,
      item_countries: [],
      delivery_country: null,
      groups: [],
      discount: null,
      buyer_rail: null,
      can_pay_with_wallet: null,
      wallet_balance: null,
      purchase_credits: null,
      requires_address_for_payment: dto.fulfillment_method !== 'pickup',
      requires_payment_phone: false,
      suggested_payment_phone: null,
      suggested_payment_phone_id: null,
      payment_phone_source: 'none',
      stripe_retry_unsupported: true,
      stripe_manual_capture: false,
      delivery_availability: null,
    };
  }

  private async resolveSuggestedPaymentPhone(
    dto: CheckoutPreflightDto,
    isAuthenticated: boolean,
    requiresPaymentPhone: boolean
  ): Promise<{
    suggested_payment_phone: string | null;
    suggested_payment_phone_id: string | null;
    payment_phone_source: 'registry' | 'profile' | 'none';
  }> {
    const empty = {
      suggested_payment_phone: null as string | null,
      suggested_payment_phone_id: null as string | null,
      payment_phone_source: 'none' as const,
    };
    if (!requiresPaymentPhone || !isAuthenticated) return empty;
    try {
      const user = await this.hasuraUserService.getUser();
      if (!user?.id) return empty;
      const profileCountry =
        await this.paymentRoutingService.getUserCountryCode(user.id);
      const resolved =
        await this.mobilePaymentPhonesService.resolveCheckoutPaymentPhone({
          userId: user.id,
          mobilePaymentPhoneId: dto.mobile_payment_phone_id,
          profilePhone: user.phone_number,
          profileCountry,
          linkProfileIfNeeded: false,
        });
      return {
        suggested_payment_phone: resolved.phoneE164,
        suggested_payment_phone_id: resolved.phoneId,
        payment_phone_source: resolved.source,
      };
    } catch (error: any) {
      this.logger.warn(
        `resolveSuggestedPaymentPhone: ${error?.message ?? String(error)}`
      );
      return empty;
    }
  }

  /**
   * Mirrors OrdersService.resolveVariantForOrderLine for checkout parity.
   */
  private resolveVariantForOrderParity(
    requestedVariantId: string | undefined,
    inventoryRow: any
  ): any | null {
    try {
      return resolveShopperVariant({
        requestedVariantId,
        inventoryRow,
      });
    } catch (error: any) {
      if (error instanceof ShopperVariantResolveException) {
        throw {
          error: error.code,
          message: error.message,
        };
      }
      throw error;
    }
  }

  private isValidShippingPrice(price: unknown): boolean {
    if (price === null || price === undefined || price === '') return false;
    const n = Number(price);
    return Number.isFinite(n) && n >= 0;
  }

  /**
   * Check if a market flag is enabled via application_configurations.
   * Prefers country-specific config, falls back to NULL country default.
   */
  private async isMarketFlagEnabled(
    configKey: string,
    countryCode?: string | null
  ): Promise<boolean> {
    try {
      const query = `
        query GetMarketFlag($configKey: String!${countryCode ? ', $countryCode: String!' : ''}) {
          application_configurations(
            where: {
              config_key: { _eq: $configKey }
              _or: [
                ${countryCode ? '{ country_code: { _eq: $countryCode } }' : ''}
                { country_code: { _is_null: true } }
              ]
            }
            order_by: { country_code: desc_nulls_last }
            limit: 1
          ) {
            boolean_value
          }
        }
      `;
      // Never send `_eq: null` (Hasura v2 rejects it, which would make a global-only flag
      // such as the pay_at_confirm kill switch always read as off): omit the country filter.
      const result = await this.hasuraSystemService.executeQuery(
        query,
        countryCode ? { configKey, countryCode } : { configKey }
      );
      const configs = (result as any).application_configurations || [];
      if (configs.length === 0) {
        return false;
      }
      return configs[0].boolean_value === true;
    } catch (error: any) {
      this.logger.warn(
        `Failed to fetch market flag ${configKey} for country ${countryCode}`,
        error?.message
      );
      return false;
    }
  }

  private depositLinesForGroup(
    itemLines: CheckoutItemLineDto[],
    inventoryById: Map<string, any>
  ): DepositLineInput[] {
    return itemLines.map((line) => {
      const item = inventoryById.get(line.business_inventory_id)?.item as
        | DepositLineSource
        | undefined;
      return {
        unitPrice: line.unit_price,
        quantity: line.quantity,
        initialDepositEnabled: item?.initial_deposit_enabled === true,
        initialDepositPercent: item?.initial_deposit_percent ?? null,
        isCookedFood: lineIsCookedFood(item),
      };
    });
  }

  /**
   * Same fee createOrder would charge for this group (distance, tiers, first-order
   * promo, fast base, waiver), via OrdersService. Never throws: null leaves the fee
   * unquoted so preflight still answers.
   */
  private async quoteDeliveryFee(params: {
    group: {
      businessId: string;
      items: Array<{ business_inventory_id: string }>;
    };
    addressId: string;
    requiresFastDelivery: boolean;
    subtotal: number;
    commissionPricingMode?: CommissionPricingMode;
  }): Promise<Awaited<ReturnType<OrdersService['quoteDeliveryFeeForCheckout']>> | null> {
    const inventoryId = params.group.items[0]?.business_inventory_id;
    if (!inventoryId) return null;
    try {
      return await this.ordersService.quoteDeliveryFeeForCheckout({
        businessInventoryId: inventoryId,
        addressId: params.addressId,
        requiresFastDelivery: params.requiresFastDelivery,
        businessId: params.group.businessId,
        subtotal: params.subtotal,
        commissionPricingMode: params.commissionPricingMode,
      });
    } catch (error: any) {
      this.logger.warn(
        `Preflight delivery fee not quoted for business ${params.group.businessId}: ${error?.message ?? error}`
      );
      return null;
    }
  }

  private quoteMomoItemDeposit(input: {
    rail: string;
    groupIsCookedFood: boolean;
    timing: string;
    currency: string;
    orderTotal: number;
    lines: DepositLineInput[];
  }) {
    if (!this.momoPayLaterDeposit(input)) return null;
    return this.depositCalculationService.calculateItemDeposit({
      lines: input.lines,
      currency: input.currency,
      orderTotal: input.orderTotal,
    });
  }

  private momoPayLaterDeposit(input: {
    rail: string;
    groupIsCookedFood: boolean;
    timing: string;
  }): boolean {
    if (input.rail !== 'mobile_money' || input.groupIsCookedFood) return false;
    return input.timing === 'pay_at_delivery' || input.timing === 'pay_at_pickup';
  }

  private pushMaxOrderBlockers(
    rows: Array<{
      id: string;
      item?: { id?: string; name?: string; max_order_quantity?: number | null };
    }>,
    unitsByInventory: Map<string, number>,
    blockers: CheckoutBlockerDto[]
  ): void {
    const seen = new Set<string>();
    for (const row of rows) this.pushMaxOrderBlocker(row, rows, unitsByInventory, seen, blockers);
  }

  private pushMaxOrderBlocker(
    row: { item?: { id?: string; name?: string; max_order_quantity?: number | null } },
    rows: Array<{ id?: string | null; item?: { id?: string | null } | null }>,
    unitsByInventory: Map<string, number>,
    seen: Set<string>,
    blockers: CheckoutBlockerDto[]
  ): void {
    const itemId = row.item?.id;
    const maxQty = row.item?.max_order_quantity;
    if (!itemId || maxQty == null || seen.has(itemId)) return;
    seen.add(itemId);
    const requested = sumBaseUnitsForItem(rows, itemId, unitsByInventory);
    if (requested <= maxQty) return;
    blockers.push({
      code: 'MAX_ORDER_QUANTITY_EXCEEDED',
      message: `${row.item?.name ?? itemId} has a maximum order quantity of ${maxQty}.`,
    });
  }
}

type DepositLineSource = {
  is_cooked_food?: boolean | null;
  initial_deposit_enabled?: boolean | null;
  initial_deposit_percent?: number | null;
  item_sub_category?: {
    item_category?: { name?: string | null } | null;
  } | null;
};
