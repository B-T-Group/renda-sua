import { ItemPriceNegotiationsService } from '../item-conversations/item-price-negotiations.service';
import { resolveApplicableNegotiatedPrice } from '../item-conversations/price-negotiation.util';
import { randomUUID } from 'crypto';
import { assertOrderPurchasePhone, phoneRequiredException } from '../users/phone-required.service';
import { clientOrderTotals } from './client-order-totals.util';
import { withBusinessItemsAmount } from './business-items-amount.util';
import { HttpException, HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { withCashAtDeliveryErrorCode } from '../common/filters/cash-at-delivery-error-code';
import { ModuleRef } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { DateTime } from 'luxon';
import { AccountsService } from '../accounts/accounts.service';
import { AddressesService } from '../addresses/addresses.service';
import { AgentHoldService } from '../agents/agent-hold.service';
import { AgentContractGateService } from '../agent-contracts/agent-contract-gate.service';
import { assertMobileLocationConsentAccepted } from '../agents/agent-location-claim.util';
import { CommerceOrderInventoryHook } from '../commerce-integrations/commerce-order-inventory.hook';
import { RepresentativeCompensationService } from '../representative-compensation/representative-compensation.service';
import { CreditsService } from '../credits/credits.service';
import { PurchaseCreditsService } from '../payment-programs/purchase-credits.service';
import type { CreditAllocation, CreditLine } from '../payment-programs/purchase-credit.allocator';
import { CommissionsService } from '../commissions/commissions.service';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';
import {
  AGENT_HOLD_RELEASE_FAILED_MARKER,
  releaseAgentOrderHold,
} from './agent-hold-release.util';
import {
  RETRY_SETTLEABLE_STATUSES,
  SETTLEMENT_CLAIM_LEASE_MINUTES,
  SettlementStage,
  isSettlementRetryExhausted,
  justExhaustedSettlementRetry,
  nextSettlementRetryAtIso,
} from './order-settlement-retry.util';
import { canRecipientCompletePickup } from './recipient-pickup-complete.util';
import {
  AWAITING_CLIENT_CONFIRMATION,
  PENDING_AUTO_COMPLETE,
} from '../client-confirm-delivery/client-confirm-delivery.constants';
import {
  canOverwriteFromStatus,
  isClientConfirmDeliveryOrder,
  isUnpaidPayAtDelivery,
  needsMobilePadCollectionProof,
  type DoorstepPaymentOrder,
  overwriteGenerationStatusError,
  shouldMintDeliveryPin,
  usesLegacyDeliveryPin,
} from '../client-confirm-delivery/client-confirm-delivery.util';
import { CLIENT_CONFIRM_COPY } from '../client-confirm-delivery/client-confirm-copy';
import type { Configuration } from '../config/configuration';
import { buildDeliveryAvailabilityContext } from '../delivery-availability/build-delivery-availability-context';
import { DeliveryAvailabilityService } from '../delivery-availability/delivery-availability.service';
import {
  DedicatedDeliveryRequest,
  DeliveryAvailabilityResult,
  DeliveryUnavailableReason,
} from '../delivery-availability/delivery-availability.types';
import { DedicatedAgentsConfigService } from '../dedicated-agents/dedicated-agents-config.service';
import {
  OFFER_DECLINE_REASONS,
  type OfferDeclineReason,
} from '../dedicated-agents/dedicated-agents.constants';
import type { ClaimAssignment } from './dedicated-claim.port';
import { DedicatedSlotReminderService } from './dedicated-slot-reminder.service';
import { DedicatedHeadsUpService } from './dedicated-heads-up.service';
import { DesignatedFirstService } from './designated-first.service';
import { dedicatedReleaseRefusalMessage } from './dedicated-accept-refusal.messages';
import { runAssignmentWrite } from '../dedicated-agents/dedicated-assignment-write.util';
import {
  buildDedicatedClaimAtCapacityMessage,
  buildDedicatedConfirmReminderMessage,
  DEDICATED_ORDER_MESSAGE_TYPES,
} from '../notifications/dedicated-order-push.messages';
import { DedicatedCheckoutCoverageService } from '../dedicated-agents/dedicated-checkout-coverage.service';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { DeliveryWindowsService } from '../delivery/delivery-windows.service';
import {
  Addresses,
  Business_Inventory,
  Delivery_Time_Windows,
  Order_Holds,
  Order_Items,
  Orders,
} from '../generated/graphql';
import {
  DELIVERY_DISTANCE_NEARBY_ORIGIN_METERS,
  GoogleDistanceService,
} from '../google/google-distance.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService, OrderItem } from '../hasura/hasura-user.service';
import { VariantInventoryService } from '../item-variants/variant-inventory.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { resolveOrderNotificationAddress } from './order-notification-address.util';
import { resetOrderPaymentFailure as writePaymentFailureReset } from './reset-order-payment-failure.util';
import {
  MobilePaymentsDatabaseService,
  type MobilePaymentTransaction,
} from '../mobile-payments/mobile-payments-database.service';
import {
  buildFreemopayReplayDto,
  buildMypvitReplayDto,
} from '../mobile-payments/callback-replay.util';
import type { MobileTransactionStatus } from '../mobile-payments/mobile-payments.service';
import {
  DUPLICATE_PAYMENT_CREDITED,
  ORDER_MOMO_IDEMPOTENCY_WINDOW_SECONDS,
  ORDER_MOMO_PROMPT_LIFETIME_SECONDS,
  ORDER_MOMO_RETRY_LIMIT,
  ORDER_MOMO_RETRY_WINDOW_SECONDS,
  PAY_AFTER_RETRY_DESCRIPTION_MARKER,
  SUPERSEDED_BY_LATE_SUCCESS,
  SUPERSEDED_BY_ORDER_CANCEL,
  ORDER_MOMO_CAP_WINDOW_SECONDS,
  ORDER_MOMO_TARGET_LIMIT,
  ORDER_MOMO_TARGET_MIN_GAP_SECONDS,
  ORDER_MOMO_USER_LIMIT,
  phoneVariants,
  PROVIDER_TERMINAL_ON_RETRY,
  SUPERSEDED_BY_RETRY,
  type PayAfterRetryResult,
  ageSeconds,
  decideOnPendingTx,
  isUniqueViolation,
  maskPhone,
  normalizeIdempotencyKey,
  paymentError,
  promptExpiresAt,
  requireValidRetryPhone,
  resendMinAgeSeconds,
  samePhone,
} from './pay-after-retry.util';
import {
  CASH_DELIVERY_CLIENT_PAYMENT_STATUSES,
  DOORSTEP_CLIENT_COOLDOWN_SECONDS,
  DOORSTEP_CLIENT_KEY_PREFIX,
} from './cash-delivery-client-payment.util';
import {
  MobilePaymentIntegrationProvider,
  MobilePaymentsService,
} from '../mobile-payments/mobile-payments.service';
import { MobilePaymentPhonesService } from '../mobile-payment-phones/mobile-payment-phones.service';
import { resolveItemCountry } from '../mobile-payments/item-country.util';
import {
  NotificationData,
  NotificationsService,
} from '../notifications/notifications.service';
import { OrderRecipientNotificationsService } from '../notifications/order-recipient-notifications.service';
import { normalizeLanguage } from '../notifications/email-template-data';
import { FxEstimateService } from '../diaspora/fx-estimate.service';
import { RecipientsService } from '../recipients/recipients.service';
import {
  assertDiasporaPaymentTiming,
  deliveryCountryMismatch,
  normalizeCountryCode,
  resolveOrderPayer,
  resolveOrderRecipient,
} from '../diaspora/diaspora-order.util';
import { PdfService } from '../pdf/pdf.service';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { GeoScopeService } from '../rbac/geo-scope.service';
import { SiteEventsService } from '../site-events/site-events.service';
import { emitServerSiteEvent } from '../site-events/server-site-events.helper';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { StripeCaptureService } from '../stripe-payments/stripe-capture.service';
import { StripeCheckoutService } from '../stripe-payments/stripe-checkout.service';
import { StripeRefundService } from '../stripe-payments/stripe-refund.service';
import { stripeTaxCodeForOrderLine } from '../stripe-tax/cooked-food-tax-code.util';
import { assertAlcoholAgeConfirmed } from './alcohol-age.util';
import type { OrderTaxSplit } from '../stripe-tax/stripe-tax-calculation.service';
import { itemTaxCodeFor } from '../stripe-tax/stripe-tax-checkout-builder.service';
import {
  buildNetPricing,
  clientUnitPrice,
  businessNetTotal,
  clientChargedTotal,
  COMMISSION_FORMULA,
  normalizeCommissionPricingMode,
  PRICING_VERSION_NET,
  type CommissionPricingMode,
} from '../order-pricing/order-pricing.util';
import { StripeTaxCalculationService } from '../stripe-tax/stripe-tax-calculation.service';
import { StripeTaxCheckoutBuilderService } from '../stripe-tax/stripe-tax-checkout-builder.service';
import type { PersonaId } from '../users/persona.types';
import {
  isActivePersona,
  resolveActivePersona,
  resolveActivePersonaWithDefault,
  userHasPersona,
} from '../users/persona.util';
import {
  DEFAULT_USER_TIMEZONE,
  isValidIanaTimezone,
  parseCalendarDatePartsFromPreferredDate,
  timezoneFromAddressCountryCode,
} from '../users/user-timezone.util';
import { DeliveryPinService } from '../delivery-pin/delivery-pin.service';
import { DeliveryPinShareService } from '../messaging/structured/delivery-pin-share.service';
import {
  haversineDistanceKm,
  resolveAgentOperatingRegion,
  resolveAgentPreviewCountry,
} from '../common/agent-proximity.util';
import { LocationsService } from '../locations/locations.service';
import {
  fetchStripeEnabledCountries,
  isLocationPurchaseEnabled,
} from '../inventory-items/inventory-catalog-eligibility.util';
import { ORDER_PAID_EVENT } from '../meta-conversions/meta-conversions.constants';
import { PostHogService } from '../posthog/posthog.service';
import { buildOrderMetaCapiContext } from '../meta-conversions/order-meta-capi.util';
import {
  packQuantityOf,
  resolveEffectiveUnitPrice,
  resolveLegacyClientAnchor,
  sumBaseUnitsForItem,
  sumStockUnitsByInventory,
} from '../item-variants/variant-pricing.util';
import { calculateDeliveryFeeFallback } from './delivery-fee-fallback';
import { OrderTaxLifecycleService } from '../stripe-tax/order-tax-lifecycle.service';
import {
  computePickupSwitchRepricing,
  type PickupSwitchOrder,
  type PickupSwitchRepricing,
} from './pickup-switch-repricing.util';
import {
  capDeliveryFee,
  collectedDeliveryFee,
  isoCountryCode,
  maxClientDistanceKm,
  normalizeDeliveryCountryCode,
  platformCommissionFromBuyerSubtotal,
  shouldWaiveDeliveryFee,
  waivedCustomerDeliveryFee,
} from './delivery-pricing.util';
import {
  resolveShopperVariant,
  ShopperVariantResolveException,
} from './resolve-shopper-variant.util';
import type { AuthorizedBusinessActor } from './authorized-business-actor';
import {
  adminFullRefundNotes,
  adminPrePickupRefusal,
  isAdminPrePickupCancellableStatus,
  isAdminTerminalStatus,
  isResumableAdminFullRefundCancel,
} from './admin-order-status.util';
import { GET_ORDERS } from './orders.queries';
import {
  buildOrdersCursorWhere,
  buildOrdersSummaryVariables,
  finishOrdersPage,
  ORDERS_SUMMARY_QUERY,
  readOrdersSummary,
} from './orders-list-page.util';
import type { OrdersPageRequest, OrdersSummary } from './orders-list-page.util';
import {
  withDeliveryContact,
  withDeliveryContactForFulfiller,
} from './delivery-contact.util';
import { CancellationPolicyService, type CancellationPolicy } from './cancellation-policy.service';
import {
  assertNoshowWindowOpen,
  CLIENT_NO_SHOW_REASON,
  loadPickupNoshowClock,
  reminderCoolingDown,
} from './pickup-noshow.logic';
import { CashAtPickupService } from './cash-at-pickup.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { AgentCashReimbursementsService } from '../agent-cash-reimbursements/agent-cash-reimbursements.service';
import {
  CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED,
  CASH_AT_DELIVERY_NO_INTERNAL_AGENT,
  CASH_AT_DELIVERY_PAYMENT_METHOD,
  checkCashAtDeliveryMaxOrderAmount,
  defaultCashAtDeliveryMaxOrderAmount,
  CASH_AT_DELIVERY_PAYMENT_SOURCE,
  cashAtDeliveryOnlinePaymentNotAllowedError,
  computeCashAtDeliveryBreakdown,
  isCashAtDeliveryOrder,
  isCashAtDeliveryRequested,
  isLegacyPayAtDeliveryRequest,
  resolveOrderMerchantCashAmount,
  assertNotCashAtDeliveryCompletion,
  cashAtDeliveryConfirmationRequiredError,
  cashDeliveryMobilePaymentReceivedError,
  cashDeliveryDifferentPayingAgentError,
  cashDeliveryMerchantCashPaidError,
  isCashDeliveryMerchantCashPaid,
} from './cash-at-delivery.util';
import { EligibleAgentsQueryService } from '../delivery-availability/eligible-agents-query.service';
import {
  CASH_AT_PICKUP_PAYMENT_METHOD,
  CASH_AT_PICKUP_PAYMENT_SOURCE,
  cashAtPickupOnlinePaymentNotAllowedError,
  checkMaxCashOrderAmount,
  isCashAtPickupOrder,
  isCashAtPickupRequested,
  isLocationCashAtPickupEnabled,
} from './cash-at-pickup.util';
import { OrderOffersService } from './order-offers.service';
import { OrderQueueService } from './order-queue.service';
import { OrderRefundsService } from './order-refunds.service';
import {
  OrderStatusService,
  OrderStatusUpdateOptions,
} from './order-status.service';
import { OrderAcceptanceService } from './order-acceptance.service';
import { OrderMarkReadyService } from './order-mark-ready.service';
import { FulfillmentPromiseService } from './fulfillment-promise.service';
import { OrderEventsService } from './order-events.service';
import { OrderPickupMonitorService } from './order-pickup-monitor.service';
import { OrderReassignmentService } from './order-reassignment.service';
import { OrderSystemJobsService } from './order-system-jobs.service';
import { WaitAndExecuteScheduleService } from './wait-and-execute-schedule.service';
import { checkFoodOrderable } from '../food/food-order-guard.util';
import { checkoutLocationIds } from './location-pause.util';
import {
  checkoutServingWindow,
  scheduledSlotFitsServingWindow,
} from '../food/restaurant-checkout-slots.util';
import { FoodOrdersService } from '../food/food-orders.service';
import { CookedFoodPickupFlowService } from './cooked-food-pickup-flow.service';
import { safeErrorMessage } from '../common/utils/safe-error-log.util';
import {
  anyLocationPayAtConfirm,
  PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY,
  resolvePayAfterConfirm,
  resolvePayAfterConfirmReason,
} from '../food/pay-after-confirm.util';
import {
  DEFAULT_PAY_AFTER_AGENT_MAX_MISSES,
  DEFAULT_PAY_AFTER_AGENT_WINDOW_MINUTES,
  isOrderPaymentSettledOrAuthorized,
  isPayAfterAgentAssignedCandidate,
  isPayAfterAgentAssignedOrder,
  isPayAfterAgentAssignedUnpaid,
  isUniqueConstraintError,
  PAY_AFTER_AGENT_MAX_MISSES_KEY,
  PAY_AFTER_AGENT_WINDOW_MINUTES_KEY,
  resolvePayAfterAgentAssigned,
} from './pay-after-agent-assigned.util';
import {
  isCookedFoodOrderSnapshot,
  isCookedFoodPickupOrder,
  isCookedFoodFulfillmentOrder,
  anyLineIsCookedFood,
  lineIsCookedFood,
  eatInRequestAllowed,
  shouldClearEatInForTakeOut,
} from '../food/cooked-food-flag.util';
import type { FoodConfirmationStockUpdate } from '../food/food-confirmation-stock.util';
import { cookedFoodIgnoresStock } from '../food/food-inventory-quantity.util';
import { shouldReuseConfirmedDeliveryWindow } from './confirm-existing-delivery-window.util';
import { TERMINAL_ORDER_STATUSES } from '../users/account-deletion.constants';
import { OrderCleanupService } from './order-cleanup.service';
import {
  assertOrderTakesTable,
  assertTableAtOrderLocation,
  assertTableEditable,
  escapeLike,
  type LocationTableRef,
  normalizeTableId,
  normalizeTableLabel,
  type OrderTablePick,
  tableChangeNeedsNotify,
} from './order-table.util';
import {
  ORDER_ARRIVED_ACTIVE_STATUSES,
  assertCanSignalArrival,
} from './order-arrived.util';
import { remainderTimingLabel } from './remainder-timing-label.util';
import { DepositCalculationService } from './deposit-calculation.service';
import { ServiceFeeService } from './service-fee.service';
import { PaymentMethodFeeConfigService } from '../payment-method-fees/payment-method-fee-config.service';
import { mapCountryToMobileMoneyProvider } from '../mobile-payments/item-country.util';
import { DepositLedgerService } from './deposit-ledger.service';
import {
  DepositForfeitReason,
  DepositRefundService,
  RESOLVED_DEPOSIT_STATUSES,
} from './deposit-refund.service';
import {
  insertOrderStatusHistory as writeOrderStatusHistory,
  withClientSafeStatusHistory,
} from './order-status-history.util';
import {
  canViewAssignedAgent,
  isActiveAgentOrder,
  withPrivateAssignedAgent,
  type AgentViewer,
} from './agent-contact-privacy.util';
import {
  ADMIN_CANCEL_LEASE_MS,
  ADMIN_CANCEL_NON_REPEATABLE,
  type AdminCancelKind,
  type AdminCancelProgress,
  type AdminCancelProgressRow,
  type AdminCancelStepName,
  type AdminCancelStepState,
  casAdminCancelProgress,
  deleteAdminCancelProgress,
  insertAdminCancelProgress,
  leaseIsLive,
  loadAdminCancelProgress,
  canAcknowledgeStep,
  pendingSteps,
  progressKind,
  stepsForKind,
} from './admin-cancel-progress';
export { ADMIN_CANCEL_STEPS, type AdminCancelStepName } from './admin-cancel-progress';


export interface OrderStatusChangeRequest {
  orderId: string;
  notes?: string;
  failure_reason_id?: string; // Required for fail_delivery endpoint
  cancellationReasonId?: number; // Required by cancelOrder, optional for other operations
  viaSystem?: boolean;
}

export interface BatchOrderStatusChangeRequest {
  orderIds: string[];
  notes?: string;
  failure_reason_id?: string;
}

export interface BatchOrderStatusChangeItemResult {
  orderId: string;
  success: boolean;
  message: string;
  code?: string;
  // The updated order object (shape depends on the underlying operation)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  order?: any;
}

export interface BatchOrderStatusChangeResult {
  success: boolean;
  results: BatchOrderStatusChangeItemResult[];
}

export interface ConfirmOrderRequest {
  orderId: string;
  notes?: string;
  // Optional: either provide existing window ID or create new window
  delivery_time_window_id?: string;
  delivery_window_details?: {
    slot_id: string;
    preferred_date: string;
    special_instructions?: string;
  };
  /**
   * Optional stock corrections for cooked-food lines, for merchants who know
   * how many portions are left once this order is in the kitchen.
   */
  food_stock_updates?: FoodConfirmationStockUpdate[];
  /**
   * ASAP pickup/delivery: minutes until ready (15/30/45/60 or custom 5–180).
   * Cooked food always uses it (WhatsApp one-tap defaults to 30). Non-food
   * ASAP orders use it only when sent: the order is then marked ready
   * automatically when the time is up (it stays `confirmed` until then).
   */
  ready_in_minutes?: number;
  /** Kitchen has no table for an eat-in request. Payment request is unchanged. */
  eat_in_unavailable?: boolean;
  /**
   * Eat-in cooked food only: free-text table (max 40 chars) given at confirm.
   * Empty is ignored. Rejected for orders where the client did not choose eat in.
   */
  table_label?: string | null;
  /**
   * Eat-in cooked food only: one of the location's tables
   * (GET /business-locations/:id/tables). Wins over table_label; the table's
   * name is copied into table_label. Must belong to the order's location.
   */
  table_id?: string | null;
}

export interface GetOrderRequest {
  orderId: string;
  phone_number?: string;
}

/** Order payment_status values meaning the order has been paid at some point. */
const ORDER_WAS_PAID_STATUSES: ReadonlySet<string> = new Set([
  'paid',
  'authorized',
  'refunded',
  'partially_refunded',
]);

export interface RetryOrderPaymentOptions {
  stripePaymentMethod?: 'payment_sheet';
  phoneNumber?: string;
  /** Client Idempotency-Key (header or body); same key within 10 min sends nothing new. */
  idempotencyKey?: string;
  /** Pay-after retry only: also save a changed number to the client's payment phones (D3). */
  savePhone?: boolean;
}

/** #545 response for a pay-after-confirm MoMo retry. */
export interface PayAfterRetryResponse {
  success: true;
  payment_rail: 'mobile_money' | 'wallet';
  result: PayAfterRetryResult;
  message: string;
  phone_masked: string | null;
  superseded_transaction_id: string | null;
  payment_transaction: { id: string; reference: string; status: string } | null;
  prompt_expires_at: string | null;
  retry_after_seconds?: number;
  idempotent_replay?: boolean;
  pay_by: string | null;
}

export interface ClaimAvailabilityResponse {
  success: boolean;
  code?: string;
  currency?: string;
  owed_balance?: number;
  orderOpenStatus: boolean;
  hasEnoughFundsForHold: boolean;
  needsTopUpToClaim: boolean;
  holdAmount: number;
  message: string;
  holdPercentage: number;
  rawHoldAmount: number;
  ceilingApplied: boolean;
  ceilingXaf: number | null;
  availableBalance: number;
  shortfallXaf: number;
}

export interface CompleteDeliveryRequest {
  orderId: string;
  pin?: string;
  overwriteCode?: string;
  pinMessageId?: string;
  useLatestSharedPin?: boolean;
}

/** order_holds row including settlement timestamps (GraphQL schema after migration). */
type OrderHoldWithSettlement = Order_Holds & {
  item_settlement_completed_at?: string | null;
  delivery_settlement_completed_at?: string | null;
};

/** Outcome of an item/delivery settlement stage. */
export type SettlementOutcome =
  | 'settled'
  | 'queued_for_retry'
  /** Another worker holds the stage lease right now; nothing was moved by this call. */
  | 'in_progress'
  /** Retry refused: the order was cancelled/refunded/failed. The retry row was cleared and alerted. */
  | 'not_settleable';

type InventoryQuantityRequest = {
  business_inventory_id?: string;
  quantity?: number;
  item_variant_id?: string | null;
  variant_snapshot?: { quantity?: number | string | null } | null;
};

type OrderDeliveryFeeInfo = {
  deliveryFee: number;
  method: 'distance_based' | 'flat_fee';
  currency: string;
  country: string;
  baseDeliveryFee: number;
  perKmDeliveryFee: number;
  isFirstOrderClient: boolean;
  firstOrderDeliveryFeePromo: boolean;
  firstOrderBaseDeliveryDiscountAmount: number;
  baseDeliveryFeeBeforeDiscount: number;
  distance?: number;
  deliveryFeeWaived?: boolean;
  deliveryFeeBeforeWaiver?: number;
  itemSubtotal?: number;
  businessId?: string;
  businessLocationId?: string;
};

// Custom interface for complex order data with all relationships
export interface OrderWithDetails {
  id: string;
  order_number: string;
  client_id: string;
  business_id: string;
  business_location_id: string;
  assigned_agent_id?: string;
  delivery_address_id: string;
  fulfillment_method?: 'delivery' | 'pickup' | 'shipping';
  fulfillment_timing?: 'asap' | 'scheduled' | null;
  promised_ready_at?: string | null;
  promised_fulfill_by?: string | null;
  subtotal: number;
  base_delivery_fee: number;
  per_km_delivery_fee: number;
  tax_amount: number;
  service_fee?: number;
  total_amount: number;
  currency: string;
  current_status: string;
  estimated_delivery_time?: string;
  actual_delivery_time?: string;
  special_instructions?: string;
  preferred_delivery_time?: string;
  payment_method?: string;
  payment_status?: string;
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
  verified_agent_delivery?: boolean;
  shipping_tracking_number?: string;
  shipping_carrier?: string;
  shipped_at?: string;
  received_at?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  access_reason: string;
  client?: {
    id: string;
    user_id: string;
    user: {
      id: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number: string;
    };
  };
  business?: {
    id: string;
    user_id: string;
    name: string;
    user: {
      id: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number: string;
    };
  };
  business_location?: {
    id: string;
    name: string;
    location_type: string;
    address: {
      id: string;
      address_line_1: string;
      address_line_2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
      latitude?: number;
      longitude?: number;
    };
  };
  delivery_address?: {
    id: string;
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
    latitude?: number;
    longitude?: number;
  };
  assigned_agent?: {
    id: string;
    user_id: string;
    is_verified: boolean;
    user: {
      id: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number: string;
    };
  };
  order_items?: Array<{
    id: string;
    business_inventory_id: string;
    item_id: string;
    item_name: string;
    item_description?: string;
    unit_price: number;
    quantity: number;
    total_price: number;
    special_instructions?: string;
    item?: {
      id: string;
      sku: string;
      name: string;
      description?: string;
      currency: string;
      model?: string;
      color?: string;
      weight?: number;
      weight_unit?: string;
      dimensions?: string;
      brand?: {
        id: string;
        name: string;
        description?: string;
      };
      item_sub_category?: {
        id: string;
        name: string;
        description?: string;
        item_category: {
          id: string;
          name: string;
          description?: string;
        };
      };
      item_images?: Array<{
        id: string;
        image_url: string;
        alt_text?: string;
        display_order: number;
      }>;
    };
  }>;
  order_status_history?: Array<{
    id: string;
    order_id: string;
    status: string;
    previous_status?: string;
    notes?: string;
    changed_by_type: string;
    changed_by_user_id: string;
    created_at: string;
    changed_by_user: {
      id: string;
      first_name: string;
      last_name: string;
      email: string;
      agent?: {
        id: string;
        user: {
          first_name: string;
          last_name: string;
          email: string;
        };
      };
      business?: {
        id: string;
        name: string;
        user: {
          first_name: string;
          last_name: string;
          email: string;
        };
      };
      client?: {
        id: string;
        user: {
          first_name: string;
          last_name: string;
          email: string;
        };
      };
    };
  }>;
  order_holds?: Array<{
    id: string;
    client_id: string;
    agent_id: string;
    client_hold_amount: number;
    agent_hold_amount: number;
    delivery_fees: number;
    currency: string;
    status: string;
    created_at: string;
    updated_at: string;
  }>;
  delivery_time_windows?: Array<Delivery_Time_Windows>;
}

const CAS_ACTIVATE_PAID_DEPOSIT = `
  mutation CasActivatePaidDeposit(
    $orderId: uuid!
    $now: timestamptz!
    $liveStatuses: [order_status!]!
    $pendingDeposit: [order_deposit_status_enum!]!
  ) {
    update_orders(
      where: {
        _and: [
          { id: { _eq: $orderId } }
          { current_status: { _in: $liveStatuses } }
          { deposit_status: { _in: $pendingDeposit } }
        ]
      }
      _set: {
        deposit_status: paid
        current_status: pending
        payment_status: "pending"
        updated_at: $now
      }
    ) { affected_rows }
  }
`;

const MARK_DEPOSIT_CAPTURED_ONLY = `
  mutation MarkDepositCapturedOnly(
    $orderId: uuid!
    $pendingDeposit: [order_deposit_status_enum!]!
  ) {
    update_orders(
      where: {
        _and: [
          { id: { _eq: $orderId } }
          { deposit_status: { _in: $pendingDeposit } }
        ]
      }
      _set: { deposit_status: paid }
    ) { affected_rows }
  }
`;

/**
 * Singleton order orchestration.
 * Request identity is resolved via nestjs-cls through HasuraUserService
 * (optional explicit RequestContext on HasuraUserService methods).
 * Must remain usable from HTTP and payment callbacks without Nest Scope.REQUEST.
 */
/** The agent side of a claim: `users` row fields the claim core reads. */
export interface ClaimingAgentUser {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
}

/** The `agents` row fields the claim core reads. */
export interface ClaimingAgent {
  id: string;
  is_verified?: boolean | null;
  is_internal?: boolean | null;
}

export type { ClaimAssignment } from './dedicated-claim.port';

/** Optional body field on POST /orders/offers/decline (#594). */
export interface DeclineOrderOfferRequest {
  orderId: string;
  reason?: string | null;
}

export const ADMIN_FULL_REFUND_DEPOSIT_FAILED_MARKER = 'admin_full_refund_cancel_deposit_refund_failed';
export const ADMIN_FULL_REFUND_STEP_FAILED_MARKER = 'admin_full_refund_cancel_step_failed';
/** #626 D2: what the API says about a failed step (the detail is only logged / alerted). */
export const ADMIN_FULL_REFUND_STEP_FAILED_MESSAGE = 'Step failed; details are in the logs (alerted)';

/** #626 D2: the API's depositRefund.message on failure; the raw text is only logged / alerted. */
export const ADMIN_FULL_REFUND_DEPOSIT_FAILED_MESSAGE = 'Deposit refund failed; details are in the logs (alerted)';
export const ADMIN_FULL_REFUND_DEPOSIT_PENDING_MESSAGE =
  'Deposit payment not confirmed yet; if it is captured it will need a manual refund (alerted)';

/** What happened to a paid deposit on cancel. */
export type DepositCancelOutcome =
  | { status: 'none' }
  | { status: 'refunded' }
  | { status: 'forfeited' }
  /** #642 r2: the deposit was applied to the order payment (refunded with it, not here). */
  | { status: 'applied' }
  /** #642 r2: not settled yet (refund not started / deposit payment unconfirmed). */
  | { status: 'pending'; message: string }
  | { status: 'failed'; message: string; errorCode?: string };

export const ADMIN_CANCEL_STEP_FAILED_MARKER = 'admin_cancel_step_failed';
/** #642 r2 N3: the order is cancelled but no follow-up step ran (progress row not updated). */
export const ADMIN_CANCEL_STEP_NOT_STARTED_MESSAGE = 'Step not started; retry this request to run it (alerted)';
export const ADMIN_CANCEL_STEPS_NOT_STARTED_MESSAGE =
  'Order cancelled, but its follow-up steps (refunds, releases) did not start (alerted). Retry this request to run them.';

type AdminCancelRun = { failed: AdminCancelStepName[]; notStarted: boolean };

/** Statuses after which the commerce inventory hook must release committed stock. */
const INVENTORY_COMMITTED_STATUSES = new Set([
  'pending',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'assigned_to_agent',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'delivered',
]);
interface AdminCancelContext {
  kind: AdminCancelKind;
  order: Orders;
  previousStatus: string;
  adminUserId: string | null;
  notes?: string;
}

export interface CashDeliveryReimbursementSummary {
  amount: number;
  currency: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly accountsService: AccountsService,
    private readonly configService: ConfigService<Configuration>,
    private readonly orderStatusService: OrderStatusService,
    private readonly googleDistanceService: GoogleDistanceService,
    private readonly addressesService: AddressesService,
    private readonly mobilePaymentsService: MobilePaymentsService,
    private readonly mobilePaymentsDatabaseService: MobilePaymentsDatabaseService,
    private readonly mobilePaymentPhonesService: MobilePaymentPhonesService,
    private readonly notificationsService: NotificationsService,
    private readonly orderRecipientNotifications: OrderRecipientNotificationsService,
    private readonly fxEstimateService: FxEstimateService,
    private readonly recipientsService: RecipientsService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly deliveryWindowsService: DeliveryWindowsService,
    private readonly commissionsService: CommissionsService,
    private readonly agentHoldService: AgentHoldService,
    private readonly pdfService: PdfService,
    private readonly orderQueueService: OrderQueueService,
    private readonly waitAndExecuteScheduleService: WaitAndExecuteScheduleService,
    private readonly deliveryPinService: DeliveryPinService,
    private readonly deliveryPinShareService: DeliveryPinShareService,
    private readonly orderRefundsService: OrderRefundsService,
    private readonly loyaltyService: LoyaltyService,
    private readonly paymentRoutingService: PaymentRoutingService,
    private readonly stripeCheckoutService: StripeCheckoutService,
    private readonly stripeCaptureService: StripeCaptureService,
    private readonly stripeRefundService: StripeRefundService,
    private readonly taxCheckoutBuilder: StripeTaxCheckoutBuilderService,
    private readonly taxCalculationService: StripeTaxCalculationService,
    private readonly orderOffersService: OrderOffersService,
    private readonly cancellationPolicyService: CancellationPolicyService,
    private readonly locationsService: LocationsService,
    private readonly orderSystemJobsService: OrderSystemJobsService,
    private readonly orderCleanupService: OrderCleanupService,
    private readonly orderAcceptanceService: OrderAcceptanceService,
    private readonly fulfillmentPromiseService: FulfillmentPromiseService,
    private readonly orderMarkReadyService: OrderMarkReadyService,
    private readonly orderPickupMonitorService: OrderPickupMonitorService,
    private readonly orderReassignmentService: OrderReassignmentService,
    private readonly orderEventsService: OrderEventsService,
    private readonly geoScope: GeoScopeService,
    private readonly deliveryAvailabilityService: DeliveryAvailabilityService,
    private readonly eventEmitter: EventEmitter2,
    private readonly foodOrdersService: FoodOrdersService,
    private readonly cookedFoodPickupFlow: CookedFoodPickupFlowService,
    private readonly depositCalculationService: DepositCalculationService,
    private readonly serviceFeeService: ServiceFeeService,
    private readonly depositLedgerService: DepositLedgerService,
    private readonly depositRefundService: DepositRefundService,
    private readonly variantInventory: VariantInventoryService,
    private readonly siteEventsService: SiteEventsService,
    @Optional()
    private readonly commerceOrderInventoryHook?: CommerceOrderInventoryHook,
    @Optional()
    private readonly representativeCompensationService?: RepresentativeCompensationService,
    @Optional()
    private readonly creditsService?: CreditsService,
    @Optional()
    private readonly purchaseCreditsService?: PurchaseCreditsService,
    @Optional()
    private readonly moduleRef?: ModuleRef,
    @Optional()
    private readonly agentContractGate?: AgentContractGateService,
    @Optional()
    private readonly dedicatedAgentsConfig?: DedicatedAgentsConfigService,
    @Optional()
    private readonly dedicatedSlotReminder?: DedicatedSlotReminderService,
    @Optional()
    private readonly dedicatedCheckoutCoverage?: DedicatedCheckoutCoverageService,
    @Optional()
    private readonly dedicatedHeadsUp?: DedicatedHeadsUpService,
    @Optional()
    private readonly designatedFirst?: DesignatedFirstService,
    @Optional()
    private readonly orderTaxLifecycle?: OrderTaxLifecycleService,
    @Optional()
    private readonly cashAtPickupService?: CashAtPickupService,
    @Optional()
    private readonly posthog?: PostHogService,
    @Optional()
    private readonly paymentMethodFeeConfigService?: PaymentMethodFeeConfigService,
    @Optional()
    private readonly agentCashLedgerService?: AgentCashLedgerService,
    @Optional()
    private readonly agentCashReimbursementsService?: AgentCashReimbursementsService,
    @Optional()
    private readonly eligibleAgentsQueryService?: EligibleAgentsQueryService,
    @Optional()
    private readonly itemPriceNegotiationsService?: ItemPriceNegotiationsService
  ) {}

  private emitOrderPaid(orderId: string): void {
    this.eventEmitter.emit(ORDER_PAID_EVENT, { orderId });
  }

  private capturePaymentInitiationFailure(
    userId: string,
    orderId: string,
    properties: Record<string, unknown>
  ): void {
    try {
      this.posthog?.capture({
        distinctId: userId,
        event: 'payment_failed',
        properties: {
          orderId,
          ...properties,
          failure_stage: 'initiation',
          failure_reason: 'payment_initiation_failed',
        },
      });
    } catch {
      this.logger.warn('PostHog payment failure tracking failed');
    }
  }

  /** System cancel for unpaid pay-after orders (after confirm or after agent assignment). */
  async cancelUnpaidCookedFoodAfterConfirm(
    orderId: string
  ): Promise<{ cancelled: boolean; skipped?: boolean; reason?: string }> {
    const order = await this.getOrderDetails(orderId).catch(() => null);
    if (order && isPayAfterAgentAssignedOrder(order as any)) {
      return this.cancelUnpaidPayAfterAgentAssigned(order);
    }
    return this.orderCleanupService.cancelUnpaidPendingPaymentAsSystem(
      orderId,
      'Client did not pay within the allowed time after confirm',
      { allowConfirmedUnpaid: true, releaseInventory: true }
    );
  }

  /**
   * System cancel when a client fails to pay within the allowed window after a
   * delivery agent accepted a deferred Pay Now delivery order.
   * Cancels via unpaid CAS (no cancellation fee), releases agent hold with no
   * strike, supersedes pending MoMo attempts, and notifies all parties.
   */
  private async cancelUnpaidPayAfterAgentAssigned(
    order: Orders
  ): Promise<{ cancelled: boolean; skipped?: boolean; reason?: string }> {
    const res = await this.orderCleanupService.cancelUnpaidPendingPaymentAsSystem(
      order.id,
      'Client did not pay within the allowed time after delivery agent assignment',
      {
        allowAssignedUnpaid: true,
        notifyViaStatusUpdated: true,
        releaseInventory: true,
      }
    );
    if (res.cancelled) {
      await this.supersedePendingOrderTxsOnCancel(order);
      await this.orderPickupMonitorService.clearMonitoring(order.id).catch(() => undefined);
      await this.releaseAgentHoldOnUnpaidCancel(order);
    }
    return res;
  }

  private async releaseAgentHoldOnUnpaidCancel(order: Orders): Promise<void> {
    if (!order.assigned_agent_id) return;
    try {
      const agentUserId =
        order.assigned_agent?.user_id || order.assigned_agent?.user?.id;
      if (!agentUserId) return;
      const agentAccount = await this.hasuraSystemService.getAccount(
        agentUserId,
        order.currency
      );
      if (!agentAccount) return;
      const orderHold = await this.findOrderHold(order.id);
      const holdRow = orderHold
        ? await this.getOrCreateOrderHold(order.id)
        : null;
      if (holdRow && Number(holdRow.agent_hold_amount) > 0) {
        await this.releaseDroppedAgentHold(
          order,
          agentAccount.id,
          holdRow.agent_hold_amount
        );
      }
      if (holdRow) {
        await this.updateOrderHold(holdRow.id, { status: 'cancelled' });
      }
    } catch (error: any) {
      this.logger.warn(
        `Failed to release agent hold on unpaid cancel for ${order.id}: ${error?.message}`
      );
    }
  }

  private async canAccessOrder(userId: string, orderId: string): Promise<boolean> {
    return this.geoScope.coversOrder(
      userId,
      PlatformPermissions.ORDERS_CROSS_BUSINESS,
      orderId
    );
  }

  private async requireBusinessOrderAccess(
    orderId: string,
    personaMessage: string,
    unauthorizedMessage: string,
    actor?: AuthorizedBusinessActor
  ): Promise<string> {
    const order = await this.getOrderDetails(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (actor) {
      this.assertActorOwnsOrder(order, actor, unauthorizedMessage);
      return actor.userId;
    }
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'business', personaMessage);
    if (order.business.user_id !== user.id) {
      throw new HttpException(unauthorizedMessage, HttpStatus.FORBIDDEN);
    }
    return user.id;
  }

  private assertActorOwnsOrder(
    order: { business_id?: string; business_location_id?: string },
    actor: AuthorizedBusinessActor,
    message: string
  ): void {
    if (
      order.business_id !== actor.businessId ||
      order.business_location_id !== actor.locationId
    ) {
      throw new HttpException(message, HttpStatus.FORBIDDEN);
    }
  }

  private requireActivePersona(
    user: any,
    persona: PersonaId,
    message: string
  ): void {
    const active = resolveActivePersonaWithDefault(
      user,
      this.hasuraUserService.sessionPersonaContext()
    );
    if (active !== persona) {
      throw new HttpException(message, HttpStatus.FORBIDDEN);
    }
  }

  private requireAgentRecord(user: any) {
    if (!user.agent?.id) {
      throw new HttpException(
        'Agent profile is missing',
        HttpStatus.FORBIDDEN
      );
    }
    return user.agent;
  }

  private requireClientRecord(user: any) {
    if (!user.client?.id) {
      throw new HttpException(
        'Client profile is missing',
        HttpStatus.FORBIDDEN
      );
    }
    return user.client;
  }

  async getCurrentClientId(): Promise<string> {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'client', 'Only clients can validate discount codes');
    const client = this.requireClientRecord(user);
    return client.id;
  }

  private requireBusinessRecord(user: any) {
    if (!user.business?.id) {
      throw new HttpException(
        'Business profile is missing',
        HttpStatus.FORBIDDEN
      );
    }
    return user.business;
  }

  private computeUnitPriceFromBase(
    base: number,
    deal?: { discount_type: string; discount_value: number }
  ): number {
    if (!deal) {
      return base;
    }
    if (deal.discount_type === 'percentage') {
      const discounted = base - (base * deal.discount_value) / 100;
      return discounted > 0 ? discounted : 0;
    }
    if (deal.discount_type === 'fixed') {
      const discounted = base - deal.discount_value;
      return discounted > 0 ? discounted : 0;
    }
    return base;
  }

  private getRequestedQuantitiesByInventory(
    items: InventoryQuantityRequest[],
    inventories?: Array<{ id?: string }> | null
  ): Map<string, number> {
    return sumStockUnitsByInventory(items, inventories);
  }

  private baseUnitsForStockChoice(
    items: OrderItem[],
    inventories: Array<{ id?: string }> | null,
    parentId: string,
    variantId: string | null
  ): number {
    const lines = items.filter(
      (line) =>
        line.business_inventory_id === parentId &&
        (line.item_variant_id ?? null) === variantId
    );
    const totals = this.getRequestedQuantitiesByInventory(lines, inventories);
    return totals.get(parentId) ?? 0;
  }

  private assertMaxOrderQuantity(
    inventory: { item?: { name?: string; max_order_quantity?: number | null } },
    requestedBaseUnits: number
  ): void {
    const maxOrderQuantity = inventory.item?.max_order_quantity;
    if (maxOrderQuantity == null || requestedBaseUnits <= maxOrderQuantity) return;
    const name = inventory.item?.name ?? 'item';
    throw new Error(
      `Item ${name} exceeds max order quantity. Max: ${maxOrderQuantity}, Requested: ${requestedBaseUnits}`
    );
  }

  private assertBaseUnitLimits(
    inventory: {
      computed_available_quantity: number;
      item?: { name?: string };
    },
    requestedBaseUnits: number,
    ignoresStock: boolean
  ): void {
    if (ignoresStock || requestedBaseUnits <= inventory.computed_available_quantity) return;
    const name = inventory.item?.name ?? 'item';
    throw new Error(
      `Insufficient quantity for item ${name}. Available: ${inventory.computed_available_quantity}, Requested: ${requestedBaseUnits}`
    );
  }

  private computeUnitPriceFromVariantOrInventory(
    businessInventory: any,
    variant: any | null,
    deal?: { discount_type: string; discount_value: number }
  ): number {
    const base = resolveEffectiveUnitPrice({
      inventorySellingPrice: businessInventory.selling_price,
      variant,
      overrides: businessInventory.variant_price_overrides ?? [],
    });
    return this.computeUnitPriceFromBase(base, deal);
  }

  private initialDepositQuote(
    lineContexts: Array<{ inventory: any; variant: any }>,
    items: Array<{ quantity: number }>,
    dealsMap: Record<string, { discount_type: string; discount_value: number }>,
    currency: string,
    orderTotal: number,
    netLines?: Array<{ clientUnitPrice: number }>
  ) {
    const lines = lineContexts.map((ctx, idx) =>
      this.depositLineInput(ctx, items[idx]?.quantity ?? 0, dealsMap, netLines?.[idx])
    );
    return this.depositCalculationService.calculateItemDeposit({
      lines,
      currency,
      orderTotal,
    });
  }

  private depositLineInput(
    ctx: { inventory: any; variant: any },
    quantity: number,
    dealsMap: Record<string, { discount_type: string; discount_value: number }>,
    netLine?: { clientUnitPrice: number }
  ) {
    const item = ctx.inventory.item;
    return {
      unitPrice:
        netLine?.clientUnitPrice ??
        this.computeUnitPriceFromVariantOrInventory(
          ctx.inventory,
          ctx.variant,
          dealsMap[ctx.inventory.id]
        ),
      quantity,
      initialDepositEnabled: item?.initial_deposit_enabled === true,
      initialDepositPercent: item?.initial_deposit_percent ?? null,
      isCookedFood: lineIsCookedFood(item),
    };
  }

  private shouldCollectInitialDeposit(input: {
    cookedFoodFulfillment: boolean;
    paymentTiming: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
    rail: 'mobile_money' | 'stripe' | 'wallet';
    depositAmount: number;
  }): boolean {
    if (input.cookedFoodFulfillment || input.depositAmount <= 0) return false;
    return this.depositCalculationService.isDepositRequired(
      input.paymentTiming,
      input.rail
    );
  }

  private orderItemDepositSnapshot(
    collect: boolean,
    line?: { initialDepositPercent: number | null; initialDepositAmount: number | null }
  ) {
    if (!collect || !line?.initialDepositPercent) {
      return { initial_deposit_percent: null, initial_deposit_amount: null };
    }
    return {
      initial_deposit_percent: line.initialDepositPercent,
      initial_deposit_amount: line.initialDepositAmount,
    };
  }

  private primaryVariantImageUrl(variant: any): string | null {
    const images = variant?.item_variant_images ?? [];
    if (!Array.isArray(images) || images.length === 0) {
      return null;
    }
    const primary =
      images.find((im: any) => im?.is_primary === true) ?? images[0];
    return typeof primary?.image_url === 'string' ? primary.image_url : null;
  }

  private buildVariantSnapshot(
    variant: any,
    resolvedUnitPrice?: number
  ): Record<string, unknown> | null {
    if (!variant) {
      return null;
    }
    return {
      price: variant.price ?? null,
      resolved_unit_price:
        resolvedUnitPrice != null ? resolvedUnitPrice : null,
      quantity: packQuantityOf(variant),
      weight: variant.weight ?? null,
      weight_unit: variant.weight_unit ?? null,
      dimensions: variant.dimensions ?? null,
      color: variant.color ?? null,
      image_url: this.primaryVariantImageUrl(variant),
    };
  }

  private resolveVariantForOrderLine(
    orderLine: OrderItem,
    inventoryRow: any
  ): any | null {
    try {
      return resolveShopperVariant({
        requestedVariantId: orderLine.item_variant_id,
        inventoryRow,
      });
    } catch (error: any) {
      if (error instanceof ShopperVariantResolveException) {
        throw new HttpException(
          {
            success: false,
            message: error.message,
            error: error.code,
          },
          HttpStatus.BAD_REQUEST
        );
      }
      throw error;
    }
  }

  private async getActiveDealsByBusinessInventoryIds(
    inventoryItemIds: string[],
    now: string
  ): Promise<
    Record<
      string,
      { discount_type: string; discount_value: number; end_at: string }
    >
  > {
    if (!inventoryItemIds.length) {
      return {};
    }

    const query = `
      query GetActiveItemDeals($inventoryItemIds: [uuid!]!, $now: timestamptz!) {
        item_deals(
          where: {
            inventory_item_id: { _in: $inventoryItemIds }
            is_active: { _eq: true }
            start_at: { _lte: $now }
            end_at: { _gte: $now }
          }
        ) {
          inventory_item_id
          discount_type
          discount_value
          end_at
        }
      }
    `;

    try {
      const response = await this.hasuraSystemService.executeQuery(query, {
        inventoryItemIds,
        now,
      });
      const deals =
        (response.item_deals as Array<{
          inventory_item_id: string;
          discount_type: string;
          discount_value: number;
          end_at: string;
        }>) ?? [];

      const result: Record<
        string,
        { discount_type: string; discount_value: number; end_at: string }
      > = {};

      deals.forEach((deal) => {
        if (!result[deal.inventory_item_id]) {
          result[deal.inventory_item_id] = {
            discount_type: deal.discount_type,
            discount_value: deal.discount_value,
            end_at: deal.end_at,
          };
        }
      });

      return result;
    } catch (error) {
      this.logger.error('Failed to fetch item deals for order pricing:', safeErrorMessage(error));
      return {};
    }
  }

  private async processBatch(
    request: BatchOrderStatusChangeRequest,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: (orderId: string) => Promise<{ order: any; message: string }>
  ): Promise<BatchOrderStatusChangeResult> {
    if (!request.orderIds?.length) {
      throw new HttpException(
        'At least one orderId is required',
        HttpStatus.BAD_REQUEST
      );
    }

    const results: BatchOrderStatusChangeItemResult[] = [];

    for (const orderId of request.orderIds) {
      try {
        const response = await handler(orderId);
        results.push({
          orderId,
          success: true,
          message: response.message,
          order: response.order,
        });
      } catch (error: any) {
        const message =
          error?.response?.data?.error || error.message || 'Unknown error';
        const response =
          error instanceof HttpException ? error.getResponse() : null;
        const body =
          response && typeof response === 'object'
            ? (response as Record<string, unknown>)
            : { message: error?.message };
        const coded = withCashAtDeliveryErrorCode(body) as Record<string, unknown>;
        const code =
          typeof coded.code === 'string'
            ? coded.code
            : typeof coded.error === 'string' &&
                /^[A-Z][A-Z0-9_]+$/.test(coded.error)
              ? coded.error
              : undefined;
        results.push({ orderId, success: false, message, ...(code ? { code } : {}) });
      }
    }

    return {
      success: results.some((result) => result.success),
      results,
    };
  }

  /**
   * Transform order delivery fees to show agent commission amounts (optimized version)
   */
  transformOrderForAgentSync(
    order: any,
    isAgentVerified: boolean,
    commissionConfig: any,
    holdPercentage: number
  ): any {
    try {
      // Calculate agent commissions using synchronous method
      const earnings = this.commissionsService.calculateAgentEarningsSync(
        {
          id: order.id,
          base_delivery_fee: order.base_delivery_fee,
          per_km_delivery_fee: order.per_km_delivery_fee,
          currency: order.currency,
          first_order_delivery_fee_promo: order.first_order_delivery_fee_promo,
        },
        isAgentVerified,
        commissionConfig
      );

      // Calculate agent hold amount (needed to claim the order)
      // Note: We need subtotal for this calculation, but it will be removed from the response
      const agentHoldAmount =
        order.subtotal !== undefined
          ? (order.subtotal * holdPercentage) / 100
          : 0;

      // Remove financial fields and order_holds, add delivery_commission and agent_hold_amount
      const {
        base_delivery_fee: _base_delivery_fee,
        per_km_delivery_fee: _per_km_delivery_fee,
        subtotal: _subtotal,
        total_amount: _total_amount,
        order_holds: _order_holds,
        ...restOrder
      } = order;

      // Cash at Delivery: the agent must see the exact cash to hand the
      // merchant at pickup (X) and the cash to collect from the client (Y).
      const cashAtDeliveryFields = isCashAtDeliveryOrder(order)
        ? {
            merchant_cash_amount: resolveOrderMerchantCashAmount(order),
            client_cash_to_collect: Number(order.total_amount) || 0,
          }
        : {};

      // Agents must not see GMV (total_amount), but need remainder when deposit is paid/applied
      const depositPaid =
        this.depositCalculationService.isDepositCollected(order);
      const amountDue = depositPaid
        ? this.depositCalculationService.remainderPaymentAmount(order)
        : undefined;

      // Restrict order_items to agent-allowed fields only (no name, image, brand)
      const orderItems = restOrder.order_items?.map((item: any) => {
        const {
          unit_price: _unit_price,
          total_price: _total_price,
          item_name: _item_name,
          item_description: _item_description,
          ...restItem
        } = item;
        const it = restItem.item;
        const restrictedItem =
          it == null
            ? undefined
            : {
                weight: it.weight,
                weight_unit: it.weight_unit,
                dimensions: it.dimensions,
                is_fragile: it.is_fragile,
                is_perishable: it.is_perishable,
                item_sub_category: it.item_sub_category
                  ? {
                      name: it.item_sub_category.name,
                      item_category: it.item_sub_category.item_category
                        ? { name: it.item_sub_category.item_category.name }
                        : undefined,
                    }
                  : undefined,
              };
        return { ...restItem, item: restrictedItem };
      });

      return withDeliveryContactForFulfiller({
        ...restOrder,
        ...(amountDue != null ? { amount_due: amountDue } : {}),
        ...cashAtDeliveryFields,
        delivery_commission: earnings.totalEarnings,
        agent_hold_amount: agentHoldAmount,
        order_items: orderItems,
      });
    } catch (error: any) {
      this.logger.warn(
        `Failed to transform order ${order.id} for agent: ${error.message}`
      );
      // Return original order if transformation fails
      return order;
    }
  }

  /**
   * Transform order delivery fees to show agent commission amounts
   */
  async transformOrderForAgent(
    order: any,
    isAgentVerified: boolean
  ): Promise<any> {
    try {
      // Calculate agent commissions
      const earnings = await this.commissionsService.calculateAgentEarnings(
        order.id,
        isAgentVerified
      );

      // Replace delivery fees with agent commission amounts
      return {
        ...order,
        base_delivery_fee: earnings.baseDeliveryCommission,
        per_km_delivery_fee: earnings.perKmDeliveryCommission,
      };
    } catch (error: any) {
      this.logger.warn(
        `Failed to transform order ${order.id} for agent: ${error.message}`
      );
      // Return original order if transformation fails
      return order;
    }
  }

  /**
   * Transform multiple orders to show agent commission amounts (optimized version)
   */
  transformOrdersForAgentSync(
    orders: any[],
    isAgentVerified: boolean,
    commissionConfig: any,
    holdPercentage: number
  ): any[] {
    try {
      return orders.map((order) =>
        this.transformOrderForAgentSync(
          order,
          isAgentVerified,
          commissionConfig,
          holdPercentage
        )
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to transform orders for agent: ${error.message}`
      );
      // Return original orders if transformation fails
      return orders;
    }
  }

  private extractOrderCurrencies(orders: any[]): string[] {
    const currencies = orders
      .map((order) => order.currency)
      .filter((currency): currency is string => Boolean(currency));
    return Array.from(new Set(currencies));
  }

  private async getAgentCautionByCurrencies(
    userId: string,
    currencies: string[]
  ): Promise<Map<string, number>> {
    if (currencies.length === 0) {
      return new Map();
    }

    const cautionEntries = await Promise.all(
      currencies.map(async (currency) => {
        const account = await this.hasuraSystemService.getAccount(userId, currency);
        return [currency, Number(account?.available_balance ?? 0)] as const;
      })
    );

    return new Map(cautionEntries);
  }

  private async attachAgentCautionAmounts(
    userId: string,
    orders: any[]
  ): Promise<any[]> {
    if (!orders.length) {
      return orders;
    }

    const currencies = this.extractOrderCurrencies(orders);
    const cautionByCurrency = await this.getAgentCautionByCurrencies(
      userId,
      currencies
    );

    return orders.map((order) => ({
      ...order,
      agent_caution_amount: cautionByCurrency.get(order.currency) ?? 0,
    }));
  }

  private parseFiniteCoord(value: unknown): number | null {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  /** Approximate straight-line km from agent GPS to pickup (null if unknown). */
  private attachPickupDistances(
    orders: any[],
    agentLocation: { latitude: number; longitude: number } | null
  ): any[] {
    if (!agentLocation || !orders.length) return orders;
    return orders.map((order) => {
      const lat = this.parseFiniteCoord(
        order.business_location?.address?.latitude
      );
      const lng = this.parseFiniteCoord(
        order.business_location?.address?.longitude
      );
      if (lat == null || lng == null) return order;
      const km = haversineDistanceKm(
        agentLocation.latitude,
        agentLocation.longitude,
        lat,
        lng
      );
      return { ...order, pickup_distance_km: Math.round(km * 10) / 10 };
    });
  }

  /**
   * Transform multiple orders to show agent commission amounts
   */
  async transformOrdersForAgent(
    orders: any[],
    isAgentVerified: boolean
  ): Promise<any[]> {
    try {
      return Promise.all(
        orders.map((order) =>
          this.transformOrderForAgent(order, isAgentVerified)
        )
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to transform orders for agent: ${error.message}`
      );
      // Return original orders if transformation fails
      return orders;
    }
  }

  /**
   * Check if current user is an agent and get verification status
   */
  private async getAgentInfo(): Promise<{
    isAgent: boolean;
    isVerified: boolean;
  } | null> {
    try {
      const user = await this.hasuraUserService.getUser();
      if (!isActivePersona(user, 'agent') || !user.agent) {
        return { isAgent: false, isVerified: false };
      }

      return {
        isAgent: true,
        isVerified: user.agent.is_verified || false,
      };
    } catch (error: any) {
      this.logger.warn(`Failed to get agent info: ${error.message}`);
      return null;
    }
  }

  private async confirmExistingDeliveryWindow(
    windowId: string,
    orderId: string,
    confirmedBy: string,
    timezone: string
  ): Promise<string> {
    // Verify the delivery window exists and belongs to this order
    const query = `
      query GetDeliveryWindow($windowId: uuid!) {
        delivery_time_windows_by_pk(id: $windowId) {
          id
          order_id
          is_confirmed
          preferred_date
          time_slot_start
          time_slot_end
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      windowId,
    });

    const window = result.delivery_time_windows_by_pk;
    if (!window) {
      throw new HttpException(
        'Delivery time window not found',
        HttpStatus.NOT_FOUND
      );
    }

    if (window.order_id !== orderId) {
      throw new HttpException(
        'Delivery time window does not belong to this order',
        HttpStatus.BAD_REQUEST
      );
    }

    if (
      shouldReuseConfirmedDeliveryWindow({
        windowOrderId: window.order_id,
        requestOrderId: orderId,
        isConfirmed: window.is_confirmed,
      })
    ) {
      return window.id;
    }

    const now = this.getCurrentTimeInTimezone(timezone);
    const [startHours, startMinutes] = window.time_slot_start
      .split(':')
      .map(Number);
    const windowDateTime = this.createDateTimeInTimezone(
      window.preferred_date,
      startHours,
      startMinutes,
      timezone
    );

    if (windowDateTime < now) {
      throw new HttpException(
        'Delivery time window is in the past. Please create a new time window. Current time is ' +
          now.toISOString() +
          ' and window time is ' +
          windowDateTime.toISOString(),
        HttpStatus.BAD_REQUEST
      );
    }

    const twoHoursFromNow = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    if (windowDateTime < twoHoursFromNow) {
      throw new HttpException(
        'Delivery time window must be at least 2 hours from now. Please create a new time window. Current time is ' +
          now.toISOString() +
          ' and window time is ' +
          windowDateTime.toISOString(),
        HttpStatus.BAD_REQUEST
      );
    }

    // Update the delivery window to confirmed
    const updateQuery = `
      mutation UpdateDeliveryWindow($windowId: uuid!, $confirmedBy: uuid!) {
        update_delivery_time_windows_by_pk(
          pk_columns: { id: $windowId }
          _set: {
            is_confirmed: true
            confirmed_at: "now()"
            confirmed_by: $confirmedBy
          }
        ) {
          id
        }
      }
    `;

    await this.hasuraSystemService.executeQuery(updateQuery, {
      windowId,
      confirmedBy,
    });

    return windowId;
  }

  private async createConfirmedDeliveryWindow(
    details: {
      slot_id: string;
      preferred_date: string;
      special_instructions?: string;
    },
    orderId: string,
    confirmedBy: string,
    timezone: string
  ): Promise<string> {
    // First, get the slot details to extract time_slot_start and time_slot_end
    const slotQuery = `
      query GetSlot($slotId: uuid!) {
        delivery_time_slots_by_pk(id: $slotId) {
          id
          start_time
          end_time
          is_active
        }
      }
    `;

    const slotResult = await this.hasuraSystemService.executeQuery(slotQuery, {
      slotId: details.slot_id,
    });

    const slot = slotResult.delivery_time_slots_by_pk;
    if (!slot) {
      throw new HttpException(
        'Delivery time slot not found',
        HttpStatus.NOT_FOUND
      );
    }

    if (!slot.is_active) {
      throw new HttpException(
        'Delivery time slot is not active',
        HttpStatus.BAD_REQUEST
      );
    }

    const now = this.getCurrentTimeInTimezone(timezone);
    const [startHours, startMinutes] = slot.start_time.split(':').map(Number);
    const windowDateTime = this.createDateTimeInTimezone(
      details.preferred_date,
      startHours,
      startMinutes,
      timezone
    );

    if (windowDateTime < now) {
      throw new HttpException(
        'Delivery time window is in the past. Please select a time that is at least 2 hours from now. Current time is ' +
          now.toISOString() +
          ' and window time is ' +
          windowDateTime.toISOString(),
        HttpStatus.BAD_REQUEST
      );
    }

    const twoHoursFromNow = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    if (windowDateTime < twoHoursFromNow) {
      throw new HttpException(
        'Delivery time window must be at least 2 hours from now. Please select a later time. Current time is ' +
          now.toISOString() +
          ' and window time is ' +
          windowDateTime.toISOString(),
        HttpStatus.BAD_REQUEST
      );
    }

    // Check if a delivery window already exists for this order
    const checkQuery = `
      query GetExistingWindow($orderId: uuid!) {
        delivery_time_windows(where: { order_id: { _eq: $orderId } }) {
          id
          is_confirmed
        }
      }
    `;

    const checkResult = await this.hasuraSystemService.executeQuery(
      checkQuery,
      {
        orderId,
      }
    );

    const existingWindow = checkResult.delivery_time_windows?.[0];

    if (existingWindow) {
      // Update existing delivery window
      const updateQuery = `
        mutation UpdateDeliveryWindow(
          $windowId: uuid!
          $slotId: uuid!
          $preferredDate: date!
          $timeSlotStart: time!
          $timeSlotEnd: time!
          $confirmedBy: uuid!
          $specialInstructions: String
        ) {
          update_delivery_time_windows_by_pk(
            pk_columns: { id: $windowId }
            _set: {
              slot_id: $slotId
              preferred_date: $preferredDate
              time_slot_start: $timeSlotStart
              time_slot_end: $timeSlotEnd
              is_confirmed: true
              confirmed_at: "now()"
              confirmed_by: $confirmedBy
              special_instructions: $specialInstructions
            }
          ) {
            id
          }
        }
      `;

      const updateResult = await this.hasuraSystemService.executeQuery(
        updateQuery,
        {
          windowId: existingWindow.id,
          slotId: details.slot_id,
          preferredDate: details.preferred_date,
          timeSlotStart: slot.start_time,
          timeSlotEnd: slot.end_time,
          confirmedBy,
          specialInstructions: details.special_instructions || null,
        }
      );

      return updateResult.update_delivery_time_windows_by_pk.id;
    } else {
      // Create new delivery window
      const createQuery = `
        mutation CreateDeliveryWindow($data: delivery_time_windows_insert_input!) {
          insert_delivery_time_windows_one(object: $data) {
            id
          }
        }
      `;

      const result = await this.hasuraSystemService.executeQuery(createQuery, {
        data: {
          order_id: orderId,
          slot_id: details.slot_id,
          preferred_date: details.preferred_date,
          time_slot_start: slot.start_time,
          time_slot_end: slot.end_time,
          is_confirmed: true,
          confirmed_at: 'now()',
          confirmed_by: confirmedBy,
          special_instructions: details.special_instructions,
        },
      });

      return result.insert_delivery_time_windows_one.id;
    }
  }

  private async updateOrderDeliveryWindow(
    orderId: string,
    windowId: string
  ): Promise<void> {
    const query = `
      mutation UpdateOrderDeliveryWindow($orderId: uuid!, $windowId: uuid!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { delivery_time_window_id: $windowId }
        ) {
          id
        }
      }
    `;

    await this.hasuraSystemService.executeQuery(query, {
      orderId,
      windowId,
    });
  }

  private async applyEatInUnavailable(
    request: ConfirmOrderRequest,
    order: { eat_in?: boolean | null; eat_in_unavailable?: boolean }
  ): Promise<void> {
    if (request.eat_in_unavailable !== true) return;
    if (order.eat_in !== true) {
      throw new HttpException(
        'Eat in was not requested for this order',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.cookedFoodPickupFlow.markEatInUnavailable(request.orderId);
    order.eat_in_unavailable = true;
  }

  /**
   * Table given with confirm. Only for a pending eat-in order (a replay of an
   * already-confirmed order never rewrites the table). Empty input is ignored.
   */
  private async resolveConfirmTable(
    request: ConfirmOrderRequest,
    order: {
      current_status?: string | null;
      eat_in?: boolean | null;
      eat_in_unavailable?: boolean | null;
      business_location_id?: string | null;
    }
  ): Promise<OrderTablePick | null> {
    const tableId = normalizeTableId(request.table_id);
    const label = tableId ? null : normalizeTableLabel(request.table_label);
    if (!tableId && !label) return null;
    assertOrderTakesTable(order);
    if (order.current_status !== 'pending') return null;
    return this.resolveTablePick(order.business_location_id, tableId, label);
  }

  /**
   * table_id → the location's table (validated) and its name as the label.
   * Free text → that label, linked to an active table with the same name
   * (case-insensitive) when the location has one, so busy marks stay right
   * for clients that only send text.
   */
  private async resolveTablePick(
    locationId: string | null | undefined,
    tableId: string | null,
    label: string | null
  ): Promise<OrderTablePick> {
    if (tableId) {
      const res = await this.hasuraSystemService.executeQuery<{
        business_location_tables_by_pk: LocationTableRef | null;
      }>(
        `query OrderPickTable($id: uuid!) {
          business_location_tables_by_pk(id: $id) {
            id business_location_id name archived_at
          }
        }`,
        { id: tableId }
      );
      const table = assertTableAtOrderLocation(
        res?.business_location_tables_by_pk,
        locationId
      );
      return { label: table.name, tableId: table.id };
    }
    if (!label || !locationId) return { label, tableId: null };
    const res = await this.hasuraSystemService.executeQuery<{
      business_location_tables: Array<{ id: string; name: string }>;
    }>(
      `query OrderTableByName($locationId: uuid!, $name: String!) {
        business_location_tables(
          where: {
            business_location_id: { _eq: $locationId }
            archived_at: { _is_null: true }
            name: { _ilike: $name }
          }
          limit: 1
        ) { id name }
      }`,
      { locationId, name: escapeLike(label) }
    );
    return { label, tableId: res?.business_location_tables?.[0]?.id ?? null };
  }

  private async writeOrderTable(
    orderId: string,
    table: string | null,
    tableId: string | null = null
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation SetOrderTable($id: uuid!, $table: String, $tableId: uuid) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: { table_label: $table, table_id: $tableId }
        ) { id }
      }`,
      { id: orderId, table, tableId: table ? tableId : null }
    );
  }

  /**
   * Business assigns, changes or clears the table on an eat-in cooked-food
   * order (confirmed, preparing or ready). The client gets a push when a table
   * is set or changed; clearing or re-sending the same value is silent.
   */
  async assignOrderTable(
    orderId: string,
    rawTable: unknown,
    actor?: AuthorizedBusinessActor,
    rawTableId?: unknown
  ): Promise<{
    success: true;
    order: any;
    table_label: string | null;
    table_id: string | null;
    changed: boolean;
  }> {
    await this.requireBusinessOrderAccess(
      orderId,
      'Only business users can assign a table',
      'Unauthorized to assign a table for this order',
      actor
    );
    const order = (await this.getOrderDetails(orderId)) as any;
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    const pickedId = normalizeTableId(rawTableId);
    const typed = pickedId ? null : normalizeTableLabel(rawTable);
    assertTableEditable(order);
    const pick = await this.resolveTablePick(
      order.business_location_id,
      pickedId,
      typed
    );
    const table = pick.label;
    const previous: string | null = order.table_label ?? null;
    const previousId: string | null = order.table_id ?? null;
    if (previous === table && previousId === pick.tableId) {
      return {
        success: true,
        order,
        table_label: table,
        table_id: pick.tableId,
        changed: false,
      };
    }
    await this.writeOrderTable(orderId, table, pick.tableId);
    if (tableChangeNeedsNotify(previous, table)) {
      void this.notificationsService.sendOrderTablePush({
        clientUserId: order.client?.user_id,
        orderId: order.id,
        orderNumber: order.order_number,
        table: table as string,
        changed: previous !== null,
        previousTable: previous,
        businessName: order.business?.name ?? null,
        preferredLanguage: order.client?.user?.preferred_language,
      });
    }
    return {
      success: true,
      order: { ...order, table_label: table, table_id: pick.tableId },
      table_label: table,
      table_id: pick.tableId,
      changed: previous !== table,
    };
  }

  /** Slim read for "I'm here": primary key only, just what the guards and the notice need. */
  private async loadOrderForArrival(orderId: string): Promise<{
    id: string;
    order_number: string;
    current_status: string;
    eat_in: boolean | null;
    eat_in_unavailable: boolean | null;
    table_label: string | null;
    client_arrived_at: string | null;
    business_location_id: string | null;
    client_id: string | null;
    client?: {
      user_id?: string | null;
      user?: { first_name?: string | null; last_name?: string | null } | null;
    } | null;
    business?: {
      user_id?: string | null;
      user?: { preferred_language?: string | null } | null;
    } | null;
  }> {
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: any;
    }>(
      `query OrderForArrival($id: uuid!) {
        orders_by_pk(id: $id) {
          id
          order_number
          current_status
          eat_in
          eat_in_unavailable
          table_label
          client_arrived_at
          business_location_id
          client_id
          client { user_id user { first_name last_name } }
          business { user_id user { preferred_language } }
        }
      }`,
      { id: orderId }
    );
    if (!res.orders_by_pk) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    return res.orders_by_pk;
  }

  /** The signed-in client, who must own the order (403 for anyone else). */
  private async requireArrivalOwner(order: {
    client_id?: string | null;
    client?: { user_id?: string | null } | null;
  }): Promise<void> {
    const user = await this.hasuraUserService.getUser();
    const owns =
      this.idsMatch(order.client?.user_id, user?.id) ||
      this.idsMatch(order.client_id, user?.client?.id);
    if (!owns) {
      throw new HttpException(
        'Unauthorized to update this order',
        HttpStatus.FORBIDDEN
      );
    }
  }

  /**
   * Client taps "I'm here" on their own eat-in order (confirmed, preparing or
   * ready). A signal only: no location check, payment unchanged. Idempotent:
   * the conditional update only matches while client_arrived_at is null, so a
   * repeat or a double tap changes nothing and sends no second notice.
   */
  async markClientArrived(orderId: string): Promise<{
    success: true;
    order_id: string;
    client_arrived_at: string;
    changed: boolean;
  }> {
    const order = await this.loadOrderForArrival(orderId);
    await this.requireArrivalOwner(order);
    assertCanSignalArrival(order);
    if (order.client_arrived_at) {
      return {
        success: true,
        order_id: order.id,
        client_arrived_at: order.client_arrived_at,
        changed: false,
      };
    }
    const arrivedAt = new Date().toISOString();
    const res = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number };
    }>(
      `mutation MarkClientArrived($id: uuid!, $at: timestamptz!, $statuses: [order_status!]!) {
        update_orders(
          where: {
            id: { _eq: $id }
            client_arrived_at: { _is_null: true }
            current_status: { _in: $statuses }
          }
          _set: { client_arrived_at: $at }
        ) { affected_rows }
      }`,
      {
        id: order.id,
        at: arrivedAt,
        statuses: [...ORDER_ARRIVED_ACTIVE_STATUSES],
      }
    );
    if ((res?.update_orders?.affected_rows ?? 0) === 0) {
      // Lost a race: another tap won, or the order just left the active states.
      const fresh = await this.loadOrderForArrival(orderId);
      assertCanSignalArrival(fresh);
      return {
        success: true,
        order_id: fresh.id,
        client_arrived_at: fresh.client_arrived_at ?? arrivedAt,
        changed: false,
      };
    }
    void this.notificationsService.sendClientArrivedNotices({
      orderId: order.id,
      orderNumber: order.order_number,
      arrivedAt,
      table: order.table_label,
      clientFirstName: order.client?.user?.first_name,
      clientLastName: order.client?.user?.last_name,
      businessUserId: order.business?.user_id,
      businessLocationId: order.business_location_id,
      businessPreferredLanguage: order.business?.user?.preferred_language,
    });
    return {
      success: true,
      order_id: order.id,
      client_arrived_at: arrivedAt,
      changed: true,
    };
  }

  /** Client takes "I'm here" back. Idempotent, silent (no push), same guards. */
  async undoClientArrived(orderId: string): Promise<{
    success: true;
    order_id: string;
    client_arrived_at: null;
    changed: boolean;
  }> {
    const order = await this.loadOrderForArrival(orderId);
    await this.requireArrivalOwner(order);
    assertCanSignalArrival(order);
    if (!order.client_arrived_at) {
      return {
        success: true,
        order_id: order.id,
        client_arrived_at: null,
        changed: false,
      };
    }
    const res = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number };
    }>(
      `mutation UndoClientArrived($id: uuid!, $statuses: [order_status!]!) {
        update_orders(
          where: {
            id: { _eq: $id }
            client_arrived_at: { _is_null: false }
            current_status: { _in: $statuses }
          }
          _set: { client_arrived_at: null }
        ) { affected_rows }
      }`,
      { id: order.id, statuses: [...ORDER_ARRIVED_ACTIVE_STATUSES] }
    );
    return {
      success: true,
      order_id: order.id,
      client_arrived_at: null,
      changed: (res?.update_orders?.affected_rows ?? 0) > 0,
    };
  }

  private notifyEatInUnavailable(order: any): void {
    const awaitingPayment =
      order.pay_after_merchant_confirm === true &&
      order.payment_status !== 'paid' &&
      order.payment_status !== 'authorized';
    void this.notificationsService.sendEatInUnavailablePush({
      clientUserId: order.client?.user_id,
      orderId: order.id,
      orderNumber: order.order_number,
      preferredLanguage: order.client?.user?.preferred_language,
      awaitingPayment,
    });
  }


  async confirmOrder(
    request: ConfirmOrderRequest,
    actor?: AuthorizedBusinessActor
  ) {
    const userId = await this.requireBusinessOrderAccess(
      request.orderId,
      'Only business users can confirm orders',
      'Unauthorized to confirm this order',
      actor
    );
    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    this.orderAcceptanceService.assertConfirmableAcceptance(order as any);
    await this.applyEatInUnavailable(request, order as any);
    const confirmTable = await this.resolveConfirmTable(request, order as any);

    const isAsapConfirm =
      (order as any).fulfillment_timing === 'asap' ||
      (!(order as any).delivery_time_windows?.length &&
        (order as any).fulfillment_method !== 'shipping' &&
        !request.delivery_time_window_id &&
        !request.delivery_window_details);

    if (
      !isAsapConfirm &&
      !request.delivery_time_window_id &&
      !request.delivery_window_details
    ) {
      const isPickup = (order as any).fulfillment_method === 'pickup';
      throw new HttpException(
        isPickup
          ? 'Pickup time slot must be provided to confirm a store pickup order'
          : 'Delivery time window must be provided to confirm order',
        HttpStatus.BAD_REQUEST
      );
    }

    // Validate that only one option is provided
    if (request.delivery_time_window_id && request.delivery_window_details) {
      throw new HttpException(
        'Cannot provide both delivery_time_window_id and delivery_window_details',
        HttpStatus.BAD_REQUEST
      );
    }

    let confirmedWindowId: string | undefined;

    const isPickupOrder = (order as any).fulfillment_method === 'pickup';
    const countryCode =
      (isPickupOrder
        ? order.business_location?.address?.country
        : order.delivery_address?.country) ||
      order.delivery_address?.country ||
      order.business_location?.address?.country ||
      'GA';
    const deliveryTimezone = await this.resolveOrderDeliveryTimezone(
      order,
      countryCode
    );

    if (request.delivery_time_window_id) {
      confirmedWindowId = await this.confirmExistingDeliveryWindow(
        request.delivery_time_window_id,
        request.orderId,
        userId,
        deliveryTimezone
      );
    } else if (request.delivery_window_details) {
      confirmedWindowId = await this.createConfirmedDeliveryWindow(
        request.delivery_window_details,
        request.orderId,
        userId,
        deliveryTimezone
      );
    } else if (!isAsapConfirm) {
      throw new HttpException(
        'No delivery window provided',
        HttpStatus.BAD_REQUEST
      );
    }

    if (confirmedWindowId) {
      await this.updateOrderDeliveryWindow(request.orderId, confirmedWindowId);
    }

    // Apply kitchen stock corrections before marking confirmed so a Hasura
    // failure does not leave a confirmed order with unchanged inventory.
    if (request.food_stock_updates?.length) {
      try {
        await this.foodOrdersService.applyConfirmationUpdates(
          request.orderId,
          request.food_stock_updates
        );
      } catch (error: any) {
        this.logger.error(
          `Food stock update failed for order ${request.orderId}: ${error?.message}`
        );
        throw new HttpException(
          {
            success: false,
            error:
              'Could not update remaining portions. The order was not confirmed — try again.',
          },
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
    }

    // Ready-in / prep minutes are cooked-food-only (line snapshots).
    const isCookedFoodAsapReadyIn =
      this.cookedFoodPickupFlow.isCookedFoodAsapReadyInCohort(order as any) &&
      isCookedFoodOrderSnapshot(order as any) &&
      isAsapConfirm;
    // Payment initiation depends ONLY on the order snapshot, never on the cooked
    // ready-in cohort or on what the confirming UI sent (old apps, WhatsApp, batch).
    const payAfterConfirm =
      this.cookedFoodPickupFlow.isPayAfterMerchantConfirm(order as any);
    // Non-food ASAP pickup/delivery: same ready-in, optional on the API so old
    // apps, WhatsApp and batch confirm keep the manual mark-ready flow.
    const isNonFoodAsapReadyIn =
      !isCookedFoodAsapReadyIn &&
      isAsapConfirm &&
      request.ready_in_minutes != null &&
      this.cookedFoodPickupFlow.canTakeNonFoodReadyIn(order as any) &&
      !isCookedFoodOrderSnapshot(order as any);
    let nonFoodReadyInMinutes: number | undefined;
    if (isNonFoodAsapReadyIn) {
      nonFoodReadyInMinutes = this.cookedFoodPickupFlow.normalizeReadyInMinutes(
        request.ready_in_minutes
      );
      await this.cookedFoodPickupFlow.writeEstimatedPrepMinutes(
        request.orderId,
        nonFoodReadyInMinutes
      );
    }
    let cookedReadyInMinutes: number | undefined;
    if (isCookedFoodAsapReadyIn) {
      cookedReadyInMinutes = this.cookedFoodPickupFlow.normalizeReadyInMinutes(
        request.ready_in_minutes
      );
      await this.cookedFoodPickupFlow.writeEstimatedPrepMinutes(
        request.orderId,
        cookedReadyInMinutes
      );
    }

    // MoMo pay-after: request payment while still pending so a provider failure
    // never leaves the order confirmed without a payment request or cancel timer.
    if (payAfterConfirm) {
      try {
        await this.initiateCookedFoodFullPaymentAfterConfirm(request.orderId, {
          allowPending: true,
        });
      } catch (error: any) {
        await this.cookedFoodPickupFlow.clearEstimatedPrepMinutes(
          request.orderId
        );
        throw error;
      }
    }

    // Written before the status flip so the confirm notification (loaded
    // async from the status queue) carries the table in the same push.
    if (confirmTable) {
      await this.writeOrderTable(
        request.orderId,
        confirmTable.label,
        confirmTable.tableId
      );
    }
    let confirmed: { order: any; alreadyConfirmed: boolean };
    try {
      confirmed = await this.confirmPendingOrderStatus(request.orderId, actor);
    } catch (error) {
      if (confirmTable) {
        await this.writeOrderTable(
          request.orderId,
          (order as any).table_label ?? null,
          (order as any).table_id ?? null
        ).catch(() => undefined);
      }
      throw error;
    }
    const { order: updatedOrder, alreadyConfirmed } = confirmed;
    if (alreadyConfirmed) {
      return this.alreadyConfirmedResult(updatedOrder);
    }

    try {
      await this.orderAcceptanceService.markAccepted(
        request.orderId,
        order.business_id,
        (order as any).created_at || new Date().toISOString()
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to mark acceptance for ${request.orderId}: ${error?.message}`
      );
    }

    // Prep clock for pay-after-confirm starts when the client pays, not at confirm.
    if (!(payAfterConfirm && isCookedFoodAsapReadyIn)) {
      await this.fulfillmentPromiseService.persistForOrder(request.orderId);
    }

    await this.createStatusHistoryEntry(
      request.orderId,
      'confirmed',
      isPickupOrder
        ? isAsapConfirm
          ? 'Order confirmed by business for ASAP pickup'
          : 'Order confirmed by business with pickup slot'
        : isAsapConfirm
          ? 'Order confirmed by business for ASAP delivery'
          : 'Order confirmed by business',
      'business',
      userId,
      request.notes
    );

    if ((order as any).eat_in_unavailable === true) {
      this.notifyEatInUnavailable(order);
    }

    if (isCookedFoodAsapReadyIn && cookedReadyInMinutes != null) {
      const cookedFoodResult = await this.afterCookedFoodConfirm(
        request.orderId,
        order as any,
        cookedReadyInMinutes
      );
      return {
        success: true,
        order: cookedFoodResult.order ?? updatedOrder,
        message: cookedFoodResult.message,
        pay_after_merchant_confirm: cookedFoodResult.payAfterConfirm,
        ready_in_minutes: cookedReadyInMinutes,
      };
    }

    if (payAfterConfirm) {
      // Pay-after order outside the cooked ready-in cohort (e.g. flagged non-cooked
      // goods): payment was requested above; schedule the unpaid-cancel timer (45 min
      // for stock-tracked goods) or finalize if already paid. No prep minutes, no
      // auto-prepare: the merchant marks the order ready once it is paid.
      const payAfterResult = await this.afterCookedFoodPayAfterConfirm(
        request.orderId
      );
      return {
        success: true,
        order: payAfterResult.order ?? updatedOrder,
        message: payAfterResult.message,
        pay_after_merchant_confirm: payAfterResult.payAfterConfirm,
      };
    }

    if (nonFoodReadyInMinutes != null) {
      const armed = await this.cookedFoodPickupFlow.scheduleAutoMarkReady(
        request.orderId,
        nonFoodReadyInMinutes * 60
      );
      if (armed) {
        return {
          success: true,
          order: updatedOrder,
          message: `Order confirmed. Ready in ${nonFoodReadyInMinutes} minutes.`,
          ready_in_minutes: nonFoodReadyInMinutes,
        };
      }
      // Timer could not be armed: fall back to the manual mark-ready reminder.
    }

    void this.orderMarkReadyService.scheduleAfterConfirm({
      id: request.orderId,
      business_id: order.business_id,
      fulfillment_method: (order as any).fulfillment_method,
      fulfillment_timing: (order as any).fulfillment_timing,
      delivery_time_windows: (order as any).delivery_time_windows,
    });
    return {
      success: true,
      order: updatedOrder,
      message: 'Order confirmed successfully',
    };
  }

  /**
   * Cooked-food ASAP after status confirmed: MoMo unpaid-cancel / zero-amount
   * finalize, or prepare + auto-ready for Stripe/wallet pickup.
   */
  private async afterCookedFoodConfirm(
    orderId: string,
    order: {
      business_id: string;
      fulfillment_method?: string | null;
      fulfillment_timing?: string | null;
      pay_after_merchant_confirm?: boolean | null;
      payment_status?: string | null;
      total_amount?: number | null;
      eat_in?: boolean | null;
      eat_in_unavailable?: boolean | null;
      delivery_time_windows?: Array<{ id: string }>;
    },
    readyInMinutes: number
  ): Promise<{
    order?: any;
    message: string;
    payAfterConfirm: boolean;
  }> {
    if (this.cookedFoodPickupFlow.isPayAfterMerchantConfirm(order)) {
      return this.afterCookedFoodPayAfterConfirm(orderId);
    }

    // Stripe/wallet are already paid/authorized; unpaid is rare. Auto-ready
    // still waits for paid/authorized before marking ready.
    if (shouldClearEatInForTakeOut(order)) {
      await this.cookedFoodPickupFlow.clearEatIn(orderId);
    }
    await this.cookedFoodPickupFlow.enterPreparingAndScheduleReady(
      orderId,
      readyInMinutes
    );
    return {
      order: await this.getActionOrderWithoutAgentDetails(orderId),
      message: `Order confirmed. Ready in ${readyInMinutes} minutes.`,
      payAfterConfirm: false,
    };
  }

  private async afterCookedFoodPayAfterConfirm(orderId: string): Promise<{
    order?: any;
    message: string;
    payAfterConfirm: boolean;
  }> {
    const fresh = await this.getOrderDetails(orderId);
    const paidOrZero =
      fresh &&
      ((fresh as any).payment_status === 'paid' ||
        !(Number(fresh.total_amount) > 0));
    if (paidOrZero && fresh) {
      await this.finalizeCookedFoodPayAfterConfirm(fresh);
      // Already collected (wallet or zero). Do not show the phone-request step.
      return {
        order: await this.getActionOrderWithoutAgentDetails(orderId),
        message: 'Order confirmed. Payment received. Start preparing now.',
        payAfterConfirm: false,
      };
    }
    await this.cookedFoodPickupFlow.scheduleUnpaidCancelAfterConfirm(
      orderId,
      { stockTrackedGoods: !isCookedFoodOrderSnapshot((fresh ?? {}) as any) }
    );
    return {
      message:
        'Order confirmed. Payment request sent to the client. Start preparing after they pay.',
      payAfterConfirm: true,
    };
  }

  private async confirmPendingOrderStatus(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ): Promise<{ order: any; alreadyConfirmed: boolean }> {
    let alreadyConfirmed = false;
    const order = await this.orderStatusService.updateOrderStatus(
      orderId,
      'confirmed',
      actor,
      {
        viaConfirmEndpoint: true,
        onSameStatusReplay: () => { alreadyConfirmed = true; },
      },
    );
    return { order, alreadyConfirmed };
  }

  private alreadyConfirmedResult(order: any) {
    return {
      success: true,
      order,
      message: 'Order already confirmed',
    };
  }

  async completePreparation(
    request: OrderStatusChangeRequest,
    actor?: AuthorizedBusinessActor
  ) {
    const viaSystem = actor === undefined && request.viaSystem === true;
    const userId = await this.resolvePreparationActorUserId(
      request.orderId,
      actor,
      viaSystem
    );
    const order = await this.requirePreparableOrder(request.orderId);
    await this.ensurePickupPinIfNeeded(order);
    await this.fulfillmentPromiseService.reanchorAsapAtReady(request.orderId);
    const dispatchSchedule = await this.scheduleAgentDispatchGate(order);
    const updatedOrder = await this.markReadyForPickup(
      request.orderId,
      viaSystem,
      actor
    );
    await this.recordPreparationReadyHistory(request, viaSystem, userId);
    await this.scheduleDispatchRelease(order.id, dispatchSchedule);
    void this.offerDesignatedOrHeadsUp(order.id);
    return {
      success: true,
      order: updatedOrder,
      message: 'Order preparation completed successfully',
    };
  }

  /**
   * Designated agent first: offer the order to its designated agent(s) now, valid
   * until the gate. Out of scope (dedicated agents off, unconfirmed window, gate open)
   * -> the legacy soft heads-up, which designated-first retires when it applies. Never throws.
   */
  private async offerDesignatedOrHeadsUp(orderId: string): Promise<void> {
    try {
      const outcome = await this.designatedFirst?.offerAtReady(orderId);
      if (outcome && outcome.kind !== 'skipped') return;
    } catch (error: any) {
      this.logger.warn(`Designated early offer failed for ${orderId}: ${error?.message}`);
    }
    // Early soft heads-up to the slot's dedicated agents (no-op unless covered, confirmed and gated).
    await this.dedicatedHeadsUp?.sendForOrder(orderId);
  }

  private async resolvePreparationActorUserId(
    orderId: string,
    actor: AuthorizedBusinessActor | undefined,
    viaSystem: boolean
  ): Promise<string | null> {
    if (viaSystem) return null;
    return this.requireBusinessOrderAccess(
      orderId,
      'Only business users can complete order preparation',
      'Unauthorized to complete preparation for this order',
      actor
    );
  }

  private async requirePreparableOrder(orderId: string): Promise<Orders> {
    const order = await this.getOrderDetails(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (!['confirmed', 'preparing'].includes(order.current_status)) {
      throw new HttpException(
        `Cannot complete preparation for order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    this.assertNotCarrierShipping(
      order,
      'Carrier shipping orders must be marked as shipped, not set ready for pickup'
    );
    this.assertPayAfterPaidBeforeReady(order);
    return order;
  }

  private async markReadyForPickup(
    orderId: string,
    viaSystem: boolean,
    actor?: AuthorizedBusinessActor
  ) {
    return this.orderStatusService.updateOrderStatus(
      orderId,
      'ready_for_pickup',
      viaSystem ? { viaSystem: true } : actor
    );
  }

  private async recordPreparationReadyHistory(
    request: OrderStatusChangeRequest,
    viaSystem: boolean,
    userId: string | null
  ): Promise<void> {
    await this.createStatusHistoryEntry(
      request.orderId,
      'ready_for_pickup',
      request.notes || 'Order preparation completed, ready for pickup',
      viaSystem ? 'system' : 'business',
      userId,
      request.notes
    );
  }

  /**
   * Compute when agent dispatch/open-order visibility should open for a newly
   * ready_for_pickup order (dispatch lead time before the scheduled delivery/
   * pickup window) and persist it. Delivery orders only; pickup orders are
   * never dispatched. Returns null for pickup/shipping orders or on failure.
   */
  private async scheduleAgentDispatchGate(
    order: Orders
  ): Promise<{ dispatchReadyAt: Date; pickupBy: Date | null } | null> {
    if (this.isStorePickup(order) || this.isCarrierShipping(order)) return null;
    try {
      const schedule = await this.computeDispatchSchedule(order);
      await this.persistDispatchSchedule(
        order.id,
        schedule.dispatchReadyAt,
        schedule.pickupBy
      );
      return schedule;
    } catch (error: any) {
      this.logger.error(
        `Failed to schedule agent dispatch gate for order ${order.id}: ${error?.message}`
      );
      return null;
    }
  }

  /** Schedules the round-1 Step Functions release when the dispatch gate is in the future. */
  private async scheduleDispatchRelease(
    orderId: string,
    schedule: { dispatchReadyAt: Date; pickupBy: Date | null } | null
  ): Promise<void> {
    if (!schedule) return;
    const waitSeconds = Math.round(
      (schedule.dispatchReadyAt.getTime() - Date.now()) / 1000
    );
    if (waitSeconds <= 0) return;
    try {
      await this.waitAndExecuteScheduleService.scheduleDispatchRound(
        orderId,
        1,
        waitSeconds
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to schedule dispatch release for order ${orderId}: ${error?.message}`
      );
    }
  }

  /**
   * #594 PR 5 (PE): an order placed on dedicated coverage (`coverage_slot_key`)
   * gets the dedicated fallback only once the business confirms its window, so
   * remind the business when the order reaches it. No-op for every other order,
   * when the flag is off, or once the window is confirmed. Never throws.
   */
  async remindBusinessToConfirmCoveredOrder(orderId: string): Promise<void> {
    if (!this.dedicatedAgentsConfig) return;
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        orders_by_pk: {
          id: string;
          order_number: string;
          coverage_slot_key: string | null;
          business?: { user_id?: string | null; user?: { preferred_language?: string | null } | null } | null;
          business_location?: { address?: { country?: string | null } | null } | null;
          delivery_time_windows?: Array<{ preferred_date: string | null; is_confirmed: boolean | null }>;
        } | null;
      }>(
        `query DedicatedConfirmReminder($id: uuid!) {
          orders_by_pk(id: $id) {
            id
            order_number
            coverage_slot_key
            business { user_id user { preferred_language } }
            business_location { address { country } }
            delivery_time_windows(order_by: { created_at: desc }, limit: 1) {
              preferred_date
              is_confirmed
            }
          }
        }`,
        { id: orderId }
      );
      const order = res?.orders_by_pk;
      const window = order?.delivery_time_windows?.[0];
      const businessUserId = order?.business?.user_id;
      if (!order?.coverage_slot_key || !window || window.is_confirmed === true || !businessUserId) {
        return;
      }
      const country = isoCountryCode(order.business_location?.address?.country);
      if (!(await this.dedicatedAgentsConfig.isEnabled(country))) return;
      const msg = buildDedicatedConfirmReminderMessage({
        orderNumber: order.order_number,
        slotKey: order.coverage_slot_key,
        date: window.preferred_date ?? '',
        preferredLanguage: order.business?.user?.preferred_language,
      });
      await this.notificationsService.sendDedicatedOrderNotice({
        userId: businessUserId,
        title: msg.title,
        body: msg.body,
        messageType: DEDICATED_ORDER_MESSAGE_TYPES.confirmReminder,
        orderId: order.id,
        event: 'dedicated.confirm_window_reminder',
        persona: 'business',
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Dedicated confirm-window reminder failed for ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /**
   * Resolve the confirmed delivery window (if any) into UTC dispatch/pickup
   * timestamps. Falls back to "dispatch now" when there is no future window.
   */
  private async computeDispatchSchedule(
    order: Orders
  ): Promise<{ dispatchReadyAt: Date; pickupBy: Date | null }> {
    const now = new Date();
    const window = (order as any).delivery_time_windows?.[0];
    if (!window?.is_confirmed || !window.preferred_date || !window.time_slot_start) {
      return {
        dispatchReadyAt: now,
        pickupBy: now,
      };
    }
    const countryCode =
      order.business_location?.address?.country ||
      order.delivery_address?.country ||
      'GA';
    const timezone = await this.resolveOrderDeliveryTimezone(
      order,
      countryCode
    );
    const [startHours, startMinutes] = window.time_slot_start
      .split(':')
      .map(Number);
    const windowStart = this.createDateTimeInTimezone(
      window.preferred_date,
      startHours,
      startMinutes,
      timezone
    );
    const leadMinutes =
      this.configService.get<Configuration['orderOffers']>('orderOffers')
        ?.dispatchLeadMinutes ?? 30;
    const dispatchReadyAt = new Date(
      windowStart.getTime() - leadMinutes * 60 * 1000
    );
    return {
      dispatchReadyAt: dispatchReadyAt < now ? now : dispatchReadyAt,
      pickupBy: windowStart,
    };
  }

  private async markOrderTimingScheduled(orderId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation MarkOrderTimingScheduled($id: uuid!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: { fulfillment_timing: "scheduled" }
        ) { id }
      }`,
      { id: orderId }
    );
  }

  private async persistDispatchSchedule(
    orderId: string,
    dispatchReadyAt: Date,
    pickupBy: Date | null
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation SetDispatchSchedule(
        $id: uuid!, $dispatchReadyAt: timestamptz!, $pickupBy: timestamptz
      ) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            dispatch_ready_at: $dispatchReadyAt
            pickup_by: $pickupBy
            dispatch_round: 0
            dispatch_exhausted_at: null
            updated_at: "now()"
          }
        ) { id }
      }`,
      {
        id: orderId,
        dispatchReadyAt: dispatchReadyAt.toISOString(),
        pickupBy: pickupBy ? pickupBy.toISOString() : null,
      }
    );
  }

  async completePreparationBatch(
    request: BatchOrderStatusChangeRequest,
    actor?: AuthorizedBusinessActor
  ): Promise<BatchOrderStatusChangeResult> {
    return this.processBatch(request, (orderId) =>
      this.completePreparation({ orderId, notes: request.notes }, actor)
    );
  }

  /**
   * Client fallback after dispatch escalation is exhausted (no agent found
   * in either radius round): switch the order to store pickup and waive the
   * delivery fee. Any outstanding agent offers are cancelled.
   */
  async switchToPickup(
    orderId: string
  ): Promise<{
    success: boolean;
    order: Orders | null;
    message: string;
    commission_refund?: { amount: number; currency: string; commission_rate_bps: number };
  }> {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'client',
      'Only clients can switch an order to store pickup'
    );
    const order = await this.getOrderDetails(orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    this.assertSwitchToPickupAllowed(order, user.id);
    if (!(await this.businessSupportsPickupForOrder(order))) {
      throw new HttpException(
        'Store pickup is not available for this order',
        HttpStatus.BAD_REQUEST
      );
    }
    const repricing = await this.applySwitchToPickup(order);
    if (isPayAfterAgentAssignedUnpaid(order as any)) {
      await this.applyUnpaidPickupPaymentRulesAfterSwitch(orderId);
    }
    await this.orderOffersService.cancelAllOffers(orderId);
    const updatedOrder = await this.getOrderDetails(orderId);
    if (updatedOrder) {
      await this.ensurePickupPinIfNeeded(updatedOrder);
      await this.notificationsService
        ?.sendMerchantOrderSwitchedToPickupNotification?.({
          businessUserId:
            updatedOrder.business_location?.business?.user?.id ??
            updatedOrder.business?.user_id,
          orderId: updatedOrder.id,
          orderNumber: updatedOrder.order_number,
          preferredLanguage: (
            updatedOrder.business_location?.business?.user as {
              preferred_language?: string;
            }
          )?.preferred_language,
        })
        .catch((err: any) =>
          this.logger.warn(
            `Failed to notify merchant of switch-to-pickup for ${orderId}: ${err?.message}`
          )
        );
    }
    return {
      success: true,
      order: await this.getActionOrderWithoutAgentDetails(orderId),
      message: repricing
        ? 'Order switched to store pickup; delivery fee waived and the lower pickup commission refunded'
        : 'Order switched to store pickup; delivery fee waived',
      ...(repricing && {
        commission_refund: {
          amount: this.roundCurrency(repricing.commissionRefund + repricing.taxRefund),
          currency: order.currency,
          commission_rate_bps: repricing.newRateBps,
        },
      }),
    };
  }

  private assertSwitchToPickupAllowed(order: Orders, userId: string): void {
    if (order.client?.user_id !== userId) {
      throw new HttpException(
        'Unauthorized to modify this order',
        HttpStatus.FORBIDDEN
      );
    }
    if ((order as any).fulfillment_method === 'pickup') {
      throw new HttpException(
        'Order is already a store pickup order',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.current_status !== 'ready_for_pickup' || order.assigned_agent_id) {
      throw new HttpException(
        'Switching to pickup is only available while no agent is assigned',
        HttpStatus.BAD_REQUEST
      );
    }
    if (!(order as any).dispatch_exhausted_at) {
      throw new HttpException(
        'Switching to pickup is only available after we could not find a delivery agent',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async applyUnpaidPickupPaymentRulesAfterSwitch(
    orderId: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation SwitchUnpaidToPickupPaymentRules($id: uuid!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            pay_after_agent_assigned: false
            payment_timing: pay_at_pickup
            payment_method: "pay_at_pickup"
            updated_at: "now()"
          }
        ) { id }
      }`,
      { id: orderId }
    );
  }

  private async businessSupportsPickupForOrder(order: Orders): Promise<boolean> {
    const query = `
      query OrderItemsPickupEligibility($orderId: uuid!) {
        order_items(where: { order_id: { _eq: $orderId } }) {
          business_inventory {
            item { pay_at_pickup_enabled }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      order_items: Array<{
        business_inventory?: {
          item?: { pay_at_pickup_enabled?: boolean | null } | null;
        } | null;
      }>;
    }>(query, { orderId: order.id });
    const items = result?.order_items ?? [];
    if (items.length === 0) return false;
    return items.every(
      (oi) => oi.business_inventory?.item?.pay_at_pickup_enabled === true
    );
  }

  private async applySwitchToPickup(order: Orders): Promise<PickupSwitchRepricing | null> {
    const collectedDelivery = this.orderDeliveryFeesTotal(order);
    // Order-type commissions: the order now pays the pickup rate, so the client gets the
    // commission difference (and its tax) back. Business net is unchanged.
    const pricing = await this.loadPickupSwitchPricing(order.id);
    const repricing = pricing ? computePickupSwitchRepricing(pricing) : null;
    const commissionRefund = repricing?.commissionRefund ?? 0;
    const newTotal = Math.max(
      0,
      this.roundCurrency(Number(order.total_amount) - collectedDelivery - commissionRefund)
    );
    const hold = await this.findOrderHold(order.id);
    const heldDelivery = Number(hold?.delivery_fees || 0);
    const heldItems = Number(hold?.client_hold_amount || 0);
    const paid = (order as any).payment_status === 'paid';
    const itemRelease = paid ? Math.min(commissionRefund, heldItems) : 0;
    await this.persistSwitchToPickupClaim(order.id, newTotal, repricing);
    try {
      if (repricing) await this.saveSwitchRepricedLines(order.id, repricing.lines);
      if (hold && (heldDelivery > 0 || itemRelease > 0)) {
        await this.updateOrderHold(hold.id, {
          delivery_fees: 0,
          ...(itemRelease > 0 && {
            client_hold_amount: this.roundCurrency(heldItems - itemRelease),
          }),
        });
      }
      if (heldDelivery > 0 && paid) {
        await this.releaseClientDeliveryHold(order, heldDelivery);
      }
      if (itemRelease > 0) {
        await this.releaseClientCommissionDifference(order, itemRelease);
      }
      if (repricing && repricing.taxRefund > 0 && paid) {
        await this.refundSwitchCommissionTax(order, repricing.taxRefund);
      }
    } catch (error) {
      await this.rollbackSwitchToPickup(order, hold?.id, heldDelivery, {
        pricing,
        heldItems: itemRelease > 0 ? heldItems : null,
      });
      throw error;
    }
    // After the client has their money back: a Stripe Tax problem must never undo it.
    if (repricing && paid) await this.reportSwitchTaxToStripe(order, repricing);
    return repricing;
  }

  /**
   * Stripe Tax orders (Canada): the lower commission and its tax were refunded to the client,
   * so reverse the same amount on the Stripe tax transaction (see
   * OrderTaxLifecycleService.recordPickupSwitchTaxAdjustment). No-op for orders without a
   * Stripe Tax snapshot (Mobile Money, wallet). Best-effort: it logs, raises a Sentry money
   * anomaly on failure, and is retried by the tax reconciler.
   */
  private async reportSwitchTaxToStripe(
    order: Orders,
    repricing: PickupSwitchRepricing
  ): Promise<void> {
    if (!this.orderTaxLifecycle || !order.order_number) return;
    try {
      await this.orderTaxLifecycle.recordPickupSwitchTaxAdjustment({
        orderNumber: order.order_number,
        commissionRefund: repricing.commissionRefund,
        taxRefund: repricing.taxRefund,
      });
    } catch (error: any) {
      this.logger.error(
        `pickup_switch_tax_report_failed order=${order.order_number}: ${error?.message}`
      );
    }
  }

  /** Net-pricing snapshot of an order and its lines, for the pickup switch repricing. */
  private async loadPickupSwitchPricing(orderId: string): Promise<PickupSwitchOrder | null> {
    const res = await this.hasuraSystemService.executeQuery(
      `query PickupSwitchPricing($id: uuid!) {
        orders_by_pk(id: $id) {
          currency
          pricing_version
          commission_pricing_mode
          commission_rate_bps
          commission_amount
          commission_promo_applied
          commission_tax_amount
          client_charged_total
          subtotal
          order_items {
            id
            quantity
            unit_price
            total_price
            merchant_unit_price
            commission_amount
            commission_tax_amount
          }
        }
      }`,
      { id: orderId }
    );
    return res?.orders_by_pk ?? null;
  }

  private async saveSwitchRepricedLines(
    orderId: string,
    lines: Array<{
      id: string;
      unitPrice: number;
      totalPrice: number;
      commissionAmount: number;
      commissionTaxAmount: number;
    }>
  ): Promise<void> {
    for (const line of lines) {
      await this.hasuraSystemService.executeMutation(
        `mutation SwitchRepriceLine($id: uuid!, $orderId: uuid!, $set: order_items_set_input!) {
          update_order_items(
            where: { id: { _eq: $id }, order_id: { _eq: $orderId } }
            _set: $set
          ) { affected_rows }
        }`,
        {
          id: line.id,
          orderId,
          set: {
            unit_price: line.unitPrice,
            total_price: line.totalPrice,
            commission_amount: line.commissionAmount,
            commission_tax_amount: line.commissionTaxAmount,
          },
        }
      );
    }
  }

  /** Gives the client back the commission difference from the item hold (once per order). */
  private async releaseClientCommissionDifference(order: Orders, amount: number): Promise<void> {
    const clientUserId = order.client?.user_id;
    if (!clientUserId || amount <= 0) return;
    const clientAccount = await this.hasuraSystemService.getAccount(clientUserId, order.currency);
    if (!clientAccount) {
      throw new HttpException(
        'Client account not found to refund the pickup commission difference',
        HttpStatus.NOT_FOUND
      );
    }
    const release = await this.accountsService.registerTransaction({
      accountId: clientAccount.id,
      amount,
      transactionType: 'release',
      memo: `Lower pickup commission refunded after switch to pickup for order ${order.order_number}`,
      referenceId: order.id,
      idempotencyKey: `pickup-switch:commission-release:${order.id}`,
    });
    if (!release?.success) {
      throw new HttpException(
        release?.error || 'Failed to refund the pickup commission difference',
        HttpStatus.CONFLICT
      );
    }
  }

  /**
   * Commission tax is Rendasua's liability and stays on the platform (never in the hold),
   * so the lower tax is refunded platform-funded: HQ debit first (allowNegative), then the
   * client credit. Both once per order.
   */
  private async refundSwitchCommissionTax(order: Orders, amount: number): Promise<void> {
    const clientUserId = order.client?.user_id;
    if (!clientUserId || amount <= 0) return;
    const hq = await this.hasuraSystemService.getRendasuaHQUser();
    const hqAccount = hq?.id
      ? await this.hasuraSystemService.getAccount(hq.id, order.currency)
      : null;
    const clientAccount = await this.hasuraSystemService.getAccount(clientUserId, order.currency);
    if (!hqAccount || !clientAccount) {
      throw new HttpException(
        'Account not found to refund the pickup commission tax',
        HttpStatus.NOT_FOUND
      );
    }
    const funded = await this.accountsService.registerTransaction({
      accountId: hqAccount.id,
      amount,
      transactionType: 'payment',
      memo: `Commission tax refunded after switch to pickup for order ${order.order_number}`,
      referenceId: order.id,
      allowNegative: true,
      idempotencyKey: `pickup-switch:commission-tax-funding:${order.id}`,
    });
    if (!funded?.success) {
      throw new HttpException(
        funded?.error || 'Failed to fund the pickup commission tax refund',
        HttpStatus.CONFLICT
      );
    }
    const refund = await this.accountsService.registerTransaction({
      accountId: clientAccount.id,
      amount,
      transactionType: 'refund',
      memo: `Commission tax refunded after switch to pickup for order ${order.order_number}`,
      referenceId: order.id,
      idempotencyKey: `pickup-switch:commission-tax-refund:${order.id}`,
    });
    if (!refund?.success) {
      throw new HttpException(
        refund?.error || 'Failed to refund the pickup commission tax',
        HttpStatus.CONFLICT
      );
    }
  }

  private async rollbackSwitchToPickup(
    order: Orders,
    holdId: string | undefined,
    heldDelivery: number,
    restore: { pricing: PickupSwitchOrder | null; heldItems: number | null } = {
      pricing: null,
      heldItems: null,
    }
  ): Promise<void> {
    try {
      await this.revertSwitchToPickupClaim(order, restore.pricing);
      if (restore.pricing) {
        await this.saveSwitchRepricedLines(
          order.id,
          restore.pricing.order_items.map((l) => ({
            id: l.id,
            unitPrice: Number(l.unit_price ?? 0),
            totalPrice: Number(l.total_price ?? 0),
            commissionAmount: Number(l.commission_amount ?? 0),
            commissionTaxAmount: Number(l.commission_tax_amount ?? 0),
          }))
        );
      }
      if (holdId && (heldDelivery > 0 || restore.heldItems != null)) {
        await this.updateOrderHold(holdId, {
          delivery_fees: heldDelivery,
          ...(restore.heldItems != null && { client_hold_amount: restore.heldItems }),
        });
      }
    } catch (rollbackError) {
      this.logger.error(
        `Failed to rollback switch-to-pickup for ${order.id}: ${
          rollbackError instanceof Error ? rollbackError.message : rollbackError
        }`
      );
    }
  }

  private async revertSwitchToPickupClaim(
    order: Orders,
    pricing: PickupSwitchOrder | null = null
  ): Promise<void> {
    if (pricing) {
      await this.hasuraSystemService.executeMutation(
        `mutation RevertSwitchPricing($id: uuid!, $set: orders_set_input!) {
          update_orders_by_pk(pk_columns: { id: $id }, _set: $set) { id }
        }`,
        {
          id: order.id,
          set: {
            commission_rate_bps: pricing.commission_rate_bps ?? null,
            commission_amount: pricing.commission_amount ?? null,
            commission_tax_amount: Number(pricing.commission_tax_amount ?? 0),
            client_charged_total: pricing.client_charged_total ?? null,
            subtotal: Number(pricing.subtotal ?? 0),
          },
        }
      );
    }
    await this.hasuraSystemService.executeMutation(
      `mutation RevertSwitchToPickup(
        $id: uuid!
        $fulfillmentMethod: order_fulfillment_method_enum!
        $baseFee: numeric!
        $perKmFee: numeric!
        $total: numeric!
        $dispatchReadyAt: timestamptz
        $dispatchRound: Int
        $dispatchExhaustedAt: timestamptz
      ) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            fulfillment_method: $fulfillmentMethod
            base_delivery_fee: $baseFee
            per_km_delivery_fee: $perKmFee
            total_amount: $total
            dispatch_ready_at: $dispatchReadyAt
            dispatch_round: $dispatchRound
            dispatch_exhausted_at: $dispatchExhaustedAt
            updated_at: "now()"
          }
        ) { id }
      }`,
      {
        id: order.id,
        fulfillmentMethod: (order as any).fulfillment_method ?? 'delivery',
        baseFee: Number((order as any).base_delivery_fee ?? 0),
        perKmFee: Number((order as any).per_km_delivery_fee ?? 0),
        total: Number(order.total_amount),
        dispatchReadyAt: (order as any).dispatch_ready_at ?? null,
        dispatchRound: (order as any).dispatch_round ?? null,
        dispatchExhaustedAt: (order as any).dispatch_exhausted_at ?? null,
      }
    );
  }

  /**
   * CAS: only switch while still unassigned delivery ready_for_pickup. The pickup
   * commission snapshot (rate, amount, commission tax, subtotal, charged total) is written in
   * the same statement, so the switch and the repricing land together or not at all.
   */
  private async persistSwitchToPickupClaim(
    orderId: string,
    total: number,
    repricing: PickupSwitchRepricing | null = null
  ): Promise<void> {
    const pricingSet = repricing
      ? {
          commission_rate_bps: repricing.newRateBps,
          commission_amount: repricing.newCommissionAmount,
          commission_tax_amount: repricing.newCommissionTaxAmount,
          subtotal: repricing.newSubtotal,
          ...(repricing.newClientChargedTotal != null && {
            client_charged_total: repricing.newClientChargedTotal,
          }),
        }
      : {};
    const result = await this.hasuraSystemService.executeMutation(
      `mutation SwitchToPickup($id: uuid!, $total: numeric!${repricing ? ', $pricing: orders_set_input!' : ''}) {
        update_orders(
          where: {
            id: { _eq: $id }
            current_status: { _eq: ready_for_pickup }
            assigned_agent_id: { _is_null: true }
            fulfillment_method: { _neq: pickup }
          }
          _set: {
            fulfillment_method: pickup
            base_delivery_fee: 0
            per_km_delivery_fee: 0
            total_amount: $total
            dispatch_ready_at: null
            dispatch_round: 0
            dispatch_exhausted_at: null
            updated_at: "now()"
          }
        ) { affected_rows }
        ${
          repricing
            ? `pricing: update_orders(
          where: {
            id: { _eq: $id }
            fulfillment_method: { _eq: pickup }
            current_status: { _eq: ready_for_pickup }
            assigned_agent_id: { _is_null: true }
          }
          _set: $pricing
        ) { affected_rows }`
            : ''
        }
      }`,
      repricing ? { id: orderId, total, pricing: pricingSet } : { id: orderId, total }
    );
    if ((result?.update_orders?.affected_rows ?? 0) < 1) {
      throw new HttpException(
        'Order can no longer be switched to pickup',
        HttpStatus.CONFLICT
      );
    }
  }

  private async findOrderHold(
    orderId: string
  ): Promise<{
    id: string;
    delivery_fees?: number | null;
    client_hold_amount?: number | null;
  } | null> {
    const result = await this.hasuraSystemService.executeQuery(
      `query FindOrderHold($orderId: uuid!) {
        order_holds(
          where: {
            order_id: { _eq: $orderId }
            status: { _eq: active }
          }
          limit: 1
        ) {
          id
          delivery_fees
          client_hold_amount
        }
      }`,
      { orderId }
    );
    return result?.order_holds?.[0] ?? null;
  }

  private async releaseClientDeliveryHold(
    order: Orders,
    amount: number
  ): Promise<void> {
    const clientUserId = order.client?.user_id;
    if (!clientUserId || amount <= 0) return;
    const clientAccount = await this.hasuraSystemService.getAccount(
      clientUserId,
      order.currency
    );
    if (!clientAccount) {
      throw new HttpException(
        'Client account not found to release waived delivery fee',
        HttpStatus.NOT_FOUND
      );
    }
    const release = await this.accountsService.registerTransaction({
      accountId: clientAccount.id,
      amount,
      transactionType: 'release',
      memo: `Delivery fee waived after switch to pickup for order ${order.order_number}`,
      referenceId: order.id,
      idempotencyKey: `pickup-switch:delivery-release:${order.id}`,
    });
    if (!release?.success) {
      throw new HttpException(
        release?.error || 'Failed to release waived delivery fee hold',
        HttpStatus.CONFLICT
      );
    }
  }

  /**
   * Pushes the PIN to a third-party recipient's phone. A recipient who never
   * logs in cannot open the in-app PIN screen, so the code has to reach them
   * over SMS/WhatsApp for the existing agent handover to work.
   */
  private async shareDeliveryPinWithRecipient(
    orderId: string,
    pin: string
  ): Promise<void> {
    try {
      await this.orderRecipientNotifications.notifyDeliveryPin(orderId, pin);
    } catch (error: any) {
      this.logger.warn(
        `Failed to send delivery PIN to recipient for order ${orderId}: ${error?.message ?? error}`
      );
    }
  }

  /** Pay-after cooked food cannot be marked ready until the client has paid. */
  private assertPayAfterPaidBeforeReady(order: Orders): void {
    if ((order as any).pay_after_merchant_confirm !== true) return;
    const paymentStatus = (order as any).payment_status;
    if (paymentStatus === 'paid' || paymentStatus === 'authorized') return;
    throw new HttpException(
      {
        success: false,
        error: 'PAYMENT_REQUIRED',
        message:
          'Wait for the client to complete payment before marking this order ready.',
      },
      HttpStatus.PAYMENT_REQUIRED
    );
  }

  /** Mid-flight PIN orders only: backfill plaintext if the hash already exists. */
  private async ensurePickupPinIfNeeded(order: Orders): Promise<void> {
    if ((order as any).fulfillment_method === 'pickup') return;
    if ((order as any).payment_timing === 'pay_at_pickup') return;
    if (!usesLegacyDeliveryPin(order as { delivery_pin_hash?: string })) return;
    const paymentStatus = (order as any).payment_status;
    if (paymentStatus !== 'authorized' && paymentStatus !== 'paid') return;

    const existingPin = await this.deliveryPinService.getPinForClient(order.id);
    if (existingPin) return;

    const deliveryPin = this.deliveryPinService.generatePin();
    const deliveryPinHash = this.deliveryPinService.hashPin(order.id, deliveryPin);
    await this.setOrderDeliveryPinHash(order.id, deliveryPinHash);
    await this.deliveryPinService.setPinForClient(order.id, deliveryPin);
    await this.shareDeliveryPinWithRecipient(order.id, deliveryPin);
  }

  async claimOrder(
    request: GetOrderRequest,
    platformHeader?: string,
    fundsCheckSource?: 'claim' | 'offer_accept',
    assignment?: ClaimAssignment
  ) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can get orders'
    );
    const agent = this.requireAgentRecord(user);
    return this.claimOrderForAgent({
      orderId: request.orderId,
      user,
      agent,
      fundsCheckSource: fundsCheckSource || 'claim',
      locationConsent: { platformHeader },
      assignment,
    });
  }

  /**
   * The claim core shared by the agent's own claim / offer accept and the
   * system (dedicated dispatch, #594 PR 5): verification, contract gate,
   * suspension, order checks, funds check, atomic assignment, hold (reverted
   * on failure), status history and the post-assignment hooks. The mobile
   * location-consent check runs only for a request the agent made
   * (`locationConsent` set), at the same point as before the split.
   */
  async claimOrderForAgent(params: {
    orderId: string;
    user: ClaimingAgentUser;
    agent: ClaimingAgent;
    fundsCheckSource: 'claim' | 'offer_accept';
    locationConsent?: { platformHeader?: string };
    assignment?: ClaimAssignment;
  }) {
    const { user, agent, fundsCheckSource } = params;
    const request = { orderId: params.orderId };
    this.assertAgentVerifiedForClaim(agent);
    await this.agentContractGate?.assertCanOperate(agent.id);
    if (params.locationConsent) {
      await assertMobileLocationConsentAccepted(
        this.hasuraSystemService,
        agent.id,
        params.locationConsent.platformHeader
      );
    }
    const agentStatus = await this.getAgentStatus(agent.id);
    if (agentStatus === 'suspended') {
      throw new HttpException(
        'Your account is suspended. You cannot claim orders. Contact support.',
        HttpStatus.FORBIDDEN
      );
    }
    const order = await this.getOrderWithItems(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.current_status !== 'ready_for_pickup')
      throw new HttpException(
        `Cannot get order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );

    this.assertClaimableFulfillment(order);

    // Check if order requires internal agent (high-value or Cash at Delivery orders)
    if ((order.verified_agent_delivery || isCashAtDeliveryOrder(order)) && !agent.is_internal) {
      throw new HttpException(
        'This order requires an internal agent. Contact support to become an internal agent.',
        HttpStatus.FORBIDDEN
      );
    }
    if (isCashAtDeliveryOrder(order) && this.agentCashLedgerService) {
      await this.agentCashLedgerService.assertAgentUnderOwedLimit(
        agent.id,
        order.currency || 'XAF'
      );
    }
    // #594 DEV QA N1: the agent's own open-pool claim while it holds a live dedicated
    // offer on this order goes through the dedicated re-check (AC-E2) and the cap, and
    // is stamped, like the offer accept. Only a refusal AT THE CAP blocks the claim
    // (QA #607 R1: no uncapped way around the cap). Any other refusal (off today,
    // assignment paused / removed, slot disabled, ...) falls back to a plain,
    // unstamped open-pool claim, as the top-up completion path does.
    const assignment =
      params.assignment ??
      (fundsCheckSource === 'claim'
        ? await this.ownClaimDedicatedAssignment(order.id, agent.id)
        : undefined);
    const { rail, holdPercentage, holdAmount } =
      await this.resolveOrderHoldAmount(order, agent.id);
    const agentAccount = await this.hasuraSystemService.getAccount(
      user.id,
      order.currency
    );
    if (!agentAccount)
      throw new HttpException(
        `No account found for currency ${order.currency}`,
        HttpStatus.BAD_REQUEST
      );

    // When hold is 0 (e.g. internal agent or Stripe-enabled order), skip
    // balance checks
    if (holdAmount > 0) {
      const availableBalance = Number(agentAccount.available_balance);
      // Emit funds check (Phase 0 #453)
      this.emitClaimFundsCheck({
        orderId: order.id,
        orderNumber: order.order_number,
        agentId: agent.id,
        city: (order as any).business_location?.address?.city ?? null,
        state: (order as any).business_location?.address?.state ?? null,
        subtotal: order.subtotal,
        currency: order.currency,
        holdPercentage,
        holdAmount,
        availableBalance,
        needsTopUp: availableBalance < holdAmount,
        hasEnoughFunds: availableBalance >= holdAmount,
        rail,
        source: fundsCheckSource,
      });

      if (availableBalance < 0) {
        throw new HttpException(
          `Account balance is negative. Please top up your account before claiming orders. Current balance: ${agentAccount.available_balance} ${order.currency}`,
          HttpStatus.FORBIDDEN
        );
      }
      if (availableBalance < holdAmount)
        throw new HttpException(
          `Insufficient balance. Required: ${holdAmount} ${order.currency}, Available: ${agentAccount.available_balance} ${order.currency}`,
          HttpStatus.FORBIDDEN
        );
    }

    // Block if another agent has a pending claim (claim-with-topup) on this order
    const hasPendingClaim =
      await this.mobilePaymentsDatabaseService.hasPendingClaimOrderForOrderNumber(
        order.order_number
      );
    if (hasPendingClaim) {
      throw new HttpException(
        {
          message:
            'This order has a pending claim. Another agent may be completing payment. Please choose another order.',
          error: 'PENDING_CLAIM',
        },
        HttpStatus.CONFLICT
      );
    }

    // Atomically claim the order first so only the first agent wins the race.
    // The hold is only registered after a successful assignment; if that fails
    // we revert the assignment so the order returns to the open pool.
    const updatedOrder = await this.assignOrderToAgent(
      request.orderId,
      agent.id,
      'assigned_to_agent',
      assignment
    );

    try {
      const orderHold = await this.getOrCreateOrderHold(order.id);

      await this.updateOrderHold(orderHold.id, {
        agent_hold_amount: holdAmount,
        agent_id: agent.id,
      });

      if (holdAmount > 0) {
        const cycle = await this.claimHoldCycle(agentAccount.id, order.id);
        await this.requireSuccessfulHold({
          accountId: agentAccount.id,
          amount: holdAmount,
          memo: `Hold for order ${order.order_number}`,
          referenceId: order.id,
          idempotencyKey: this.claimHoldKey(order.id, agent.id, String(cycle)),
        });
      }
    } catch (error) {
      await this.revertOrderAssignment(request.orderId);
      throw error;
    }

    const autoAssigned = assignment?.source === 'dedicated_auto';
    await this.createStatusHistoryEntry(
      request.orderId,
      'assigned_to_agent',
      autoAssigned
        ? `Order auto-assigned to dedicated agent ${user.first_name} ${user.last_name}`
        : `Order assigned to agent ${user.first_name} ${user.last_name}`,
      autoAssigned ? 'system' : 'agent',
      autoAssigned ? null : user.id
    );
    await this.onOrderAssignedToAgent(request.orderId, agent.id);
    return {
      success: true,
      order: updatedOrder,
      holdAmount,
      message: 'Order assigned successfully',
    };
  }

  /**
   * Return the active delivery offer details for the authenticated agent so the
   * mobile app can render the full-screen offer (re-validated server-side).
   */
  async getOrderOffer(orderId: string) {
    const user = await this.hasuraUserService.getUser();
    if (!user.agent?.id) {
      return { success: true, active: false, offer: null };
    }
    return this.orderOffersService.getOfferDetailsForAgent(
      orderId,
      user.agent.id
    );
  }

  /**
   * Return the caller's most recent active delivery offer (across all orders),
   * independent of the active persona, so the app can surface a pending offer
   * on open. Returns inactive when the user has no agent profile.
   */
  async getPendingOffer() {
    const user = await this.hasuraUserService.getUser();
    if (!user.agent?.id) {
      return { success: true, active: false, offer: null };
    }
    return this.orderOffersService.getPendingOfferForAgent(user.agent.id);
  }

  /**
   * Accept a delivery offer. Requires an active (non-expired) offer, then runs
   * the same atomic claim as the open-orders list (funds/hold included). If the
   * order was already taken, the offer is marked expired and 409 is returned.
   */
  async acceptOrderOffer(request: GetOrderRequest, platformHeader?: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can accept delivery offers'
    );
    const agent = this.requireAgentRecord(user);

    let activeOffer = await this.orderOffersService.getActiveOfferForAgent(
      request.orderId,
      agent.id
    );
    // Coverage Take: create/refresh an early dedicated offer when the agent is
    // designated for the store/slot but never got (or lost) the offer row.
    if (
      !activeOffer &&
      (await this.designatedFirst?.ensureEarlyOfferForAgent(request.orderId, agent.id))
    ) {
      activeOffer = await this.orderOffersService.getActiveOfferForAgent(
        request.orderId,
        agent.id
      );
    }
    // Designated agent first: a late accept wins while the order is still unassigned.
    if (
      !activeOffer &&
      (await this.designatedFirst?.reopenLateOffer(request.orderId, agent.id))
    ) {
      activeOffer = await this.orderOffersService.getActiveOfferForAgent(
        request.orderId,
        agent.id
      );
    }
    if (!activeOffer) {
      throw await this.offerAcceptUnavailableError(request.orderId);
    }

    // #594: a dedicated offer re-checks AC-E2 and stamps the dedicated assignment.
    const assignment =
      activeOffer.offer_kind === 'dedicated'
        ? await this.orderOffersService.dedicatedAcceptAssignment(
            request.orderId,
            agent.id
          )
        : undefined;
    try {
      return await this.claimOrder(
        request,
        platformHeader,
        'offer_accept',
        assignment
      );
    } catch (error: any) {
      const responseError =
        error instanceof HttpException
          ? (error.getResponse() as any)?.error
          : undefined;
      if (responseError === 'ALREADY_ASSIGNED') {
        await this.orderOffersService.markOfferLost(
          request.orderId,
          agent.id
        );
      }
      throw error;
    }
  }

  /** Prefer a dedicated Take message when the order was coverage-based (no offer row yet). */
  private async offerAcceptUnavailableError(orderId: string): Promise<HttpException> {
    const dedicated = await this.orderHasCoverageSlot(orderId);
    return new HttpException(
      dedicated
        ? {
            message:
              'Could not take this dedicated delivery. It may no longer be available — refresh and try again.',
            error: 'DEDICATED_TAKE_UNAVAILABLE',
            code: 'DEDICATED_TAKE_UNAVAILABLE',
          }
        : {
            message:
              'This delivery offer has expired. Check the available orders list.',
            error: 'OFFER_EXPIRED',
          },
      HttpStatus.CONFLICT
    );
  }

  private async orderHasCoverageSlot(orderId: string): Promise<boolean> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        orders_by_pk: { coverage_slot_key: string | null } | null;
      }>(
        `query OfferAcceptCoverage($id: uuid!) {
          orders_by_pk(id: $id) { coverage_slot_key }
        }`,
        { id: orderId }
      );
      return !!res?.orders_by_pk?.coverage_slot_key;
    } catch {
      return false;
    }
  }

  /**
   * Decline a delivery offer for the authenticated agent.
   */
  async declineOrderOffer(request: DeclineOrderOfferRequest) {
    const user = await this.hasuraUserService.getUser();
    if (!user.agent?.id) {
      return { success: true, message: 'Offer declined' };
    }
    const reason = parseOfferDeclineReason(request.reason);
    await this.orderOffersService.declineOffer(
      request.orderId,
      user.agent.id,
      reason
    );
    return { success: true, message: 'Offer declined' };
  }

  /** Edited claim phone, else the linked Mobile Money number, else users.phone_number. */
  private async resolveClaimTopupPhone(
    userId: string,
    explicitPhone: string | undefined,
    profilePhone: string | undefined | null
  ): Promise<string> {
    const explicit = explicitPhone?.trim();
    if (explicit) return explicit;
    const resolved = await this.mobilePaymentPhonesService.resolveCheckoutPaymentPhone({
      userId,
      profilePhone,
      linkProfileIfNeeded: false,
    });
    return resolved.phoneE164?.trim() || profilePhone?.trim() || '';
  }

  async claimOrderWithTopup(request: GetOrderRequest, platformHeader?: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can claim orders'
    );
    const agent = this.requireAgentRecord(user);
    this.assertAgentVerifiedForClaim(agent);
    await this.agentContractGate?.assertCanOperate(agent.id);
    await assertMobileLocationConsentAccepted(
      this.hasuraSystemService,
      agent.id,
      platformHeader
    );
    const agentStatus = await this.getAgentStatus(agent.id);
    if (agentStatus === 'suspended') {
      throw new HttpException(
        'Your account is suspended. You cannot claim orders. Contact support.',
        HttpStatus.FORBIDDEN
      );
    }

    const timestamp = Date.now().toString().slice(-8);
    const random = Math.random().toString(36).substr(2, 4);
    const reference = `C${timestamp}${random}`;

    const order = await this.getOrderWithItems(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.current_status !== 'ready_for_pickup')
      throw new HttpException(
        `Cannot claim order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );

    this.assertClaimableFulfillment(order);

    // Check if order requires internal agent (high-value or Cash at Delivery orders)
    if ((order.verified_agent_delivery || isCashAtDeliveryOrder(order)) && !agent.is_internal) {
      throw new HttpException(
        'This order requires an internal agent. Contact support to become an internal agent.',
        HttpStatus.FORBIDDEN
      );
    }
    if (isCashAtDeliveryOrder(order) && this.agentCashLedgerService) {
      await this.agentCashLedgerService.assertAgentUnderOwedLimit(
        agent.id,
        order.currency || 'XAF'
      );
    }

    // Calculate required hold amount (0 for internal agents and
    // Stripe-enabled orders, which do not require a caution/hold)
    const { rail, holdPercentage, holdAmount } =
      await this.resolveOrderHoldAmount(order, agent.id);

    // QA #607 N2 (AC-A6): an agent holding a live dedicated offer goes through
    // the dedicated re-check (AC-E2) before any charge, and the claim is stamped.
    const dedicatedAssignment = await this.dedicatedClaimAssignment(request.orderId, agent.id);

    // When hold is 0 (e.g. internal agent or Stripe-enabled order), skip
    // payment and assign directly
    if (holdAmount === 0) {
      const updatedOrder = await this.assignOrderToAgent(
        request.orderId,
        agent.id,
        'assigned_to_agent',
        dedicatedAssignment
      );
      try {
        const orderHold = await this.getOrCreateOrderHold(order.id);
        await this.updateOrderHold(orderHold.id, {
          agent_hold_amount: 0,
          agent_id: agent.id,
        });
      } catch (error) {
        await this.revertOrderAssignment(request.orderId);
        throw error;
      }
      await this.createStatusHistoryEntry(
        request.orderId,
        'assigned_to_agent',
        `Order assigned to agent ${user.first_name} ${user.last_name}`,
        'agent',
        user.id
      );
      await this.onOrderAssignedToAgent(request.orderId, agent.id);
      return {
        success: true,
        order: updatedOrder,
        holdAmount: 0,
        message: 'Order assigned successfully',
      };
    }

    // Block if another agent has a pending claim (claim-with-topup) on this order
    const hasPendingClaim =
      await this.mobilePaymentsDatabaseService.hasPendingClaimOrderForOrderNumber(
        order.order_number
      );
    if (hasPendingClaim) {
      throw new HttpException(
        {
          message:
            'This order has a pending claim. Another agent may be completing payment. Please choose another order.',
          error: 'PENDING_CLAIM',
        },
        HttpStatus.CONFLICT
      );
    }

    // Get or create agent account
    const agentAccount = await this.hasuraSystemService.getAccount(
      user.id,
      order.currency
    );
    const availableBalance = Number(agentAccount?.available_balance ?? 0);

    // Emit funds check (Phase 0 #453)
    this.emitClaimFundsCheck({
      orderId: order.id,
      orderNumber: order.order_number,
      agentId: agent.id,
      city: (order as any).business_location?.address?.city ?? null,
      state: (order as any).business_location?.address?.state ?? null,
      subtotal: order.subtotal,
      currency: order.currency,
      holdPercentage,
      holdAmount,
      availableBalance,
      needsTopUp: availableBalance < holdAmount,
      hasEnoughFunds: availableBalance >= holdAmount,
      rail,
      source: 'claim_topup',
    });

    // Get payment provider from the order item country (not the agent's phone).
    const phoneNumber = await this.resolveClaimTopupPhone(
      user.id,
      request.phone_number,
      user.phone_number
    );
    if (!phoneNumber) {
      throw new HttpException(
        {
          success: false,
          message: 'Phone number is required for payment',
          error: 'PHONE_NUMBER_REQUIRED',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    const momo = await this.orderMomoContext(order);
    const provider = momo.provider;

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phoneNumber,
        provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: holdAmount,
      },
      user.id
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // Create transaction record before initiating payment
    let paymentTransaction = null;
    let transaction = null;
    try {
      // Create transaction record in database
      transaction = await this.mobilePaymentsDatabaseService.createTransaction({
        reference: reference,
        amount: holdAmount,
        currency: order.currency,
        description: `Claim order ${order.order_number}`,
        provider: provider,
        payment_method: 'mobile_money',
        customer_phone: phoneNumber,
        ...(user.email ? { customer_email: user.email } : {}),
        account_id: agentAccount.id,
        transaction_type: 'PAYMENT',
        payment_entity: 'claim_order' as const,
        entity_id: order.order_number,
      });

      const paymentRequest = {
        amount: holdAmount,
        currency: order.currency,
        description: `claim ${order.order_number}`,
        customerPhone: phoneNumber,
        provider: provider,
        itemCountry: momo.itemCountry ?? undefined,
        ownerCharge: 'MERCHANT' as const,
        transactionType: 'PAYMENT' as const,
        payment_entity: 'claim_order' as const,
      };

      paymentTransaction = await this.mobilePaymentsService.initiatePayment(
        paymentRequest,
        reference,
        user.id
      );

      if (!paymentTransaction.success) {
        // Update transaction status to failed
        await this.mobilePaymentsDatabaseService.updateTransaction(
          transaction.id,
          {
            status: 'failed',
            error_message: paymentTransaction.message,
            error_code: paymentTransaction.errorCode,
          }
        );

        // Emit topup failed event for initiation failure (Phase 0 #453)
        emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_failed', {
          orderId: order.id,
          orderNumber: order.order_number,
          agentId: agent.id,
          holdAmount,
          transactionId: paymentTransaction.transactionId,
          provider,
          currency: order.currency,
          reason: 'initiation_failed',
        });

        throw new HttpException(
          {
            success: false,
            message: 'Failed to initiate payment',
            error: 'PAYMENT_INITIATION_FAILED',
            data: {
              orderNumber: order.order_number,
              error: paymentTransaction.message,
              errorCode: paymentTransaction.errorCode,
            },
          },
          HttpStatus.BAD_REQUEST
        );
      }

      // Update transaction with provider response
      if (paymentTransaction.success && paymentTransaction.transactionId) {
        await this.mobilePaymentsDatabaseService.updateTransaction(
          transaction.id,
          {
            transaction_id: paymentTransaction.transactionId,
          }
        );
        
        // G2: Schedule mock callback AFTER persisting the transaction_id
        if (paymentTransaction.transactionId.startsWith('mock-')) {
          await this.mobilePaymentsService.scheduleMockCallback(
            paymentTransaction.transactionId,
            reference
          );
        }
      }

      this.logger.log(
        `Payment initiated successfully for claim order ${order.order_number}, transaction ID: ${paymentTransaction.transactionId}`
      );

      // Emit topup started event (Phase 0 #453)
      emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_started', {
        orderId: order.id,
        orderNumber: order.order_number,
        agentId: agent.id,
        holdAmount,
        transactionId: paymentTransaction.transactionId,
        provider,
        currency: order.currency,
      });

      // Schedule payment timeout (wait-and-execute state machine)
      try {
        await this.waitAndExecuteScheduleService.schedulePaymentTimeout(
          'order.claim_initiated',
          { order_id: order.id, transaction_id: transaction.id }
        );
      } catch (scheduleError: any) {
        this.logger.error(
          `Failed to schedule payment timeout for claim order ${order.order_number}: ${scheduleError?.message ?? scheduleError}`
        );
      }

      return {
        success: true,
        paymentTransaction: {
          id: transaction.id,
          transactionId: paymentTransaction.transactionId,
          success: paymentTransaction.success,
        },
        holdAmount,
        phoneNumber,
        message: 'Order claimed with topup payment initiated successfully',
      };
    } catch (error: any) {
      // If it's already an HttpException, re-throw it
      if (error instanceof HttpException) {
        throw error;
      }

      // Log the error and throw a generic error
      this.logger.error(
        `Failed to claim order with topup: ${safeErrorMessage(error)}`
      );

      throw new HttpException(
        {
          success: false,
          message: 'Failed to claim order with topup',
          error: 'CLAIM_ORDER_TOPUP_FAILED',
          data: {
            orderId: request.orderId,
            error: error.message,
          },
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  async cancelClaimRequest(request: GetOrderRequest) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can cancel claim requests'
    );
    const agent = this.requireAgentRecord(user);

    const order = await this.getOrderWithItems(request.orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    if (order.current_status !== 'ready_for_pickup') {
      throw new HttpException(
        `Cannot cancel claim request for order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (order.assigned_agent_id && order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'You are not authorized to cancel this claim request',
        HttpStatus.FORBIDDEN
      );
    }

    const pendingClaimTransaction =
      await this.mobilePaymentsDatabaseService.getPendingClaimOrderTransactionForUserAndOrderNumber(
        user.id,
        order.order_number
      );

    if (!pendingClaimTransaction) {
      throw new HttpException(
        'No pending claim request found for this order',
        HttpStatus.NOT_FOUND
      );
    }

    if (pendingClaimTransaction.transaction_id) {
      try {
        const cancelledAtProvider =
          await this.mobilePaymentsService.cancelTransaction(
            pendingClaimTransaction.transaction_id,
            pendingClaimTransaction.provider
          );

        if (!cancelledAtProvider) {
          this.logger.warn(
            `Provider cancellation failed for pending claim transaction ${pendingClaimTransaction.transaction_id}. Marking local transaction as cancelled.`
          );
        }
      } catch (providerError: any) {
        this.logger.warn(
          `Provider cancellation threw for pending claim transaction ${pendingClaimTransaction.transaction_id}: ${providerError?.message ?? providerError}`
        );
      }
    }

    await this.mobilePaymentsDatabaseService.updateTransaction(
      pendingClaimTransaction.id,
      {
        status: 'cancelled',
        error_message: 'Cancelled by agent',
        error_code: 'CLAIM_REQUEST_CANCELLED',
      }
    );

    // Emit topup cancelled event (Phase 0 #453)
    emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_cancelled', {
      orderId: order.id,
      orderNumber: order.order_number,
      agentId: agent.id,
      holdAmount: pendingClaimTransaction.amount ?? 0,
      transactionId: pendingClaimTransaction.transaction_id,
      provider: pendingClaimTransaction.provider,
      currency: pendingClaimTransaction.currency ?? order.currency,
    });

    return {
      success: true,
      orderId: order.id,
      orderNumber: order.order_number,
      message: 'Claim request cancelled successfully',
    };
  }

  async pickUpOrder(request: OrderStatusChangeRequest) {
    return this.performPickup(request, false);
  }

  private async performPickup(
    request: OrderStatusChangeRequest,
    batch: boolean
  ) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can pick up orders'
    );
    const agent = this.requireAgentRecord(user);
    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.assigned_agent_id !== agent.id)
      throw new HttpException(
        'Only the assigned agent can pick up this order',
        HttpStatus.FORBIDDEN
      );
    this.assertNotCarrierShipping(
      order,
      'Carrier shipping orders cannot be picked up by delivery agents'
    );
    if (isPayAfterAgentAssignedUnpaid(order as any)) {
      throw new HttpException(
        {
          success: false,
          error: 'PAYMENT_REQUIRED_BEFORE_PICKUP',
          message:
            'Waiting for the client to complete payment before you can pick up this order.',
        },
        HttpStatus.PAYMENT_REQUIRED
      );
    }
    if (order.current_status !== 'assigned_to_agent') {
      const cashReplayOk =
        !isCashAtDeliveryOrder(order) ||
        (agent.is_internal &&
          (order as any).merchant_cash_paid_at &&
          (!(order as any).merchant_cash_paid_by_user_id ||
            (order as any).merchant_cash_paid_by_user_id === user.id));
      // Pickup now continues straight to out_for_delivery. A repeated pickup
      // (double tap, retry, older app) succeeds without new writes. An order
      // left in picked_up (older flow, or the follow-up step failed) is moved
      // on to out_for_delivery.
      if (
        cashReplayOk &&
        ['picked_up', 'in_transit', 'out_for_delivery'].includes(
          order.current_status
        )
      ) {
        const replayed =
          order.current_status === 'picked_up' &&
          this.continuesToOutForDelivery(order)
            ? await this.advancePickedUpToOutForDelivery(
                request,
                order,
                user.id
              )
            : order;
        return {
          success: true,
          order: replayed,
          message: 'Order picked up successfully',
        };
      }
      throw new HttpException(
        `Cannot pick up order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    const cashDelivery = isCashAtDeliveryOrder(order);
    if (cashDelivery) {
      if (!agent.is_internal) {
        throw new HttpException(
          'Only internal delivery agents can pick up Cash at Delivery orders',
          HttpStatus.FORBIDDEN
        );
      }
      if (
        (order as any).merchant_cash_paid_by_user_id &&
        (order as any).merchant_cash_paid_by_user_id !== user.id
      ) {
        throw cashDeliveryDifferentPayingAgentError();
      }
      if (batch && !(order as any).merchant_cash_paid_at) {
        // Bulk pickup does not show the cash amount due for each order.
        throw new HttpException(
          {
            error: 'MERCHANT_CASH_PAYMENT_REQUIRED',
            message:
              'Confirm that you have paid the merchant in cash before picking up this Cash at Delivery order.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
    }
    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | 'pay_at_pickup'
      | undefined;
    if (
      paymentTiming !== 'pay_at_delivery' &&
      paymentTiming !== 'pay_at_pickup'
    ) {
      await this.captureStripeAuthorizedOrderIfNeeded(order);
      await this.processOrderPayment(request.orderId);
    }
    let updatedOrder: any;
    if (cashDelivery) {
      const merchantCash = resolveOrderMerchantCashAmount(order as any);
      let replay = false;
      let paymentRecorded = false;
      const options = {
        cashDeliveryPickup: {
          agentId: agent.id,
          userId: user.id,
          amount: merchantCash,
          at: new Date().toISOString(),
          requirePreviousPayment: batch,
          onPaymentRecorded: () => {
            paymentRecorded = true;
          },
        },
        onSameStatusReplay: () => {
          replay = true;
        },
        skipStatusEvent: this.continuesToOutForDelivery(order),
      };
      try {
        updatedOrder = await this.orderStatusService.updateOrderStatus(
          request.orderId,
          'picked_up',
          options
        );
      } catch (error: any) {
        // A concurrent pickup may already have moved the order on (possibly
        // straight to out_for_delivery), which surfaces as a conflict or an
        // invalid transition. Treat it as done for the assigned agent.
        if (error instanceof HttpException) {
          const done = await this.concurrentPickupResult(request, agent.id, user.id);
          if (done) return done;
          throw error;
        }
        this.logger.warn(
          `Retrying status update for ${request.orderId} to picked_up: ${error?.message}`
        );
        replay = false;
        updatedOrder = await this.orderStatusService.updateOrderStatus(
          request.orderId,
          'picked_up',
          options
        );
      }
      if (replay) {
        // A concurrent pickup won. It may already have continued to
        // out_for_delivery; if it stopped at picked_up, finish that step here.
        const current = updatedOrder ?? order;
        const replayed =
          this.continuesToOutForDelivery(order) &&
          (current.current_status ?? 'picked_up') === 'picked_up'
            ? await this.advancePickedUpToOutForDelivery(
                request,
                { ...current, current_status: 'picked_up' },
                user.id
              )
            : current;
        return {
          success: true,
          order: replayed,
          message: 'Order picked up successfully',
        };
      }
      if (paymentRecorded) {
        await this.createStatusHistoryEntry(
          request.orderId,
          'assigned_to_agent',
          `Internal agent confirmed paying ${merchantCash} ${order.currency || 'XAF'} in cash to merchant`,
          'agent',
          user.id
        );
      }
    } else {
      try {
        updatedOrder = await this.updateOrderStatusWithSingleRetry(
          request.orderId,
          'picked_up',
          this.continuesToOutForDelivery(order)
            ? { skipStatusEvent: true }
            : undefined
        );
      } catch (error: any) {
        // A concurrent pickup may already have moved the order on.
        const fresh = await this.getOrderDetails(request.orderId).catch(
          () => null
        );
        if (
          fresh &&
          fresh.assigned_agent_id === agent.id &&
          ['picked_up', 'in_transit', 'out_for_delivery'].includes(
            fresh.current_status
          )
        ) {
          return {
            success: true,
            order:
              fresh.current_status === 'picked_up' &&
              this.continuesToOutForDelivery(fresh)
                ? await this.advancePickedUpToOutForDelivery(
                    request,
                    fresh,
                    user.id
                  )
                : fresh,
            message: 'Order picked up successfully',
          };
        }
        throw error;
      }
    }
    await this.createStatusHistoryEntry(
      request.orderId,
      'picked_up',
      'Order picked up by agent',
      'agent',
      user.id,
      request.notes
    );
    await this.orderPickupMonitorService.markRecovered(request.orderId);
    await this.bumpAgentPickupCompleted(agent.id);
    if (this.continuesToOutForDelivery(order)) {
      updatedOrder = await this.advancePickedUpToOutForDelivery(
        request,
        { ...updatedOrder, current_status: updatedOrder?.current_status ?? 'picked_up' },
        user.id
      );
    }
    return {
      success: true,
      order: updatedOrder,
      message: 'Order picked up successfully',
    };
  }

  /**
   * After a failed Cash at Delivery pickup write, returns a success result when
   * the assigned internal agent already picked the order up (picked_up,
   * in_transit or out_for_delivery, merchant cash recorded by this user), or
   * null when the failure is real.
   */
  private async concurrentPickupResult(
    request: OrderStatusChangeRequest,
    agentId: string,
    userId: string
  ) {
    const fresh = await this.getOrderDetails(request.orderId).catch(() => null);
    if (
      !fresh ||
      fresh.assigned_agent_id !== agentId ||
      !isCashAtDeliveryOrder(fresh) ||
      !(fresh as any).merchant_cash_paid_at ||
      ((fresh as any).merchant_cash_paid_by_user_id &&
        (fresh as any).merchant_cash_paid_by_user_id !== userId) ||
      !['picked_up', 'in_transit', 'out_for_delivery'].includes(fresh.current_status)
    ) {
      return null;
    }
    const order =
      fresh.current_status === 'picked_up' && this.continuesToOutForDelivery(fresh)
        ? await this.advancePickedUpToOutForDelivery(request, fresh, userId)
        : fresh;
    return { success: true, order, message: 'Order picked up successfully' };
  }

  /**
   * Delivery orders picked up by the assigned agent go straight to
   * out_for_delivery, so the agent does not need a second "Out for delivery"
   * tap. picked_up is still written first (status history, pickup analytics,
   * merchant cash handoff), then out_for_delivery with its own history row.
   * Store pickup and carrier shipping orders are never advanced here.
   */
  private continuesToOutForDelivery(order: any): boolean {
    const fulfillment = order?.fulfillment_method;
    return fulfillment !== 'pickup' && fulfillment !== 'shipping';
  }

  /**
   * Moves a picked_up delivery order to out_for_delivery and records the
   * history row. The status update is a compare-and-set on picked_up, so a
   * concurrent request that already moved the order wins and this call just
   * returns the fresh order. If the step fails, the order stays picked_up and
   * POST /orders/out_for_delivery (still supported for older apps) can finish it.
   */
  private async advancePickedUpToOutForDelivery(
    request: OrderStatusChangeRequest,
    order: any,
    userId: string
  ): Promise<any> {
    if (order.current_status !== 'picked_up') return order;
    let advanced: any;
    let replay = false;
    const options = {
      onSameStatusReplay: () => {
        replay = true;
      },
    };
    try {
      advanced = await this.orderStatusService.updateOrderStatus(
        request.orderId,
        'out_for_delivery',
        options
      );
    } catch (error: any) {
      this.logger.warn(
        `Pickup of ${request.orderId} could not continue to out_for_delivery: ${error?.message ?? error}`
      );
      return (await this.getOrderDetails(request.orderId).catch(() => null)) ?? order;
    }
    if (replay || advanced?.current_status !== 'out_for_delivery') {
      return advanced ?? order;
    }
    await this.createStatusHistoryEntry(
      request.orderId,
      'out_for_delivery',
      'Agent out for delivery to customer',
      'agent',
      userId,
      request.notes
    );
    return advanced;
  }

  async pickUpOrderBatch(
    request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.processBatch(request, (orderId) =>
      this.performPickup({ orderId, notes: request.notes }, true)
    );
  }

  async startTransit(request: OrderStatusChangeRequest) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can start transit'
    );
    const agent = this.requireAgentRecord(user);
    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.assigned_agent_id !== agent.id)
      throw new HttpException(
        'Only the assigned agent can start transit for this order',
        HttpStatus.FORBIDDEN
      );
    if (
      order.current_status === 'in_transit' ||
      order.current_status === 'out_for_delivery'
    ) {
      // Older app builds may still call start_transit after a pickup that
      // already continued to out_for_delivery. Treat it as done.
      return {
        success: true,
        order,
        message: 'Order transit started successfully',
      };
    }
    if (order.current_status !== 'picked_up')
      throw new HttpException(
        `Cannot start transit for order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    const updatedOrder = await this.orderStatusService.updateOrderStatus(
      request.orderId,
      'in_transit'
    );
    await this.createStatusHistoryEntry(
      request.orderId,
      'in_transit',
      'Order in transit to customer',
      'agent',
      user.id,
      request.notes
    );
    return {
      success: true,
      order: updatedOrder,
      message: 'Order transit started successfully',
    };
  }

  async startTransitBatch(
    request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.processBatch(request, (orderId) =>
      this.startTransit({ orderId, notes: request.notes })
    );
  }

  async outForDelivery(request: OrderStatusChangeRequest) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can mark orders as out for delivery'
    );
    const agent = this.requireAgentRecord(user);
    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.assigned_agent_id !== agent.id)
      throw new HttpException(
        'Only the assigned agent can mark this order as out for delivery',
        HttpStatus.FORBIDDEN
      );
    if (order.current_status === 'out_for_delivery') {
      // Pickup already moved the order to out_for_delivery; older app builds
      // that still show the "Out for delivery" step get a no-op success.
      return {
        success: true,
        order,
        message: 'Order marked as out for delivery successfully',
      };
    }
    if (
      order.current_status !== 'in_transit' &&
      order.current_status !== 'picked_up'
    )
      throw new HttpException(
        `Cannot mark order as out for delivery in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    const updatedOrder = await this.orderStatusService.updateOrderStatus(
      request.orderId,
      'out_for_delivery'
    );
    await this.createStatusHistoryEntry(
      request.orderId,
      'out_for_delivery',
      'Agent out for delivery to customer',
      'agent',
      user.id,
      request.notes
    );
    return {
      success: true,
      order: updatedOrder,
      message: 'Order marked as out for delivery successfully',
    };
  }

  async outForDeliveryBatch(
    request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.processBatch(request, (orderId) =>
      this.outForDelivery({ orderId, notes: request.notes })
    );
  }

  async deliverOrder(
    request: OrderStatusChangeRequest
  ): Promise<{ order: any; message: string }> {
    throw new HttpException(
      'This endpoint is deprecated. Use POST /orders/complete-delivery with the delivery PIN or overwrite code to complete the order.',
      HttpStatus.GONE
    );
  }

  async deliverOrderBatch(
    request: BatchOrderStatusChangeRequest
  ): Promise<BatchOrderStatusChangeResult> {
    return this.processBatch(request, (orderId) =>
      this.deliverOrder({ orderId, notes: request.notes })
    );
  }

  async completeOrder(_request: OrderStatusChangeRequest) {
    throw new HttpException(
      'Order completion is done by client confirmation in the app (or the delivery PIN on older orders).',
      HttpStatus.GONE
    );
  }

  /**
   * Complete delivery with PIN or overwrite code (agent only). One-step out_for_delivery -> complete.
   * On 3 wrong PIN attempts: record one strike; suspend agent only if 3 strikes in current month.
   */
  async completeDelivery(request: CompleteDeliveryRequest) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can complete delivery'
    );
    const agent = this.requireAgentRecord(user);
    let pinToUse = request.pin?.trim();
    const hasOverwrite = !!request.overwriteCode?.trim();
    const hasPin = !!pinToUse;
    if (!hasPin && !hasOverwrite) {
      if (request.useLatestSharedPin || request.pinMessageId) {
        const resolved = await this.deliveryPinShareService.resolvePinForCompletion(
          request.orderId,
          user.id,
          {
            pinMessageId: request.pinMessageId,
            useLatestSharedPin: request.useLatestSharedPin,
          }
        );
        if (resolved) {
          pinToUse = resolved.pin;
          request.pinMessageId = resolved.messageId;
        } else if (request.useLatestSharedPin) {
          throw new HttpException(
            'No valid delivery PIN found in the order chat. Ask the client to send the delivery PIN.',
            HttpStatus.BAD_REQUEST
          );
        }
      }
    }
    const hasResolvedPin = !!pinToUse;
    if (!hasResolvedPin && !hasOverwrite) {
      throw new HttpException(
        'Either pin or overwriteCode is required',
        HttpStatus.BAD_REQUEST
      );
    }
    if (hasResolvedPin && hasOverwrite) {
      throw new HttpException(
        'Provide either pin or overwriteCode, not both',
        HttpStatus.BAD_REQUEST
      );
    }

    const order = await this.getOrderDetails(request.orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'Only the assigned agent can complete this delivery',
        HttpStatus.FORBIDDEN
      );
    }
    assertNotCashAtDeliveryCompletion(order);
    if (hasResolvedPin && order.current_status !== 'out_for_delivery') {
      throw new HttpException(
        `Cannot complete delivery in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    if (!hasResolvedPin && !canOverwriteFromStatus(order.current_status)) {
      throw new HttpException(
        `Overwrite can only complete out_for_delivery / awaiting confirmation (current: ${order.current_status})`,
        HttpStatus.BAD_REQUEST
      );
    }

    const agentStatus = (order as any).assigned_agent?.status;
    if (agentStatus === 'suspended') {
      throw new HttpException(
        'Your account is suspended. You cannot complete deliveries. Contact support.',
        HttpStatus.FORBIDDEN
      );
    }

    if (hasResolvedPin) {
      const hash = (order as any).delivery_pin_hash;
      if (!hash) {
        throw new HttpException(
          'This order has no delivery PIN. Use mark-delivered and wait for the client to confirm.',
          HttpStatus.BAD_REQUEST
        );
      }
      const claimed = await this.claimOrderDeliveryPinAttempt(request.orderId);
      if (claimed == null) {
        throw new HttpException(
          'Maximum PIN attempts reached for this order. Use an overwrite code from the business if available.',
          HttpStatus.FORBIDDEN
        );
      }
      const valid = this.deliveryPinService.verifyPin(
        request.orderId,
        pinToUse!,
        hash
      );
      if (!valid) {
        if (claimed >= this.deliveryPinService.getMaxPinAttempts()) {
          await this.recordPinFailedStrikeAndMaybeSuspend(
            agent.id,
            request.orderId
          );
          throw new HttpException(
            'Maximum PIN attempts reached. A strike has been recorded. Use an overwrite code from the business if available.',
            HttpStatus.FORBIDDEN
          );
        }
        throw new HttpException('Invalid PIN', HttpStatus.FORBIDDEN);
      }
      await this.upgradeLegacyDeliveryPinHash(request.orderId, pinToUse!, hash);
    } else {
      const overwriteHash = (order as any).delivery_overwrite_code_hash;
      if (!overwriteHash) {
        throw new HttpException(
          'No overwrite code has been set for this order. Ask the business to generate one.',
          HttpStatus.BAD_REQUEST
        );
      }
      const valid = this.deliveryPinService.verifyOverwriteCode(
        request.orderId,
        request.overwriteCode!,
        overwriteHash
      );
      if (!valid) {
        throw new HttpException('Invalid overwrite code', HttpStatus.FORBIDDEN);
      }
      await this.upgradeLegacyOverwriteHash(
        request.orderId,
        request.overwriteCode!,
        overwriteHash
      );
      if (!isClientConfirmDeliveryOrder(order)) {
        await this.setOrderDeliveryOverwriteUsedAt(request.orderId);
      }
    }

    let updatedOrder: any;
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation StampDeliveryConfirmMethod($id: uuid!, $method: String!, $at: timestamptz!) {
          update_orders(
            where: { id: { _eq: $id }, delivery_confirmation_method: { _is_null: true } }
            _set: { delivery_confirmation_method: $method, client_confirmed_at: $at }
          ) { affected_rows }
        }`,
        {
          id: request.orderId,
          method: hasResolvedPin ? 'pin' : 'overwrite',
          at: new Date().toISOString(),
        }
      );

      if (isClientConfirmDeliveryOrder(order)) {
        return await this.completeClientConfirmByOverwrite(request.orderId);
      }

      await this.processOrderDeliveryPayment(request.orderId);

      let lostCompletionRace = false;
      updatedOrder = await this.updateOrderStatusWithSingleRetry(
        request.orderId,
        'complete',
        {
          viaCompleteDelivery: true,
          onSameStatusReplay: () => { lostCompletionRace = true; },
        }
      );
      if (lostCompletionRace) {
        // The other complete-delivery owns the tail. Do not refund the PIN:
        // the delivery did complete.
        return {
          success: true,
          order: updatedOrder,
          message: 'Delivery already completed',
        };
      }
    } catch (error) {
      if (hasResolvedPin) await this.refundOrderPinAttempt(request.orderId);
      throw error;
    }
    await this.createStatusHistoryEntry(
      request.orderId,
      'complete',
      hasResolvedPin
        ? 'Order completed by agent (PIN verified)'
        : 'Order completed by agent (overwrite code used)',
      'agent',
      user.id
    );

    if (request.pinMessageId && hasResolvedPin) {
      try {
        await this.deliveryPinShareService.markPinConsumed(
          request.orderId,
          request.pinMessageId
        );
      } catch (error: any) {
        this.logger.warn(
          `Failed to mark PIN message consumed: ${error?.message}`
        );
      }
    }

    try {
      const orderItems = order.order_items || [];
      await this.updateInventoryOnCompletion(orderItems);
    } catch (error: any) {
      this.logger.error(
        `Failed to update inventory after completion: ${error.message}`
      );
    }
    try {
      await this.pdfService.generateReceipt(order.id, order.client.user_id);
    } catch (error: any) {
      this.logger.error(`Failed to generate receipt: ${error.message}`);
    }
    try {
      await this.orderQueueService.sendOrderCompletedMessage(order.id);
    } catch (error: any) {
      this.logger.error(
        `Failed to send order.completed message for order ${order.id}: ${error.message}`
      );
    }
    try {
      await this.handleOrderCompletionRewards(order.id);
    } catch (error: any) {
      this.logger.error(
        `Failed to handle loyalty rewards after completion: ${error.message}`
      );
    }
    await this.sendRateAgentPromptToClient(order.id);

    await this.deliveryPinService.clearPinForOrder(order.id);

    return {
      success: true,
      order: updatedOrder,
      message: 'Delivery completed successfully',
    };
  }

  /**
   * Overwrite on a client-confirm order. Win complete first, then settle.
   * Marking the code used before that left awaiting orders unpaid when the
   * agent status map rejected awaiting → complete.
   */
  private async completeClientConfirmByOverwrite(orderId: string) {
    const result = await this.completeAfterClientConfirmation(
      orderId,
      'Order completed by agent (overwrite code used)',
      'agent'
    );
    await this.setOrderDeliveryOverwriteUsedAt(orderId);
    await this.deliveryPinService.clearPinForOrder(orderId);
    return {
      success: true,
      order: result.order,
      message: result.alreadyComplete
        ? 'Delivery already completed'
        : 'Delivery completed successfully',
    };
  }

  private async handleOrderCompletionRewards(orderId: string): Promise<void> {
    try {
      const order = await this.getOrderForLoyalty(orderId);
      if (!order || order.current_status !== 'complete') return;

      await this.maybeCreateFirstOrderCodeAndEmail(order);
      await this.maybeRewardDiscountCodeOwner(order);
      await this.maybeAwardMyFirstPurchaseCredit(order);
    } catch (error: any) {
      this.logger.error(
        `Failed to handle loyalty rewards for order ${orderId}: ${error.message}`
      );
    }
  }

  private async maybeAwardMyFirstPurchaseCredit(order: {
    id: string;
    client_id: string;
  }): Promise<void> {
    if (!this.creditsService) return;
    const completedCount = await this.countCompletedOrdersForClient(
      order.client_id
    );
    if (completedCount !== 1) return;
    const buyerUserId = await this.getClientUserIdIfAgentOrBusiness(
      order.client_id
    );
    if (!buyerUserId) return;
    await this.creditsService.awardMyFirstPurchase({
      userId: buyerUserId,
      orderId: order.id,
    });
  }

  private async getClientUserIdIfAgentOrBusiness(
    clientId: string
  ): Promise<string | null> {
    const res = await this.hasuraSystemService.executeQuery<{
      clients_by_pk: {
        user_id: string;
        user: {
          agent: { id: string } | null;
          business: { id: string } | null;
        } | null;
      } | null;
    }>(
      `query ClientBuyerPersonas($id: uuid!) {
        clients_by_pk(id: $id) {
          user_id
          user {
            agent { id }
            business { id }
          }
        }
      }`,
      { id: clientId }
    );
    const row = res.clients_by_pk;
    if (!row?.user_id) return null;
    const isAgentOrBusiness = !!row.user?.agent || !!row.user?.business;
    return isAgentOrBusiness ? row.user_id : null;
  }

  private async getOrderForLoyalty(orderId: string): Promise<{
    id: string;
    order_number: string;
    client_id: string;
    discount_code_id: string | null;
    current_status: string;
    client: {
      user: {
        email?: string | null;
        phone_number?: string | null;
        preferred_language: string | null;
        first_name: string | null;
        last_name: string | null;
      } | null;
    } | null;
  } | null> {
    const query = `
      query GetOrderForLoyalty($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          client_id
          discount_code_id
          current_status
          client {
            user {
              email
              phone_number
              preferred_language
              first_name
              last_name
            }
          }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: any | null;
    }>(query, { orderId });
    return res.orders_by_pk ?? null;
  }

  private async countCompletedOrdersForClient(clientId: string): Promise<number> {
    const query = `
      query CountCompletedOrdersForClient($clientId: uuid!) {
        orders_aggregate(
          where: { client_id: { _eq: $clientId }, current_status: { _eq: "complete" } }
        ) {
          aggregate { count }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      orders_aggregate: { aggregate: { count: number } | null } | null;
    }>(query, { clientId });
    return res.orders_aggregate?.aggregate?.count ?? 0;
  }

  private async hasDiscountCodeForClientAndOrder(
    clientId: string,
    orderId: string
  ): Promise<boolean> {
    const query = `
      query HasDiscountCodeForClientAndOrder($clientId: uuid!, $orderId: uuid!) {
        order_discount_codes_aggregate(
          where: {
            created_for_client_id: { _eq: $clientId },
            created_for_order_id: { _eq: $orderId },
            discount_type: { _eq: "first_order_discount_code" }
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      order_discount_codes_aggregate: { aggregate: { count: number } | null } | null;
    }>(query, { clientId, orderId });
    return (res.order_discount_codes_aggregate?.aggregate?.count ?? 0) > 0;
  }

  private async maybeCreateFirstOrderCodeAndEmail(order: {
    id: string;
    order_number: string;
    client_id: string;
    client: {
      user: {
        email?: string | null;
        phone_number?: string | null;
        preferred_language: string | null;
        first_name: string | null;
        last_name: string | null;
      } | null;
    } | null;
  }): Promise<void> {
    const completedCount = await this.countCompletedOrdersForClient(order.client_id);
    if (completedCount !== 1) return;

    const alreadyCreated = await this.hasDiscountCodeForClientAndOrder(
      order.client_id,
      order.id
    );
    if (alreadyCreated) return;

    const code = await this.loyaltyService.generateDiscountCode({
      clientId: order.client_id,
      orderId: order.id,
    });

    const publicWebAppUrl =
      this.configService.get('publicAppUrl') || 'https://app.rendasua.com';
    const orderUrl = `${String(publicWebAppUrl).replace(/\/$/, '')}/orders/${order.id}`;
    const user = order.client?.user;
    if (!user) return;

    const clientName = [user.first_name, user.last_name]
      .filter(Boolean)
      .join(' ')
      .trim();
    const email = user.email?.trim();
    if (email) {
      await this.notificationsService.sendFirstOrderCompletedEmail({
        to: email,
        preferredLanguage: user.preferred_language,
        clientName,
        discountCode: code.code,
        orderUrl,
      });
      return;
    }
    const phone = user.phone_number?.trim();
    if (phone) {
      await this.notificationsService.sendFirstOrderCompletedSms({
        to: phone,
        preferredLanguage: user.preferred_language,
        orderNumber: order.order_number,
        discountCode: code.code,
      });
    }
  }

  private async maybeRewardDiscountCodeOwner(order: {
    id: string;
    client_id: string;
    discount_code_id: string | null;
  }): Promise<void> {
    if (!order.discount_code_id) return;

    const owner = await this.loyaltyService.getCodeOwner(order.discount_code_id);
    if (!owner || owner.clientId === order.client_id) return;

    const alreadyCreated = await this.hasDiscountCodeForClientAndOrder(
      owner.clientId,
      order.id
    );
    if (alreadyCreated) return;

    const rewardCode = await this.loyaltyService.generateDiscountCode({
      clientId: owner.clientId,
      orderId: order.id,
    });

    await this.notificationsService.sendReferralRewardEmail({
      to: owner.email,
      preferredLanguage: owner.preferredLanguage,
      clientName: [owner.firstName, owner.lastName].filter(Boolean).join(' ').trim(),
      discountCode: rewardCode.code,
    });
  }

  /**
   * Consume one PIN attempt before it is checked. Returns the new count, or
   * null when the order is already at the cap (no PIN comparison).
   */
  private async claimOrderDeliveryPinAttempt(
    orderId: string
  ): Promise<number | null> {
    const max = this.deliveryPinService.getMaxPinAttempts();
    const result = await this.hasuraSystemService.executeMutation<{
      update_orders: {
        affected_rows: number;
        returning: Array<{ delivery_pin_attempts: number }>;
      } | null;
    }>(
      `mutation ClaimDeliveryPinAttempt($orderId: uuid!, $max: Int!) {
        update_orders(
          where: {
            id: { _eq: $orderId }
            delivery_pin_attempts: { _lt: $max }
          }
          _inc: { delivery_pin_attempts: 1 }
        ) {
          affected_rows
          returning { delivery_pin_attempts }
        }
      }`,
      { orderId, max }
    );
    const row = result.update_orders;
    if (!row?.affected_rows) return null;
    return row.returning?.[0]?.delivery_pin_attempts ?? max;
  }

  /** Give back an attempt when a correct PIN's delivery failed for another reason. */
  private async refundOrderPinAttempt(orderId: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation RefundDeliveryPinAttempt($orderId: uuid!) {
          update_orders(
            where: {
              id: { _eq: $orderId }
              delivery_pin_attempts: { _gt: 0 }
            }
            _inc: { delivery_pin_attempts: -1 }
          ) { affected_rows }
        }`,
        { orderId }
      );
    } catch (error: any) {
      this.logger.error(
        `refundOrderPinAttempt ${orderId}: ${error?.message ?? error}`
      );
    }
  }

  private async setOrderDeliveryOverwriteUsedAt(orderId: string): Promise<void> {
    const mutation = `
      mutation SetOverwriteUsedAt($orderId: uuid!, $usedAt: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { delivery_overwrite_code_used_at: $usedAt }
        ) {
          id
        }
      }
    `;
    await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      usedAt: new Date().toISOString(),
    });
  }

  private async recordPinFailedStrikeAndMaybeSuspend(
    agentId: string,
    orderId: string
  ): Promise<void> {
    const existingQuery = `
      query ExistingStrike($agentId: uuid!, $orderId: uuid!, $reason: String!) {
        agent_strikes(where: { agent_id: { _eq: $agentId }, order_id: { _eq: $orderId }, reason: { _eq: $reason } }, limit: 1) {
          id
          created_at
        }
      }
    `;
    const existing = await this.hasuraSystemService.executeQuery(
      existingQuery,
      { agentId, orderId, reason: 'pin_failed_3' }
    );
    const rows = (existing as any).agent_strikes ?? [];
    let strike = rows[0];
    if (!strike) {
      const insertMutation = `
        mutation InsertAgentStrike($agentId: uuid!, $orderId: uuid!, $reason: String!) {
          insert_agent_strikes_one(object: { agent_id: $agentId, order_id: $orderId, reason: $reason }) {
            id
            created_at
          }
        }
      `;
      const result = await this.hasuraSystemService.executeMutation(
        insertMutation,
        { agentId, orderId, reason: 'pin_failed_3' }
      );
      strike = (result as any).insert_agent_strikes_one;
    }
    if (!strike?.created_at) return;

    const countQuery = `
      query CountAgentStrikesInMonth($agentId: uuid!, $startOfMonth: timestamptz!, $endOfMonth: timestamptz!) {
        agent_strikes_aggregate(
          where: {
            agent_id: { _eq: $agentId },
            created_at: { _gte: $startOfMonth, _lte: $endOfMonth }
          }
        ) { aggregate { count } }
      }
    `;
    const created = new Date(strike.created_at);
    const startOfMonth = new Date(created.getFullYear(), created.getMonth(), 1);
    const endOfMonth = new Date(
      created.getFullYear(),
      created.getMonth() + 1,
      0,
      23,
      59,
      59,
      999
    );
    const countResult = await this.hasuraSystemService.executeQuery(
      countQuery,
      {
        agentId,
        startOfMonth: startOfMonth.toISOString(),
        endOfMonth: endOfMonth.toISOString(),
      }
    );
    const count =
      (countResult as any).agent_strikes_aggregate?.aggregate?.count ?? 0;
    if (count >= 3) {
      const updateMutation = `
        mutation SetAgentSuspended($agentId: uuid!) {
          update_agents_by_pk(pk_columns: { id: $agentId }, _set: { status: "suspended" }) {
            id
          }
        }
      `;
      await this.hasuraSystemService.executeMutation(updateMutation, {
        agentId,
      });
    }
  }

  /**
   * Pay-at-delivery: assigned agent triggers mobile payment request at doorstep.
   */
  async initiatePayAtDeliveryPayment(orderId: string, phoneNumberOverride?: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can initiate delivery payments'
    );
    const agent = this.requireAgentRecord(user);

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'Only the assigned agent can initiate delivery payment',
        HttpStatus.FORBIDDEN
      );
    }

    return this.startPayAtDeliveryPayment(
      order,
      { by: 'agent', agentUserId: user.id, agent },
      phoneNumberOverride
    );
  }

  /** Client starts (or reuses) the same doorstep Mobile Money request as the assigned agent. */
  async initiateClientCashDeliveryPayment(
    orderId: string,
    options: { phoneNumber?: string; idempotencyKey?: string } = {}
  ) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'client',
      'Only clients can start this delivery payment'
    );
    if (options.phoneNumber !== undefined && typeof options.phoneNumber !== 'string') {
      throw new HttpException('Invalid phone number', HttpStatus.BAD_REQUEST);
    }
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (!user?.id || order.client?.user_id !== user.id) {
      throw new HttpException(
        'Only the client of this order can pay for it',
        HttpStatus.FORBIDDEN
      );
    }
    if (!isCashAtDeliveryOrder(order)) {
      throw paymentError(HttpStatus.BAD_REQUEST, 'ORDER_NOT_PAYABLE',
        'This order is not a payment on delivery order.');
    }
    const o = order as any;
    if (o.payment_status === 'paid') {
      return { success: true, message: 'Order is already paid', result: 'paid' as const };
    }
    if (
      !CASH_DELIVERY_CLIENT_PAYMENT_STATUSES.includes(order.current_status) ||
      o.cash_collected_at ||
      ['cancelled', 'refunded'].includes(String(o.payment_status ?? '')) ||
      !order.assigned_agent_id
    ) {
      throw paymentError(HttpStatus.CONFLICT, 'ORDER_NOT_PAYABLE',
        'This order cannot be paid by Mobile Money in its current state.');
    }
    const assigned: any = await this.hasuraSystemService.executeQuery(
      `query CashDeliveryAssignedAgent($agentId: uuid!) { agents_by_pk(id: $agentId) { id user_id is_internal } }`, { agentId: order.assigned_agent_id }
    );
    const agent = assigned?.agents_by_pk;
    if (!agent?.user_id) {
      throw paymentError(HttpStatus.CONFLICT, 'ORDER_NOT_PAYABLE',
        'No delivery agent is assigned to this order.');
    }
    let phone = options.phoneNumber?.trim() || undefined;
    if (phone) {
      const momo = await this.orderMomoContext(order);
      phone = requireValidRetryPhone(phone, momo.itemCountry);
    }
    return this.startPayAtDeliveryPayment(
      order,
      {
        by: 'client',
        agentUserId: agent.user_id,
        agent,
        idempotencyKey: options.idempotencyKey,
      },
      phone
    );
  }

  /** Live subscriptions watch orders.updated_at; let the agent and client see the request. */
  private async touchCashDeliveryOrder(orderId: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation TouchCashDeliveryOrder($id: uuid!, $at: timestamptz!) {
          update_orders_by_pk(pk_columns: { id: $id }, _set: { updated_at: $at }) { id }
        }`,
        { id: orderId, at: new Date().toISOString() }
      );
    } catch (error: any) {
      this.logger.warn(
        'Could not signal cash delivery payment update for ' + orderId + ': ' + (error?.message ?? error)
      );
    }
  }

  private async startPayAtDeliveryPayment(
    order: Orders,
    initiator: {
      by: 'agent' | 'client';
      agentUserId: string;
      agent: any;
      idempotencyKey?: string;
    },
    phoneNumberOverride?: string
  ): Promise<any> {
    const { agent } = initiator;
    if (isCashAtPickupOrder(order as any)) {
      throw new HttpException(
        cashAtPickupOnlinePaymentNotAllowedError(),
        HttpStatus.BAD_REQUEST
      );
    }
    const cashDelivery = isCashAtDeliveryOrder(order);
    if (cashDelivery) {
      if (!agent.is_internal) {
        throw new HttpException(
          'Only internal delivery agents can handle Cash at Delivery orders',
          HttpStatus.FORBIDDEN
        );
      }
      if (!(await this.cashDeliveryMobileMoneyAvailable(order))) {
        throw new HttpException(
          {
            success: false,
            error: 'CASH_AT_DELIVERY_MOBILE_MONEY_UNAVAILABLE',
            message: 'Mobile Money is not active in this market. Collect cash from the customer.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      const o = order as any;
      if (
        !o.merchant_cash_paid_at ||
        (o.merchant_cash_paid_by_user_id && o.merchant_cash_paid_by_user_id !== initiator.agentUserId)
      ) {
        throw new HttpException(
          {
            success: false,
            error: 'MERCHANT_CASH_PAYMENT_REQUIRED',
            message: 'Confirm that you have paid the merchant in cash before requesting payment.',
          },
          HttpStatus.CONFLICT
        );
      }
      if (Number(order.total_amount) <= 0 || this.depositCalculationService.isDepositCollected(o)) {
        throw new HttpException(
          cashAtDeliveryOnlinePaymentNotAllowedError(),
          HttpStatus.BAD_REQUEST
        );
      }
      if (o.payment_status !== 'paid') {
        const received = await this.hasuraSystemService.executeQuery(
          `query CashDeliveryReceivedMobilePayments($orderNumber: String!) {
            mobile_payment_transactions(
              where: {
                payment_entity: { _eq: order }
                entity_id: { _eq: $orderNumber }
                status: { _in: ["processing", "success"] }
              }
              limit: 1
            ) { id status }
          }`,
          { orderNumber: String(order.order_number) }
        );
        if (!received || !Array.isArray(received.mobile_payment_transactions)) {
          throw new HttpException('Unable to check payment status', HttpStatus.SERVICE_UNAVAILABLE);
        }
        if (received.mobile_payment_transactions.length > 0) {
          throw new HttpException(
            {
              success: false,
              error: 'CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED',
              message: 'The customer already paid by Mobile Money. Do not collect another payment.',
            },
            HttpStatus.CONFLICT
          );
        }
      }
    }

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | undefined;
    if (paymentTiming !== 'pay_at_delivery') {
      throw new HttpException(
        'Order is not configured for pay at delivery',
        HttpStatus.BAD_REQUEST
      );
    }
    const allowedStatus =
      initiator.by === 'client' && cashDelivery
        ? CASH_DELIVERY_CLIENT_PAYMENT_STATUSES.includes(order.current_status)
        : order.current_status === 'out_for_delivery';
    if (!allowedStatus) {
      throw new HttpException(
        'Pay at delivery payment can only be initiated when order is out for delivery',
        HttpStatus.BAD_REQUEST
      );
    }

    if ((order as any).payment_status === 'paid') {
      return {
        success: true,
        message: 'Order is already paid',
      };
    }

    const requestedKey =
      initiator.by === 'client'
        ? DOORSTEP_CLIENT_KEY_PREFIX +
          (normalizeIdempotencyKey(initiator.idempotencyKey) || randomUUID())
        : undefined;
    const reuse = (existing: MobilePaymentTransaction) => {
      if (
        initiator.by === 'client' &&
        existing.description !== 'order ' + order.order_number + ' (pay at delivery)'
      ) {
        throw paymentError(HttpStatus.CONFLICT, 'PAYMENT_STATE_UNCERTAIN',
          'Another payment request is in progress for this order. Please try again in a minute.');
      }
      return {
        success: true,
        message: 'Payment request already in progress',
        result: 'already_pending' as const,
        phone_masked: maskPhone(existing.customer_phone),
        payment_transaction: {
          success: true,
          transaction_id: existing.transaction_id ?? null,
          message: 'Payment request already in progress',
          mode: 'mobile_money' as const,
        },
        database_transaction: {
          id: existing.id,
          reference: existing.reference,
          status: existing.status,
        },
      };
    };
    const existing =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    if (existing && (existing.status === 'pending' || existing.status === 'processing')) {
      return reuse(existing);
    }

    if (initiator.by === 'client' && cashDelivery) {
      const recent: any = await this.hasuraSystemService.executeQuery(
        `query CashDeliveryRecentPaymentAttempts($orderNumber: String!, $key: String!) {
          recent: mobile_payment_transactions(
            where: {
              payment_entity: { _eq: order }
              entity_id: { _eq: $orderNumber }
            }
            order_by: { created_at: desc }
            limit: 10
          ) { id status created_at }
          replay: mobile_payment_transactions(
            where: {
              payment_entity: { _eq: order }
              entity_id: { _eq: $orderNumber }
              idempotency_key: { _eq: $key }
            }
            limit: 1
          ) { id status }
        }`,
        { orderNumber: String(order.order_number), key: requestedKey }
      );
      if (!recent || !Array.isArray(recent.recent) || !Array.isArray(recent.replay)) {
        throw new HttpException('Unable to check payment status', HttpStatus.SERVICE_UNAVAILABLE);
      }
      if (recent.replay.length > 0) {
        throw paymentError(HttpStatus.CONFLICT, 'ORDER_NOT_READY_FOR_PAYMENT',
          'This payment request has already ended. Refresh the order and try again.');
      }
      const now = Date.now();
      const latest = recent.recent[0];
      if (latest) {
        const age = now - Date.parse(latest.created_at);
        if (!Number.isFinite(age) || age < DOORSTEP_CLIENT_COOLDOWN_SECONDS * 1000) {
          const wait = Number.isFinite(age)
            ? Math.max(1, Math.ceil((DOORSTEP_CLIENT_COOLDOWN_SECONDS * 1000 - age) / 1000))
            : DOORSTEP_CLIENT_COOLDOWN_SECONDS;
          throw paymentError(
            HttpStatus.TOO_MANY_REQUESTS,
            'RETRY_RATE_LIMITED',
            'Please wait a moment before sending another payment request. You can also pay the delivery agent in cash.',
            { retry_after_seconds: wait }
          );
        }
      }
      const inWindow = recent.recent.filter(
        (t: any) => now - Date.parse(t.created_at) < 10 * 60 * 1000
      );
      if (inWindow.length >= 5) {
        throw paymentError(HttpStatus.TOO_MANY_REQUESTS, 'RETRY_RATE_LIMITED',
          'Too many payment requests. Please try again later or pay the delivery agent in cash.');
      }
    }

    const phoneNumber =
      phoneNumberOverride?.trim() ||
      this.resolveOrderMobileMoneyPhone(order as any);
    if (!phoneNumber.trim()) {
      throw new HttpException(
        'Client phone number is required to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    const momo = await this.orderMomoContext(order);
    const provider = momo.provider;
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );

    const paymentAttemptReference = this.buildOrderPaymentAttemptReference(
      order.order_number
    );
    const chargeAmount = this.depositCalculationService.remainderPaymentAmount(
      order as any
    );

    // Deposit already covers the full total — skip MoMo and complete
    if (chargeAmount <= 0) {
      await this.finalizePayAtDeliveryPaymentAndComplete(order);
      return {
        success: true,
        message: 'Order covered by deposit; completed without further payment',
        amount_due: 0,
        deposit_amount: (order as any).deposit_amount ?? 0,
      };
    }

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phoneNumber,
        provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: chargeAmount,
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const txData = {
      ...(requestedKey ? { idempotency_key: requestedKey } : {}),
      reference: paymentAttemptReference,
      amount: chargeAmount,
      currency: order.currency,
      description: `order ${order.order_number} (pay at delivery)`,
      provider,
      payment_method: 'mobile_money',
      customer_phone: phoneNumber,
      ...(order.client.user.email
        ? { customer_email: order.client.user.email }
        : {}),
      account_id: account.id,
      transaction_type: 'PAYMENT' as const,
      payment_entity: 'order' as const,
      entity_id: order.order_number,
    };
    let tx: MobilePaymentTransaction;
    try {
      tx = await this.mobilePaymentsDatabaseService.createTransaction(txData);
    } catch (error) {
      if (!cashDelivery || !isUniqueViolation(error)) throw error;
      // The client and the agent raced: the unique pending index keeps one request.
      const live =
        await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
          order.order_number
        );
      if (live) return reuse(live);
      throw paymentError(HttpStatus.CONFLICT, 'PAYMENT_STATE_UNCERTAIN',
        'Unable to confirm the payment request. Refresh the order before trying again.');
    }

    if (cashDelivery) {
      const fresh = await this.getOrderDetails(order.id);
      const f = fresh as any;
      const statuses =
        initiator.by === 'client' ? CASH_DELIVERY_CLIENT_PAYMENT_STATUSES : ['out_for_delivery'];
      if (
        !fresh ||
        !isCashAtDeliveryOrder(fresh) ||
        fresh.assigned_agent_id !== order.assigned_agent_id ||
        f.payment_status === 'paid' ||
        f.cash_collected_at ||
        !statuses.includes(fresh.current_status)
      ) {
        await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
          status: 'cancelled',
          error_code: 'ORDER_NOT_PAYABLE',
        });
        await this.touchCashDeliveryOrder(order.id);
        throw paymentError(HttpStatus.CONFLICT, 'ORDER_NOT_PAYABLE',
          'This order can no longer be paid by Mobile Money.');
      }
    }

    const paymentRequest = {
      amount: chargeAmount,
      currency: order.currency,
      description: `Order ${order.order_number}`,
      customerPhone: phoneNumber,
      provider,
      itemCountry: momo.itemCountry ?? undefined,
      ownerCharge: 'MERCHANT' as const,
      transactionType: 'PAYMENT' as const,
      payment_entity: 'order' as const,
    };

    const paymentTransaction = await this.mobilePaymentsService.initiatePayment(
      paymentRequest,
      paymentAttemptReference,
      momo.payerUserId
    );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentTransaction.message,
        error_code: paymentTransaction.errorCode,
      });
      throw new HttpException(
        paymentTransaction.message || 'Failed to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentTransaction.transactionId,
      });
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          paymentAttemptReference
        );
      }
    }

    if (cashDelivery) await this.touchCashDeliveryOrder(order.id);
    return {
      success: true,
      message: 'Payment request initiated',
      result: 'sent' as const,
      phone_masked: maskPhone(phoneNumber),
      payment_transaction: {
        success: true,
        transaction_id: paymentTransaction.transactionId,
        message: paymentTransaction.message,
        mode: 'mobile_money' as const,
      },
      database_transaction: {
        id: tx.id,
        reference: tx.reference,
        status: tx.status,
      },
    };
  }

  private idsMatch(left: unknown, right: unknown): boolean {
    if (left == null || right == null) return false;
    return String(left) === String(right);
  }

  private userOwnsOrderAsClient(order: Orders, user: any): boolean {
    if (this.idsMatch(order.client?.user_id, user?.id)) return true;
    if (this.idsMatch((order.client as any)?.user?.id, user?.id)) return true;
    return this.idsMatch(order.client_id, user?.client?.id);
  }

  private assertJwtCanInitiatePayAtPickup(order: Orders, user: any): void {
    if (this.userOwnsOrderAsClient(order, user)) return;
    this.requireActivePersona(
      user,
      'business',
      'Only the store or customer can initiate pickup payment'
    );
    this.requireBusinessRecord(user);
    if (order.business.user_id !== user.id) {
      throw new HttpException(
        'You are not authorized to initiate payment for this order',
        HttpStatus.FORBIDDEN
      );
    }
  }

  private async loadOrderForPayAtPickup(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ): Promise<Orders> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (actor) {
      this.assertActorOwnsOrder(
        order,
        actor,
        'You are not authorized to initiate payment for this order'
      );
      return order;
    }
    this.assertJwtCanInitiatePayAtPickup(
      order,
      await this.hasuraUserService.getUser()
    );
    return order;
  }

  /**
   * Pay-at-pickup: client (or store fallback) triggers mobile payment when ready.
   */
  async initiatePayAtPickupPayment(
    orderId: string,
    phoneNumberOverride?: string,
    actor?: AuthorizedBusinessActor
  ) {
    const order = await this.loadOrderForPayAtPickup(orderId, actor);

    if (isCashAtPickupOrder(order as any)) {
      throw new HttpException(
        cashAtPickupOnlinePaymentNotAllowedError(),
        HttpStatus.BAD_REQUEST
      );
    }

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | 'pay_at_pickup'
      | undefined;
    if (paymentTiming !== 'pay_at_pickup') {
      throw new HttpException(
        'Order is not configured for pay at pickup',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.current_status !== 'ready_for_pickup') {
      throw new HttpException(
        'Pay at pickup payment can only be initiated when the order is ready for pickup',
        HttpStatus.BAD_REQUEST
      );
    }

    if ((order as any).payment_status === 'paid') {
      return {
        success: true,
        message: 'Order is already paid',
      };
    }

    const phoneNumber =
      phoneNumberOverride?.trim() ||
      this.resolveOrderMobileMoneyPhone(order as any);
    if (!phoneNumber.trim()) {
      throw new HttpException(
        'Client phone number is required to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    const existing =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    if (existing && (existing.status === 'pending' || existing.status === 'processing')) {
      await this.resetOrderPaymentFailure(orderId);
      return {
        success: true,
        message: 'Payment request already in progress',
        payment_transaction: {
          success: true,
          transaction_id: existing.transaction_id ?? null,
          message: 'Payment request already in progress',
          mode: 'mobile_money' as const,
        },
        database_transaction: {
          id: existing.id,
          reference: existing.reference,
          status: existing.status,
        },
      };
    }

    const momo = await this.orderMomoContext(order);
    const provider = momo.provider;
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );

    const paymentAttemptReference = this.buildOrderPaymentAttemptReference(
      order.order_number
    );
    const chargeAmount = this.depositCalculationService.remainderPaymentAmount(
      order as any
    );

    // Deposit already covers the full total — skip MoMo and complete
    if (chargeAmount <= 0) {
      await this.finalizePayAtDeliveryPaymentAndComplete(order);
      return {
        success: true,
        message: 'Order covered by deposit; completed without further payment',
        amount_due: 0,
        deposit_amount: (order as any).deposit_amount ?? 0,
      };
    }

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phoneNumber,
        provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: chargeAmount,
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const tx = await this.mobilePaymentsDatabaseService.createTransaction({
      reference: paymentAttemptReference,
      amount: chargeAmount,
      currency: order.currency,
      description: `order ${order.order_number} (pay at pickup)`,
      provider,
      payment_method: 'mobile_money',
      customer_phone: phoneNumber,
      ...(order.client.user.email
        ? { customer_email: order.client.user.email }
        : {}),
      account_id: account.id,
      transaction_type: 'PAYMENT',
      payment_entity: 'order' as const,
      entity_id: order.order_number,
    });

    const paymentRequest = {
      amount: chargeAmount,
      currency: order.currency,
      description: `Order ${order.order_number}`,
      customerPhone: phoneNumber,
      provider,
      itemCountry: momo.itemCountry ?? undefined,
      ownerCharge: 'MERCHANT' as const,
      transactionType: 'PAYMENT' as const,
      payment_entity: 'order' as const,
    };

    const paymentTransaction = await this.mobilePaymentsService.initiatePayment(
      paymentRequest,
      paymentAttemptReference,
      momo.payerUserId
    );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentTransaction.message,
        error_code: paymentTransaction.errorCode,
      });
      throw new HttpException(
        paymentTransaction.message || 'Failed to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentTransaction.transactionId,
      });
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          paymentAttemptReference
        );
      }
    }

    // Clear a prior failed payment_status so clients polling after a new push
    // do not immediately treat the order as failed again.
    await this.resetOrderPaymentFailure(orderId);

    return {
      success: true,
      message: 'Payment request initiated',
      payment_transaction: {
        success: true,
        transaction_id: paymentTransaction.transactionId,
        message: paymentTransaction.message,
        mode: 'mobile_money' as const,
      },
      database_transaction: {
        id: tx.id,
        reference: tx.reference,
        status: tx.status,
      },
    };
  }

  /**
   * Cooked-food MoMo: after merchant confirm, settle from wallet if funded,
   * otherwise push full-amount MoMo. When `allowPending` is set, may run before
   * status flips to confirmed so a provider failure never leaves the order
   * confirmed without a payment request or cancel timer.
   */
  private async initiateCookedFoodFullPaymentAfterConfirm(
    orderId: string,
    options?: { allowPending?: boolean }
  ): Promise<'wallet' | 'momo' | 'skipped'> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (!this.cookedFoodPickupFlow.isPayAfterMerchantConfirm(order as any)) {
      throw new HttpException(
        'Order is not configured for pay after merchant confirm',
        HttpStatus.BAD_REQUEST
      );
    }
    if ((order as any).payment_status === 'paid') return 'skipped';
    const statusOk =
      order.current_status === 'confirmed' ||
      (options?.allowPending === true && order.current_status === 'pending');
    if (!statusOk) {
      throw new HttpException(
        'Payment can only be requested after confirm',
        HttpStatus.BAD_REQUEST
      );
    }

    const chargeAmount = Number(order.total_amount) || 0;
    if (chargeAmount <= 0) {
      if (order.current_status === 'confirmed') {
        await this.finalizeCookedFoodPayAfterConfirm(order);
      }
      return 'skipped';
    }

    if (await this.trySettleCookedFoodPayAfterFromWallet(order, chargeAmount)) {
      return 'wallet';
    }

    await this.initiateCookedFoodMomoAfterConfirm(order, orderId);
    return 'momo';
  }

  /** Hold from client wallet when available balance covers the order total. */
  private async trySettleCookedFoodPayAfterFromWallet(
    order: Orders,
    chargeAmount: number
  ): Promise<boolean> {
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    if (Number(account.available_balance ?? 0) < chargeAmount) return false;
    // Hold + mark paid first; only then stamp wallet source so a failed hold
    // never leaves an unpaid order labeled as wallet-paid.
    await this.finalizeCookedFoodPayAfterConfirm(order);
    await this.markOrderPaidFromWallet(order.id);
    return true;
  }

  private async markOrderPaidFromWallet(orderId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation MarkOrderPaidFromWallet($id: uuid!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            payment_source: wallet
            payer_payment_rail: "wallet"
          }
        ) { id }
      }`,
      { id: orderId }
    );
  }

  /** Orders with a pay-after MoMo request currently being created (this instance). */
  private readonly payAfterMomoInFlight = new Set<string>();

  private async initiateCookedFoodMomoAfterConfirm(
    order: Orders,
    orderId: string
  ): Promise<void> {
    // Two quick taps (confirm + retry, double retry) must not send two MoMo prompts:
    // the pending-tx check below is read-then-write, so serialise per order.
    if (this.payAfterMomoInFlight.has(orderId)) return;
    this.payAfterMomoInFlight.add(orderId);
    try {
      await this.initiateCookedFoodMomoAfterConfirmOnce(order, orderId);
    } finally {
      this.payAfterMomoInFlight.delete(orderId);
    }
  }

  private async initiateCookedFoodMomoAfterConfirmOnce(
    order: Orders,
    orderId: string
  ): Promise<void> {
    const phoneNumber = this.resolveOrderMobileMoneyPhone(order as any);
    if (!phoneNumber.trim()) {
      throw new HttpException(
        'Client phone number is required to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    const existing =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    if (existing && (existing.status === 'pending' || existing.status === 'processing')) return;

    const momo = await this.orderMomoContext(order);
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    const paymentAttemptReference = this.buildOrderPaymentAttemptReference(
      order.order_number
    );
    const chargeAmount = Number(order.total_amount) || 0;

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phoneNumber,
        provider: momo.provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: chargeAmount,
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const tx = await this.mobilePaymentsDatabaseService.createTransaction({
      reference: paymentAttemptReference,
      amount: chargeAmount,
      currency: order.currency,
      description: `order ${order.order_number} (after confirm)`,
      provider: momo.provider,
      payment_method: 'mobile_money',
      customer_phone: phoneNumber,
      ...(order.client.user.email
        ? { customer_email: order.client.user.email }
        : {}),
      account_id: account.id,
      transaction_type: 'PAYMENT',
      payment_entity: 'order' as const,
      entity_id: order.order_number,
    });

    const paymentTransaction = await this.mobilePaymentsService.initiatePayment(
      {
        amount: chargeAmount,
        currency: order.currency,
        description: `Order ${order.order_number}`,
        customerPhone: phoneNumber,
        provider: momo.provider,
        itemCountry: momo.itemCountry ?? undefined,
        ownerCharge: 'MERCHANT' as const,
        transactionType: 'PAYMENT' as const,
      },
      paymentAttemptReference,
      momo.payerUserId
    );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentTransaction.message,
        error_code: paymentTransaction.errorCode,
      });
      throw new HttpException(
        paymentTransaction.message || 'Failed to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }
    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentTransaction.transactionId,
      });
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          paymentAttemptReference
        );
      }
    }
    await this.resetOrderPaymentFailure(orderId);
  }

  /**
   * Client marks a store-pickup order complete (no PIN). Settles paid/authorized
   * orders, or requests MoMo remainder for classic pay-at-pickup.
   */
  async completeClientPickup(orderId: string) {
    const user = await this.hasuraUserService.getUser();
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (!this.userOwnsOrderAsClient(order, user)) {
      throw new HttpException(
        'Unauthorized to complete this order',
        HttpStatus.FORBIDDEN
      );
    }
    if ((order as any).fulfillment_method !== 'pickup') {
      throw new HttpException(
        'Only store pickup orders can be completed this way',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.current_status !== 'ready_for_pickup') {
      throw new HttpException(
        `Cannot complete pickup for order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (isCashAtPickupOrder(order as any)) {
      throw new HttpException(
        cashAtPickupOnlinePaymentNotAllowedError(),
        HttpStatus.BAD_REQUEST
      );
    }

    const paymentStatus = (order as any).payment_status;
    const paymentTiming = (order as any).payment_timing;
    const paidOrAuthorized =
      paymentStatus === 'paid' || paymentStatus === 'authorized';

    if (paidOrAuthorized) {
      await this.settleAuthorizedPickup(
        order,
        'Order completed by client after store pickup'
      );
      return {
        success: true,
        order: await this.getActionOrderWithoutAgentDetails(orderId),
        message: 'Order completed',
      };
    }

    // Pay-after-confirm is full MoMo hold, not classic PAP remainder.
    if (
      paymentTiming === 'pay_at_pickup' &&
      !(order as any).pay_after_merchant_confirm
    ) {
      return this.initiatePayAtPickupPayment(orderId);
    }

    throw new HttpException(
      'Order payment must be authorized or paid before completing pickup',
      HttpStatus.PAYMENT_REQUIRED
    );
  }

  /**
   * Diaspora pickup recipient tapped Complete on WhatsApp. Same settlement as
   * the paying client's Complete, without a user account.
   */
  async completeDiasporaRecipientPickup(orderId: string) {
    const order = await this.getOrderDetails(orderId);
    if (!order) return 'not_allowed' as const;
    if (order.current_status === 'complete') return 'already_complete' as const;
    if (!canRecipientCompletePickup(order)) return 'not_allowed' as const;
    await this.settleAuthorizedPickup(
      order,
      'Order completed by recipient on WhatsApp'
    );
    return 'completed' as const;
  }

  private async settleAuthorizedPickup(order: Orders, history: string): Promise<void> {
    await this.captureStripeAuthorizedOrderIfNeeded(order);
    await this.processOrderPayment(order.id);
    await this.processOrderDeliveryPayment(order.id);
    await this.completeOrderWithSideEffects(order, history);
  }

  /** MoMo pay-after-confirm success: hold funds, then prepare once confirmed. */
  private async finalizeCookedFoodPayAfterConfirm(
    order: Orders
  ): Promise<void> {
    const fresh = (await this.getOrderDetails(order.id)) ?? order;
    const status = fresh.current_status;
    const alreadyPaid = (fresh as any).payment_status === 'paid';

    // Idempotent: payment callback and confirm path may both arrive here.
    if (
      alreadyPaid &&
      (status === 'preparing' ||
        status === 'ready_for_pickup' ||
        status === 'complete')
    ) {
      return;
    }

    if (!alreadyPaid) {
      const account = await this.hasuraSystemService.getAccount(
        order.client.user_id,
        order.currency
      );
      await this.finalizeClientOrderPayment(order, account.id, {
        skipOrderPlacedNotifications: true,
      });
    } else {
      // Paid earlier without a successful hold (e.g. legacy silent hold fail).
      await this.ensureClientOrderHolds(fresh);
    }

    await this.enterCookedFoodPreparingAfterPayment(order.id);
  }

  /** Wallet holds for an order already marked paid (idempotent if hold exists). */
  private async ensureClientOrderHolds(order: Orders): Promise<void> {
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    const { itemAmount, deliveryAmount } = this.clientLedgerPortions(order);
    await this.placeMissingClientHolds(
      order,
      account.id,
      itemAmount,
      deliveryAmount
    );
    const orderHold = await this.getOrCreateOrderHold(order.id);
    await this.updateOrderHold(orderHold.id, {
      client_hold_amount: itemAmount,
      delivery_fees: deliveryAmount,
    });
  }

  private async placeMissingClientHolds(
    order: Orders,
    accountId: string,
    itemAmount: number,
    deliveryAmount: number
  ): Promise<void> {
    const needed = Number((itemAmount + deliveryAmount).toFixed(2));
    if (needed <= 0) return;
    const held = await this.sumHoldAmountForOrder(accountId, order.id);
    const missing = Number((needed - held).toFixed(2));
    if (missing <= 0) return;
    await this.requireSuccessfulHold({
      accountId,
      amount: missing,
      memo: `Hold for order ${order.order_number}`,
      referenceId: order.id,
      idempotencyKey: `hold:${order.id}:${accountId}`,
    });
  }

  /**
   * Payment finalize lost the CAS to a concurrent cancel: release whatever is still held
   * for this order (net of releases the cancel path already made) and zero the order hold.
   */
  private async releaseNetOrderHoldAfterLostPaidCas(
    order: Orders,
    accountId: string
  ): Promise<void> {
    this.logger.warn(
      `Order ${order.order_number} left its live state while payment was finalizing; releasing hold`
    );
    const held = await this.sumHoldAmountForOrder(accountId, order.id);
    const released = await this.sumHoldAmountForOrder(
      accountId,
      order.id,
      'release'
    );
    const net = Number((held - released).toFixed(2));
    if (net > 0) {
      const result = await this.accountsService.registerTransaction({
        accountId,
        amount: net,
        transactionType: 'release',
        memo: `Hold released for order ${order.order_number} (cancelled during payment)`,
        referenceId: order.id,
        idempotencyKey: this.unpaidHoldReleaseKey(order.id),
      });
      if (!result?.success) {
        throw new HttpException(
          result?.error || 'Failed to release hold for cancelled order',
          HttpStatus.CONFLICT
        );
      }
    }
    try {
      const orderHold = await this.getOrCreateOrderHold(order.id);
      await this.updateOrderHold(orderHold.id, {
        client_hold_amount: 0,
        delivery_fees: 0,
        status: 'cancelled',
      });
    } catch (error: any) {
      this.logger.warn(
        `Could not zero order hold for ${order.id}: ${error?.message}`
      );
    }
  }

  private async sumHoldAmountForOrder(
    accountId: string,
    orderId: string,
    transactionType: 'hold' | 'release' = 'hold'
  ): Promise<number> {
    const result = await this.hasuraSystemService.executeQuery(
      `
      query SumOrderHolds($accountId: uuid!, $orderId: uuid!, $transactionType: transaction_type_enum!) {
        account_transactions(
          where: {
            account_id: { _eq: $accountId }
            reference_id: { _eq: $orderId }
            transaction_type: { _eq: $transactionType }
          }
        ) { amount }
      }
    `,
      { accountId, orderId, transactionType }
    );
    const rows = result?.account_transactions ?? [];
    return rows.reduce(
      (sum: number, row: { amount?: number }) => sum + Number(row.amount || 0),
      0
    );
  }

  /** Confirmed + paid pay-after: start prep clock and schedule auto-ready. */
  private async enterCookedFoodPreparingAfterPayment(
    orderId: string
  ): Promise<void> {
    const afterPay = await this.getOrderDetails(orderId);
    if (!afterPay) return;
    // Fast MoMo callback can beat merchant confirm. Hold funds while still
    // pending, but do not enter preparing — confirm would then 409.
    if (afterPay.current_status === 'pending') return;
    if (afterPay.current_status !== 'confirmed') return;
    // Auto-prepare / auto-mark-ready are kitchen behaviours: keyed on the cooked
    // line snapshots, not on pay_after_merchant_confirm.
    if (shouldClearEatInForTakeOut(afterPay as any)) {
      await this.cookedFoodPickupFlow.clearEatIn(orderId);
    }
    if (!isCookedFoodOrderSnapshot(afterPay as any)) {
      // Non-cooked goods stay `confirmed` after payment; the merchant marks ready.
      // Start the (WhatsApp) mark-ready reminder clock now that the order is paid.
      void this.orderMarkReadyService.scheduleAfterConfirm({
        id: orderId,
        business_id: (afterPay as any).business_id,
        fulfillment_method: (afterPay as any).fulfillment_method,
        fulfillment_timing: (afterPay as any).fulfillment_timing,
        delivery_time_windows: (afterPay as any).delivery_time_windows,
      });
      return;
    }

    await this.orderStatusService.updateOrderStatus(orderId, 'preparing', {
      viaSystem: true,
    });
    await this.cookedFoodPickupFlow.clearPromisedReady(orderId);
    await this.fulfillmentPromiseService.persistForOrder(orderId);
    const readySeconds = this.cookedFoodPickupFlow.readySecondsFromEstimatedPrep(
      afterPay as any
    );
    await this.cookedFoodPickupFlow.scheduleAutoMarkReady(
      orderId,
      readySeconds
    );
  }

  /**
   * Client: retry MoMo for pay-after-confirm cooked food, or pay-now pending_payment.
   * Mobile money: new MM transaction. Stripe: new Checkout session or PaymentIntent.
   */
  async retryOrderPayment(
    orderId: string,
    options?: RetryOrderPaymentOptions
  ) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'client',
      'Only clients can retry an order payment'
    );

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.client?.user_id !== user.id) {
      throw new HttpException(
        'Unauthorized to retry payment for this order',
        HttpStatus.FORBIDDEN
      );
    }

    if (isCashAtPickupOrder(order as any)) {
      throw new HttpException(
        cashAtPickupOnlinePaymentNotAllowedError(),
        HttpStatus.BAD_REQUEST
      );
    }

    if ((order as any).payment_status === 'paid') {
      return { success: true, message: 'Order is already paid', result: 'paid' as const };
    }

    if ((order as any).pay_after_merchant_confirm === true) {
      if (order.current_status === 'confirmed') {
        return this.retryPayAfterConfirmMomo(order, options ?? {});
      }
      if (
        this.isTerminalOrderStatus(order.current_status) ||
        this.isTerminalOrderForPaymentFinalize(order as any)
      ) {
        throw paymentError(
          HttpStatus.CONFLICT,
          'ORDER_NOT_PAYABLE',
          'This order can no longer be paid.'
        );
      }
      if (order.current_status === 'pending') {
        throw paymentError(
          HttpStatus.BAD_REQUEST,
          'ORDER_NOT_CONFIRMED',
          'Payment can only be requested after the merchant confirms the order.'
        );
      }
    }

    if (isPayAfterAgentAssignedOrder(order as any)) {
      if (
        this.isTerminalOrderStatus(order.current_status) ||
        this.isTerminalOrderForPaymentFinalize(order as any)
      ) {
        throw paymentError(
          HttpStatus.CONFLICT,
          'ORDER_NOT_PAYABLE',
          'This order can no longer be paid.'
        );
      }
      if (
        order.current_status === 'assigned_to_agent' &&
        order.assigned_agent_id &&
        (order as any).payment_requested_at
      ) {
        return this.retryPayAfterConfirmMomo(order, options ?? {});
      }
      throw paymentError(
        HttpStatus.BAD_REQUEST,
        'ORDER_NOT_READY_FOR_PAYMENT',
        'Payment will be requested once a delivery agent accepts your order.'
      );
    }

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | undefined;
    if (paymentTiming !== 'pay_now') {
      throw new HttpException(
        'Payment retry is only available for pay-now orders',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.current_status !== 'pending_payment') {
      throw new HttpException(
        'Payment retry is only available when order is pending payment',
        HttpStatus.BAD_REQUEST
      );
    }

    if ((order as any).payment_source === 'credit_card') {
      return this.retryStripeOrderPayment(order, options);
    }

    return this.retryMobileMoneyOrderPayment(order, orderId, options?.phoneNumber);
  }

  // ---------------------------------------------------------------------------
  // #545 pay-at-confirm retry: resend / change number, supersede, idempotency.
  // ---------------------------------------------------------------------------

  private orderMomoResendMinAgeSeconds(): number {
    return resendMinAgeSeconds(process.env.ORDER_MOMO_RESEND_MIN_AGE_SECONDS);
  }

  /** Deadline of the existing unpaid-cancellation window; null when no anchor is recorded. */
  private async resolvePayAfterRetryDeadline(
    order: Orders
  ): Promise<number | null> {
    if (isPayAfterAgentAssignedOrder(order as any)) {
      const requested = Date.parse(
        String((order as any).payment_requested_at ?? '')
      );
      const minutes = await this.resolvePayAfterAgentWindowMinutes();
      return Number.isFinite(requested) ? requested + minutes * 60_000 : null;
    }
    const data = await this.hasuraSystemService.executeQuery<{
      order_status_history?: Array<{ created_at: string }>;
    }>(
      `query PayAfterRetryConfirmedAt($id: uuid!) {
        order_status_history(
          where: { order_id: { _eq: $id }, status: { _eq: confirmed } }
          order_by: { created_at: desc }
          limit: 1
        ) { created_at }
      }`,
      { id: order.id }
    );
    const confirmed = Date.parse(
      String(data?.order_status_history?.[0]?.created_at ?? '')
    );
    if (!Number.isFinite(confirmed)) return null;
    const seconds = this.cookedFoodPickupFlow.unpaidCancelSeconds({
      stockTrackedGoods: !isCookedFoodOrderSnapshot(order as any),
    });
    return confirmed + seconds * 1000;
  }

  private assertPayAfterRetryBeforeDeadline(
    deadline: number | null | undefined
  ): void {
    if (deadline != null && Date.now() >= deadline) {
      throw paymentError(
        HttpStatus.CONFLICT,
        'PAYMENT_WINDOW_EXPIRED',
        'The payment window for this order has ended.'
      );
    }
  }

  /**
   * Client retry for a confirmed pay-after-confirm MoMo order. Never sends a second
   * live prompt blind: the old pending attempt is checked with the provider first and
   * only replaced when it is older than the resend age or the phone changed (D1/D2).
   * A late approval of the replaced prompt is handled by
   * handleLateSuccessOnSupersededOrderTx (wallet credit, first success wins).
   */
  private async retryPayAfterConfirmMomo(
    order: Orders,
    options: RetryOrderPaymentOptions
  ): Promise<PayAfterRetryResponse> {
    const paymentStatus = String(
      (order as any).payment_status ?? ''
    ).toLowerCase();
    if (paymentStatus === 'authorized') {
      return this.payAfterRetryResponse('paid', {
        message: 'Payment received.',
      });
    }
    const deadline = await this.resolvePayAfterRetryDeadline(order);
    this.assertPayAfterRetryBeforeDeadline(deadline);
    const momo = await this.orderMomoContext(order);
    // Validate everything before any side effect.
    const newPhone = options.phoneNumber?.trim()
      ? requireValidRetryPhone(options.phoneNumber, momo.itemCountry)
      : null;
    const key = normalizeIdempotencyKey(options.idempotencyKey);
    const currentPhone = this.resolveOrderMobileMoneyPhone(order as any);
    const phone = newPhone ?? currentPhone;
    if (key) {
      // F4 compares the body: only an explicit phone_number can differ.
      const replay = await this.replayIdempotentPayAfterRetry(order, key, newPhone ?? '');
      if (replay) return replay;
    }

    if (!phone.trim()) {
      throw new HttpException(
        'Phone number is required to retry payment',
        HttpStatus.BAD_REQUEST
      );
    }
    // D3: the order's payer phone is only rewritten when it actually differs.
    const persistPhone = !!newPhone && !samePhone(newPhone, currentPhone);

    const existing =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    // QA F1: "changed" means different from the live attempt's number. order.payer_phone
    // is only updated after a send succeeds, so comparing against it let two parallel
    // identical changes both supersede (two prompts to one number).
    const baselinePhone = existing?.customer_phone || currentPhone;
    const phoneChanged = !!newPhone && !samePhone(newPhone, baselinePhone);
    let superseded: MobilePaymentTransaction | null = null;
    if (existing) {
      // Processing means the wallet may already be credited. Never poll/supersede
      // that row or send another prompt when the provider still looks pending.
      if (existing.status === 'processing') {
        return this.payAfterInFlightResponse(existing);
      }
      const early = await this.resolvePendingPayAfterAttempt(
        order,
        existing,
        phone,
        phoneChanged
      );
      if (early) return early;
      await this.assertPayAfterRetryRateLimit(order, phone);
      this.assertPayAfterRetryBeforeDeadline(deadline);
      if (existing.status === 'pending') {
        const raced = await this.supersedePendingOrderPaymentTx(
          order,
          existing,
          phoneChanged ? 'phone_changed' : 'resend_after_min_age',
          key
        );
        if (raced) return raced;
        superseded = existing;
      }
    } else {
      // QA F2: a success callback claims the row (pending -> processing -> success) before
      // the order is finalized; in that window there is no pending attempt but the order is
      // being paid. Never send a new prompt (or spend the just-credited wallet) then.
      // Also block if row is still processing (crash recovery in flight).
      const settled = await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
        order.order_number,
        'success'
      );
      if (settled.length > 0) {
        return this.payAfterRetryResponse('paid', {
          message: 'Payment received.',
          tx: settled[0],
        });
      }
      const inflight = await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
        order.order_number,
        'processing'
      );
      if (inflight.length > 0) {
        return this.payAfterInFlightResponse(inflight[0]);
      }
      this.assertPayAfterRetryBeforeDeadline(deadline);
      const chargeAmount = Number(order.total_amount) || 0;
      if (chargeAmount <= 0) {
        if (isPayAfterAgentAssignedOrder(order as any)) {
          const account = await this.hasuraSystemService.getAccount(
            order.client.user_id,
            order.currency
          );
          await this.finalizePayAfterAgentAssignedPayment(order, account.id);
        } else {
          await this.finalizeCookedFoodPayAfterConfirm(order);
        }
        return this.payAfterRetryResponse('paid', {
          rail: 'wallet',
          message: 'Nothing to pay for this order.',
        });
      }
      if (
        isPayAfterAgentAssignedOrder(order as any)
          ? await this.trySettlePayAfterAgentAssignedFromWallet(order, chargeAmount)
          : await this.trySettleCookedFoodPayAfterFromWallet(order, chargeAmount)
      ) {
        return this.payAfterRetryResponse('wallet', {
          rail: 'wallet',
          message: 'Paid from your Rendasua wallet.',
        });
      }
      await this.assertPayAfterRetryRateLimit(order, phone);
    }

    return this.sendPayAfterRetryRequest(order, {
      phone,
      phoneChanged: persistPhone,
      key,
      superseded,
      savePhone: options.savePhone === true,
      deadline,
    });
  }

  private payAfterInFlightResponse(
    tx: MobilePaymentTransaction
  ): PayAfterRetryResponse {
    return this.payAfterRetryResponse('sent', {
      message: 'Payment already in progress.',
      tx,
    });
  }

  private payAfterRetryResponse(
    result: PayAfterRetryResult,
    fields: {
      rail?: 'mobile_money' | 'wallet';
      message: string;
      phone?: string | null;
      tx?: MobilePaymentTransaction | null;
      superseded?: MobilePaymentTransaction | null;
      retryAfterSeconds?: number;
      idempotentReplay?: boolean;
    }
  ): PayAfterRetryResponse {
    const tx = fields.tx ?? null;
    return {
      success: true,
      payment_rail: fields.rail ?? 'mobile_money',
      result,
      message: fields.message,
      phone_masked: maskPhone(fields.phone ?? tx?.customer_phone ?? null),
      superseded_transaction_id: fields.superseded?.id ?? null,
      payment_transaction: tx
        ? { id: tx.id, reference: tx.reference, status: tx.status }
        : null,
      prompt_expires_at:
        tx && tx.status === 'pending' ? promptExpiresAt(tx.created_at) : null,
      ...(fields.retryAfterSeconds !== undefined
        ? { retry_after_seconds: fields.retryAfterSeconds }
        : {}),
      ...(fields.idempotentReplay ? { idempotent_replay: true } : {}),
      pay_by: null,
    };
  }

  /** Same Idempotency-Key within 10 minutes: answer from the stored attempt, send nothing. */
  private async replayIdempotentPayAfterRetry(
    order: Orders,
    key: string,
    requestedPhone = ''
  ): Promise<PayAfterRetryResponse | null> {
    const since = new Date(
      Date.now() - ORDER_MOMO_IDEMPOTENCY_WINDOW_SECONDS * 1000
    ).toISOString();
    const tx =
      await this.mobilePaymentsDatabaseService.getOrderTransactionByIdempotencyKey(
        order.order_number,
        key,
        since
      );
    if (!tx) return null;
    // QA F4: a key names one request; reusing it for another number is a client bug.
    if (
      requestedPhone.trim() &&
      tx.customer_phone &&
      !samePhone(requestedPhone, tx.customer_phone)
    ) {
      throw paymentError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different payment request.'
      );
    }
    if (tx.status === 'failed') {
      throw paymentError(
        HttpStatus.BAD_REQUEST,
        'PROVIDER_REJECTED',
        tx.error_message || 'The payment provider rejected the request.',
        { idempotent_replay: true }
      );
    }
    if (tx.status === 'processing') {
      return this.payAfterRetryResponse('sent', {
        message: 'Payment request in progress. Approve it on your phone.',
        tx,
        idempotentReplay: true,
      });
    }
    if (tx.status === 'success') {
      return this.payAfterRetryResponse('paid', {
        message: 'Payment received.',
        tx,
        idempotentReplay: true,
      });
    }
    if (tx.status === 'cancelled' && tx.superseded_reason === 'send_outcome_unknown') {
      throw this.paymentStateUncertain();
    }
    if (tx.status === 'cancelled' && tx.error_code === 'ORDER_SETTLED_BEFORE_SEND') {
      const fresh = await this.getOrderDetails(order.id);
      if ((fresh as any)?.payment_status === 'paid') {
        return this.payAfterRetryResponse('paid', {
          message: 'Payment received.',
          idempotentReplay: true,
        });
      }
      throw paymentError(
        HttpStatus.CONFLICT,
        'ORDER_NOT_PAYABLE',
        'This order can no longer be paid.'
      );
    }
    const previous =
      await this.mobilePaymentsDatabaseService.getTransactionSupersededBy(tx.id);
    const masked = maskPhone(tx.customer_phone);
    return this.payAfterRetryResponse(previous ? 'resent' : 'sent', {
      message: `Payment request sent to ${masked ?? 'your phone'}. Approve it on your phone.`,
      tx,
      superseded: previous,
      idempotentReplay: true,
    });
  }

  /**
   * Old attempt still pending in our DB: ask the provider before doing anything.
   * Returns a response to send now, or null to continue (old attempt failed, or it
   * must be superseded; existing.status tells which).
   */
  private async resolvePendingPayAfterAttempt(
    order: Orders,
    existing: MobilePaymentTransaction,
    phone: string,
    phoneChanged: boolean
  ): Promise<PayAfterRetryResponse | null> {
    const age = ageSeconds(existing.created_at);
    if (!existing.transaction_id && age >= ORDER_MOMO_PROMPT_LIFETIME_SECONDS) {
      // Never reached the provider (or we lost its id) and older than any live prompt:
      // nothing to ask the provider about; supersede it.
      return null;
    }
    let live: MobileTransactionStatus;
    try {
      live = await this.mobilePaymentsService.checkTransactionStatus(
        existing.transaction_id || existing.reference,
        existing.provider,
        existing.customer_phone ?? undefined
      );
    } catch (error: any) {
      this.logger.warn(
        `Provider status check failed for ${existing.id} during retry: ${error?.message ?? error}`
      );
      throw this.paymentStateUncertain();
    }

    if (live.status === 'success') {
      await this.replayProviderSuccess(existing, live);
      return this.payAfterRetryResponse('paid', {
        message: 'Your earlier payment request was approved. Payment received.',
        tx: { ...existing, status: 'success' },
      });
    }
    if (live.status === 'failed' || live.status === 'cancelled') {
      return this.markPayAfterAttemptTerminal(existing, live.message);
    }
    if (live.status !== 'pending') throw this.paymentStateUncertain();

    const minAge = this.orderMomoResendMinAgeSeconds();
    if (decideOnPendingTx({ ageSeconds: age, phoneChanged, minAgeSeconds: minAge }) === 'already_pending') {
      const retryAfter = Math.max(1, Math.ceil(minAge - age));
      const masked = maskPhone(existing.customer_phone || phone);
      return this.payAfterRetryResponse('already_pending', {
        message: `A payment request was sent to ${masked ?? 'your phone'} moments ago. Approve it on your phone, or try again in ${retryAfter} seconds.`,
        tx: existing,
        retryAfterSeconds: retryAfter,
      });
    }
    return null;
  }

  /**
   * Poll said the attempt was dead. Only the request that wins pending → failed
   * may send a new prompt. A SUCCESS callback can land first; ignoring a lost
   * compare-and-set used to charge the phone again.
   */
  private async markPayAfterAttemptTerminal(
    existing: MobilePaymentTransaction,
    providerMessage?: string
  ): Promise<PayAfterRetryResponse | null> {
    const moved = await this.casPayAfterAttemptFailed(existing.id, providerMessage);
    if (!moved) return this.payAfterTerminalRaceLost(existing.id);
    existing.status = 'failed';
    existing.error_code = PROVIDER_TERMINAL_ON_RETRY;
    return null;
  }

  private async casPayAfterAttemptFailed(
    transactionId: string,
    providerMessage?: string
  ): Promise<boolean> {
    return this.mobilePaymentsDatabaseService.updateTransactionIfStatus(
      transactionId,
      'pending',
      {
        status: 'failed',
        error_code: PROVIDER_TERMINAL_ON_RETRY,
        error_message: providerMessage || 'Provider reported the request as failed',
      }
    );
  }

  private async payAfterTerminalRaceLost(
    transactionId: string
  ): Promise<PayAfterRetryResponse> {
    const current = await this.mobilePaymentsDatabaseService.getTransactionById(
      transactionId
    );
    if (current?.status === 'success') {
      return this.payAfterRetryResponse('paid', {
        message: 'Your earlier payment request was approved. Payment received.',
        tx: current,
      });
    }
    throw this.paymentStateUncertain();
  }

  private paymentStateUncertain(): HttpException {
    return paymentError(
      HttpStatus.CONFLICT,
      'PAYMENT_STATE_UNCERTAIN',
      'We could not confirm the status of your last payment request. Please try again in a minute.'
    );
  }

  private resolveCallbackProcessor(): any | null {
    try {
      return (
        this.moduleRef?.get('MobilePaymentCallbackProcessor', { strict: false }) ??
        null
      );
    } catch {
      return null;
    }
  }

  /** Provider already says SUCCESS for the old attempt: run the normal callback path. */
  private async replayProviderSuccess(
    tx: MobilePaymentTransaction,
    live: MobileTransactionStatus
  ): Promise<void> {
    const processor = this.resolveCallbackProcessor();
    if (!processor) throw this.paymentStateUncertain();
    if (tx.provider === 'mypvit') {
      await processor.processMypvitCallback(
        buildMypvitReplayDto(
          tx,
          live,
          this.mobilePaymentsService.nationalCustomerIdForMypvit(tx.customer_phone)
        )
      );
      return;
    }
    if (tx.provider === 'freemopay') {
      await processor.processFreemopayCallback(buildFreemopayReplayDto(tx, live));
      return;
    }
    throw this.paymentStateUncertain();
  }

  /** D2: at most 5 new retry requests per order per 10 minutes. */
  private async assertPayAfterRetryRateLimit(
    order: Orders,
    phone: string
  ): Promise<void> {
    await this.assertPerOrderRetryLimit(order);
    await this.assertCrossOrderRetryCaps(order, phone);
  }

  /** QA F3: per target number (min gap + hourly cap) and per payer user caps. */
  private async assertCrossOrderRetryCaps(order: Orders, phone: string): Promise<void> {
    const since = new Date(
      Date.now() - ORDER_MOMO_CAP_WINDOW_SECONDS * 1000
    ).toISOString();
    const variants = phoneVariants(phone);
    if (variants.length > 0) {
      const target = await this.mobilePaymentsDatabaseService.summarizeRetryAttemptsSince({
        sinceIso: since,
        descriptionMarker: PAY_AFTER_RETRY_DESCRIPTION_MARKER,
        phones: variants,
      });
      const gap = target.latestAt ? ageSeconds(target.latestAt) : Infinity;
      if (gap < ORDER_MOMO_TARGET_MIN_GAP_SECONDS) {
        const retryAfter = Math.max(1, Math.ceil(ORDER_MOMO_TARGET_MIN_GAP_SECONDS - gap));
        throw paymentError(
          HttpStatus.TOO_MANY_REQUESTS,
          'RETRY_RATE_LIMITED',
          `A payment request was just sent to this number. Please try again in ${retryAfter} seconds.`,
          { retry_after_seconds: retryAfter, scope: 'number' }
        );
      }
      if (target.count >= ORDER_MOMO_TARGET_LIMIT) {
        throw paymentError(
          HttpStatus.TOO_MANY_REQUESTS,
          'RETRY_RATE_LIMITED',
          'Too many payment requests to this number. Please try again later.',
          { scope: 'number' }
        );
      }
    }
    const userId = order.client?.user_id;
    if (!userId) return;
    const user = await this.mobilePaymentsDatabaseService.summarizeRetryAttemptsSince({
      sinceIso: since,
      descriptionMarker: PAY_AFTER_RETRY_DESCRIPTION_MARKER,
      userId,
    });
    if (user.count >= ORDER_MOMO_USER_LIMIT) {
      throw paymentError(
        HttpStatus.TOO_MANY_REQUESTS,
        'RETRY_RATE_LIMITED',
        'Too many payment requests. Please try again later.',
        { scope: 'user' }
      );
    }
  }

  private async assertPerOrderRetryLimit(order: Orders): Promise<void> {
    const since = new Date(
      Date.now() - ORDER_MOMO_RETRY_WINDOW_SECONDS * 1000
    ).toISOString();
    const count =
      await this.mobilePaymentsDatabaseService.countOrderRetryAttemptsSince(
        order.order_number,
        since,
        PAY_AFTER_RETRY_DESCRIPTION_MARKER
      );
    if (count >= ORDER_MOMO_RETRY_LIMIT) {
      throw paymentError(
        HttpStatus.TOO_MANY_REQUESTS,
        'RETRY_RATE_LIMITED',
        'Too many payment requests for this order. Please wait a few minutes and try again.'
      );
    }
  }

  /**
   * CAS the old attempt pending -> cancelled (SUPERSEDED_BY_RETRY) before creating the
   * new one. Returns a response when another request won the race, else null.
   */
  private async supersedePendingOrderPaymentTx(
    order: Orders,
    existing: MobilePaymentTransaction,
    reason: 'phone_changed' | 'resend_after_min_age',
    key: string | null
  ): Promise<PayAfterRetryResponse | null> {
    const moved = await this.mobilePaymentsDatabaseService.updateTransactionIfStatus(
      existing.id,
      'pending',
      {
        status: 'cancelled',
        error_code: SUPERSEDED_BY_RETRY,
        error_message: `Superseded by client retry (${reason})`,
        superseded_reason: reason,
        superseded_at: new Date().toISOString(),
      }
    );
    if (!moved) return this.respondToConcurrentRetry(order, key);
    existing.status = 'cancelled';
    // Best effort: MyPVit can cancel; Freemopay cancel is a documented no-op.
    if (existing.transaction_id) {
      void this.mobilePaymentsService
        .cancelTransaction(existing.transaction_id, existing.provider)
        .catch(() => undefined);
    }
    return null;
  }

  /** Lost a CAS / unique index race: report what the winner left behind. */
  private async respondToConcurrentRetry(
    order: Orders,
    key: string | null
  ): Promise<PayAfterRetryResponse> {
    if (key) {
      const replay = await this.replayIdempotentPayAfterRetry(order, key);
      if (replay) return replay;
    }
    const pending =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    if (pending) {
      const masked = maskPhone(pending.customer_phone);
      return this.payAfterRetryResponse('already_pending', {
        message: `A payment request was just sent to ${masked ?? 'your phone'}. Approve it on your phone.`,
        tx: pending,
      });
    }
    const fresh = await this.getOrderDetails(order.id);
    if ((fresh as any)?.payment_status === 'paid') {
      return this.payAfterRetryResponse('paid', { message: 'Payment received.' });
    }
    throw this.paymentStateUncertain();
  }

  private async sendPayAfterRetryRequest(
    order: Orders,
    params: {
      phone: string;
      phoneChanged: boolean;
      key: string | null;
      superseded: MobilePaymentTransaction | null;
      savePhone: boolean;
      deadline?: number | null;
    }
  ): Promise<PayAfterRetryResponse> {
    // Fast path on this instance; the unique pending index is the real guard.
    if (this.payAfterMomoInFlight.has(order.id)) {
      return this.respondToConcurrentRetry(order, params.key);
    }
    this.payAfterMomoInFlight.add(order.id);
    try {
      return await this.sendPayAfterRetryRequestOnce(order, params);
    } finally {
      this.payAfterMomoInFlight.delete(order.id);
    }
  }

  private async sendPayAfterRetryRequestOnce(
    order: Orders,
    params: {
      phone: string;
      phoneChanged: boolean;
      key: string | null;
      superseded: MobilePaymentTransaction | null;
      savePhone: boolean;
      deadline?: number | null;
    }
  ): Promise<PayAfterRetryResponse> {
    const momo = await this.orderMomoContext(order);
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    const reference = this.buildOrderPaymentAttemptReference(order.order_number);
    const chargeAmount = Number(order.total_amount) || 0;

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: params.phone,
        provider: momo.provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: chargeAmount,
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    let tx: MobilePaymentTransaction;
    try {
      tx = await this.mobilePaymentsDatabaseService.createTransaction({
        reference,
        amount: chargeAmount,
        currency: order.currency,
        description: `order ${order.order_number} ${PAY_AFTER_RETRY_DESCRIPTION_MARKER}`,
        provider: momo.provider,
        payment_method: 'mobile_money',
        customer_phone: params.phone,
        ...(order.client.user.email
          ? { customer_email: order.client.user.email }
          : {}),
        account_id: account.id,
        transaction_type: 'PAYMENT',
        payment_entity: 'order' as const,
        entity_id: order.order_number,
        ...(params.key ? { idempotency_key: params.key } : {}),
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return this.respondToConcurrentRetry(order, params.key);
      }
      throw error;
    }
    if (params.superseded) {
      await this.mobilePaymentsDatabaseService
        .updateTransaction(params.superseded.id, { superseded_by_id: tx.id })
        .catch((e: any) =>
          this.logger.warn(`Could not link superseded tx ${params.superseded!.id}: ${e?.message}`)
        );
    }

    // A late approval of the old prompt may have paid the order meanwhile.
    const fresh = (await this.getOrderDetails(order.id)) ?? order;
    const deferred = isPayAfterAgentAssignedOrder(order as any);
    const freshPayment = String(
      (fresh as any).payment_status ?? ''
    ).toLowerCase();
    const stillPayable =
      deferred === isPayAfterAgentAssignedOrder(fresh as any) &&
      (deferred
        ? fresh.current_status === 'assigned_to_agent' &&
          !!fresh.assigned_agent_id
        : fresh.current_status === 'confirmed') &&
      !['paid', 'authorized', 'cancelled', 'refunded'].includes(freshPayment);
    const expired = params.deadline != null && Date.now() >= params.deadline;
    if (!stillPayable || expired) {
      await this.mobilePaymentsDatabaseService.updateTransactionIfStatus(
        tx.id,
        'pending',
        {
          status: 'cancelled',
          error_code: 'ORDER_SETTLED_BEFORE_SEND',
          error_message: 'Order was paid or closed before the request was sent',
        }
      );
      if (freshPayment === 'paid') {
        return this.payAfterRetryResponse('paid', {
          message: 'Payment received.',
        });
      }
      if (stillPayable && expired) {
        this.assertPayAfterRetryBeforeDeadline(params.deadline);
      }
      throw paymentError(
        HttpStatus.CONFLICT,
        'ORDER_NOT_PAYABLE',
        'This order can no longer be paid.'
      );
    }

    let sent: { success: boolean; message?: string; errorCode?: string; transactionId?: string };
    let sendThrew = false;
    try {
      sent = await this.mobilePaymentsService.initiatePayment(
        {
          amount: chargeAmount,
          currency: order.currency,
          description: `Order ${order.order_number}`,
          customerPhone: params.phone,
          provider: momo.provider,
          itemCountry: momo.itemCountry ?? undefined,
          ownerCharge: 'MERCHANT' as const,
          transactionType: 'PAYMENT' as const,
        },
        reference,
        momo.payerUserId
      );
    } catch (error: any) {
      sendThrew = true;
      sent = { success: false, message: error?.message || 'Failed to initiate payment' };
    }

    if (sendThrew) {
      // Outcome unknown: the provider may have created the prompt. Keep the row in the
      // superseded state so a later approval is credited by the late-success handler.
      await this.mobilePaymentsDatabaseService.updateTransactionIfStatus(tx.id, 'pending', {
        status: 'cancelled',
        error_code: SUPERSEDED_BY_RETRY,
        error_message: `Send outcome unknown: ${sent.message}`,
        superseded_reason: 'send_outcome_unknown',
        superseded_at: new Date().toISOString(),
      });
      throw this.paymentStateUncertain();
    }
    if (!sent.success) {
      await this.mobilePaymentsDatabaseService.updateTransactionIfStatus(tx.id, 'pending', {
        status: 'failed',
        error_message: sent.message,
        error_code: sent.errorCode,
      });
      throw paymentError(
        HttpStatus.BAD_REQUEST,
        'PROVIDER_REJECTED',
        sent.message || 'We could not send the payment request. Please try again.'
      );
    }
    if (sent.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: sent.transactionId,
      });
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (sent.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          sent.transactionId,
          reference
        );
      }
    }
    // D3: persist the new number only after the provider accepted the request.
    if (params.phoneChanged) {
      await this.persistOrderPayerPhone(order.id, params.phone);
      if (params.savePhone) await this.saveRetryPhoneForClient(order, params.phone);
    }
    await this.resetOrderPaymentFailure(order.id);

    const masked = maskPhone(params.phone);
    const result: PayAfterRetryResult = params.superseded ? 'resent' : 'sent';
    return this.payAfterRetryResponse(result, {
      message:
        result === 'resent'
          ? `New payment request sent to ${masked ?? 'your phone'}. Approve it on your phone and ignore any earlier request.`
          : `Payment request sent to ${masked ?? 'your phone'}. Approve it on your phone.`,
      phone: params.phone,
      tx: { ...tx, status: 'pending' },
      superseded: params.superseded,
    });
  }

  /** Conditional: never rewrite the payer of an order that is already paid. */
  private async persistOrderPayerPhone(orderId: string, phone: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation PersistRetryPayerPhone($id: uuid!, $phone: String!) {
          update_orders(
            where: { id: { _eq: $id }, payment_status: { _neq: "paid" } }
            _set: { payer_phone: $phone }
          ) { affected_rows }
        }`,
        { id: orderId, phone }
      );
    } catch (error: any) {
      // The request is already on the customer's phone; do not fail the retry.
      this.logger.error(
        `Could not persist payer_phone for order ${orderId}: ${error?.message ?? error}`
      );
    }
  }

  private async saveRetryPhoneForClient(order: Orders, phoneE164: string): Promise<void> {
    try {
      const region = ((await this.orderMomoContext(order)).itemCountry || 'CM').toUpperCase();
      await this.mobilePaymentPhonesService.createForUser(
        order.client.user_id,
        region,
        phoneE164
      );
    } catch (error: any) {
      this.logger.warn(
        `Could not save retry phone for user ${order.client.user_id}: ${error?.message ?? error}`
      );
    }
  }

  /**
   * Provider SUCCESS for an order attempt we cancelled as superseded, or for a plain
   * attempt we had marked failed (F3 declined-then-approved, M1). Called by the
   * callback processor after it verified the provider status and credited the wallet.
   * First success wins: an unpaid live order is finalized with this attempt and any
   * newer pending attempt is cancelled. A paid or cancelled order keeps the money in
   * the client's wallet (D5) and raises an alert.
   */
  async handleLateSuccessOnSupersededOrderTx(
    tx: MobilePaymentTransaction
  ): Promise<'applied' | 'duplicate'> {
    const order = await this.requireOrderDetailsByNumber(tx.entity_id || tx.reference);
    if (isCashAtDeliveryOrder(order)) {
      if (tx.error_code === DUPLICATE_PAYMENT_CREDITED) return 'duplicate';
      const outcome = await this.finalizeCashDeliveryMobilePayment(order, tx);
      if (outcome === 'duplicate') return 'duplicate';
      await this.cancelNewerPendingOrderTxs(order, tx);
      return 'applied';
    }
    const extra = await this.classifyExtraOrderPayment(order, tx);
    if (extra) {
      await this.recordDuplicateOrderPayment(order, tx, extra, false);
      return 'duplicate';
    }
    if ((order as any).payment_status !== 'paid') {
      // Unpaid and live: this approval came first, so it pays the order.
      await this.cancelNewerPendingOrderTxs(order, tx);
    }
    // Paid by this very attempt on an earlier delivery: idempotent repair.
    await this.finalizeOrderAfterIncomingPayment(tx);
    // A concurrent success of the newer attempt may have been applied at the same
    // moment (holds are idempotent, so the extra stays in the wallet): surface it.
    const others = await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
      order.order_number,
      'success'
    );
    const concurrent = others.find((other) => other.id !== tx.id);
    if (concurrent) {
      await this.recordDuplicateOrderPayment(order, tx, 'duplicate', false);
      return 'duplicate';
    }
    return 'applied';
  }

  /**
   * QA F2: after a success was applied to an order on the normal callback path, close
   * every other pending attempt so no live prompt is left on a paid order. A later
   * approval of one of them goes through the late-success handler (wallet credit).
   */
  async closeOtherPendingAttemptsAfterSuccess(
    tx: MobilePaymentTransaction
  ): Promise<void> {
    if (tx.payment_entity !== 'order' || !tx.entity_id) return;
    const order = await this.requireOrderDetailsByNumber(tx.entity_id).catch(() => null);
    if (!order) return;
    const o = order as any;
    const settled =
      ORDER_WAS_PAID_STATUSES.has(String(o.payment_status || '')) ||
      this.isTerminalOrderStatus(order.current_status);
    if (!settled) return;
    await this.cancelNewerPendingOrderTxs(order, tx);
  }

  /**
   * QA F5: the order was cancelled; close its pending MoMo attempts so a later
   * approval is classified (wallet credit + alert) instead of staying a live row.
   * The operator prompt itself cannot be withdrawn through the provider API.
   */
  async supersedePendingOrderTxsOnCancel(order: Orders): Promise<void> {
    try {
      const pending = await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
        order.order_number,
        'pending'
      );
      for (const tx of pending) {
        await this.mobilePaymentsDatabaseService.updateTransactionIfStatus(tx.id, 'pending', {
          status: 'cancelled',
          error_code: SUPERSEDED_BY_ORDER_CANCEL,
          error_message: 'Order was cancelled before this payment request was approved',
          superseded_reason: 'order_cancelled',
          superseded_at: new Date().toISOString(),
        });
      }
    } catch (error: any) {
      this.logger.warn(
        `Could not close pending MoMo attempts for cancelled order ${order.order_number}: ${error?.message ?? error}`
      );
    }
  }

  private async cancelNewerPendingOrderTxs(
    order: Orders,
    winner: MobilePaymentTransaction
  ): Promise<void> {
    const pending = await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
      order.order_number,
      'pending'
    );
    for (const other of pending) {
      if (other.id === winner.id) continue;
      await this.mobilePaymentsDatabaseService.updateTransactionIfStatus(other.id, 'pending', {
        status: 'cancelled',
        error_code: SUPERSEDED_BY_LATE_SUCCESS,
        error_message: `Superseded: earlier request ${winner.reference} was approved first`,
      });
    }
  }

  /**
   * A MoMo SUCCESS that must not be applied to the order (#545):
   * - 'duplicate': the order was already paid by something else (another successful
   *   attempt or the wallet);
   * - 'order_cancelled': the order was never paid and is now terminal.
   * null: apply normally (first success, or a replay of the attempt that paid it).
   */
  private async classifyExtraOrderPayment(
    order: Orders,
    tx: MobilePaymentTransaction
  ): Promise<'duplicate' | 'order_cancelled' | null> {
    const o = order as any;
    const wasPaid = ORDER_WAS_PAID_STATUSES.has(String(o.payment_status || ''));
    if (!wasPaid) {
      return this.isTerminalOrderStatus(order.current_status) ||
        this.isTerminalOrderForPaymentFinalize(o)
        ? 'order_cancelled'
        : null;
    }
    if (o.payment_source === 'wallet' || o.payer_payment_rail === 'wallet') {
      return 'duplicate';
    }
    const successes = await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
      order.order_number,
      'success'
    );
    return successes.some((other) => other.id !== tx.id) ? 'duplicate' : null;
  }

  /**
   * D5: the duplicate amount is already in the client's wallet (the callback processor
   * credits every order MoMo payment, idempotent on the tx id, before finalize; skipping
   * the order hold leaves it available). Alert on-call and tell the client, once per tx.
   */
  private async recordDuplicateOrderPayment(
    order: Orders,
    tx: MobilePaymentTransaction,
    reason: 'duplicate' | 'order_cancelled',
    persistMarker: boolean
  ): Promise<void> {
    if (tx.error_code === DUPLICATE_PAYMENT_CREDITED) return;
    reportMoneyAnomaly(
      this.logger,
      'duplicate_momo_collect',
      `order=${order.order_number} tx=${tx.id} ref=${tx.reference} amount=${tx.amount} ${tx.currency} reason=${reason}: credited to client wallet`,
      {
        orderId: order.id,
        orderNumber: order.order_number,
        transactionId: tx.id,
        amount: Number(tx.amount),
        currency: tx.currency,
        reason,
      }
    );
    if (persistMarker) {
      await this.mobilePaymentsDatabaseService
        .updateTransaction(tx.id, { error_code: DUPLICATE_PAYMENT_CREDITED })
        .catch((e: any) =>
          this.logger.warn(`Could not mark duplicate tx ${tx.id}: ${e?.message}`)
        );
    }
    await this.notificationsService
      .sendDuplicatePaymentCreditedPush({
        userId: order.client?.user_id,
        orderId: order.id,
        orderNumber: order.order_number,
        amount: Number(tx.amount),
        currency: tx.currency,
        reason,
      })
      .catch(() => undefined);
  }

  private async retryStripeOrderPayment(
    order: Orders,
    options?: RetryOrderPaymentOptions
  ) {
    const account = await this.hasuraSystemService.getAccount(
      order.client!.user_id,
      order.currency
    );
    if (!account) {
      throw new HttpException('Client account not found', HttpStatus.NOT_FOUND);
    }

    const { taxCheckoutParams, checkoutAmount } =
      await this.buildTaxParamsForOrderRetry(order.id);
    const fulfillmentMethod = this.resolveOrderFulfillmentMethod(
      (order as any).fulfillment_method
    );
    const captureMethod =
      this.stripeCaptureService.resolveCaptureMethodForOrderEntity(
        order.business_location?.address?.country ?? undefined,
        fulfillmentMethod
      );
    const customerDisplayName =
      `${order.client?.user?.first_name || ''} ${order.client?.user?.last_name || ''}`.trim() ||
      undefined;

    if (options?.stripePaymentMethod === 'payment_sheet') {
      const paymentIntent = await this.createStripeOrderPaymentIntent({
        orderNumber: order.order_number,
        orderId: order.id,
        amount: checkoutAmount,
        currency: order.currency,
        accountId: account.id,
        customerEmail: order.client?.user?.email ?? undefined,
        captureMethod,
        taxCheckoutParams,
      });
      if (!paymentIntent?.clientSecret) {
        throw new HttpException(
          'Failed to create Stripe payment',
          HttpStatus.BAD_REQUEST
        );
      }
      await this.resetOrderPaymentFailure(order.id);
      return {
        success: true,
        message: 'Stripe payment retry initiated',
        payment_rail: 'stripe' as const,
        payment_intent_client_secret: paymentIntent.clientSecret,
        payment_reference: paymentIntent.reference,
        payment_transaction: {
          success: true,
          transaction_id: paymentIntent.transactionId,
          message: 'Awaiting Stripe payment',
          mode: 'stripe' as const,
        },
      };
    }

    const checkout = await this.createStripeOrderCheckout({
      orderNumber: order.order_number,
      orderId: order.id,
      amount: checkoutAmount,
      currency: order.currency,
      accountId: account.id,
      customerEmail: order.client?.user?.email ?? undefined,
      captureMethod,
      taxCheckoutParams,
      shippingName: customerDisplayName,
      fulfillmentMethod,
      preferredLanguage: (order.client?.user as { preferred_language?: string | null } | undefined)?.preferred_language,
    });
    if (!checkout?.paymentUrl) {
      throw new HttpException(
        'Failed to create Stripe checkout',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.resetOrderPaymentFailure(order.id);
    return {
      success: true,
      message: 'Stripe payment retry initiated',
      payment_rail: 'stripe' as const,
      checkout_url: checkout.paymentUrl,
      payment_reference: checkout.reference,
      payment_transaction: {
        success: true,
        transaction_id: checkout.transactionId,
        message: 'Awaiting Stripe payment',
        mode: 'stripe' as const,
      },
    };
  }

  private async retryMobileMoneyOrderPayment(
    order: Orders,
    orderId: string,
    phoneNumberOverride?: string
  ) {
    const existing =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    if (existing && (existing.status === 'pending' || existing.status === 'processing')) {
      await this.resetOrderPaymentFailure(orderId);
      return {
        success: true,
        message: 'Payment request already in progress',
        database_transaction: {
          id: existing.id,
          reference: existing.reference,
          status: existing.status,
        },
      };
    }

    const phoneNumber =
      phoneNumberOverride?.trim() ||
      this.resolveOrderMobileMoneyPhone(order as any);
    if (!phoneNumber.trim()) {
      throw new HttpException(
        'Phone number is required to retry payment',
        HttpStatus.BAD_REQUEST
      );
    }

    const momo = await this.orderMomoContext(order);
    const provider = momo.provider;
    const account = await this.hasuraSystemService.getAccount(
      order.client!.user_id,
      order.currency
    );
    if (!account) {
      throw new HttpException('Client account not found', HttpStatus.NOT_FOUND);
    }

    const paymentAttemptReference = this.buildOrderPaymentAttemptReference(
      order.order_number
    );
    
    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phoneNumber,
        provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: Number(order.total_amount),
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const tx = await this.mobilePaymentsDatabaseService.createTransaction({
      reference: paymentAttemptReference,
      amount: Number(order.total_amount),
      currency: order.currency,
      description: `order ${order.order_number} (retry)`,
      provider,
      payment_method: 'mobile_money',
      customer_phone: phoneNumber,
      ...(order.client!.user!.email
        ? { customer_email: order.client!.user!.email }
        : {}),
      account_id: account.id,
      transaction_type: 'PAYMENT',
      payment_entity: 'order' as const,
      entity_id: order.order_number,
    });

    const paymentRequest = {
      amount: Number(order.total_amount),
      currency: order.currency,
      description: `Order ${order.order_number}`,
      customerPhone: phoneNumber,
      provider,
      itemCountry: momo.itemCountry ?? undefined,
      ownerCharge: 'MERCHANT' as const,
      transactionType: 'PAYMENT' as const,
      payment_entity: 'order' as const,
    };

    const paymentTransaction = await this.mobilePaymentsService.initiatePayment(
      paymentRequest,
      paymentAttemptReference,
      momo.payerUserId
    );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentTransaction.message,
        error_code: paymentTransaction.errorCode,
      });
      throw new HttpException(
        paymentTransaction.message || 'Failed to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentTransaction.transactionId,
      });
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          paymentAttemptReference
        );
      }
    }

    await this.resetOrderPaymentFailure(orderId);

    await this.waitAndExecuteScheduleService.schedulePaymentTimeout(
      'order.created',
      { order_id: order.id, transaction_id: tx.id }
    );

    return {
      success: true,
      message: 'Payment retry initiated',
      payment_transaction: {
        success: true,
        transaction_id: paymentTransaction.transactionId,
        message: paymentTransaction.message,
        mode: 'mobile_money' as const,
      },
      database_transaction: {
        id: tx.id,
        reference: tx.reference,
        status: tx.status,
      },
    };
  }

  private async resetOrderPaymentFailure(orderId: string): Promise<void> {
    await writePaymentFailureReset(this.hasuraSystemService, orderId);
  }

  private buildOrderPaymentAttemptReference(orderNumber: string): string {
    const nonce = Math.random().toString(36).slice(2, 8);
    return `${orderNumber}-${Date.now()}-${nonce}`;
  }

  /**
   * Client: retry deposit payment for a pending_payment order with unpaid deposit.
   * 
   * CRITICAL PAYMENT GUARD: Returns 409 if a prior deposit payment transaction
   * is still pending or processing, to prevent a second MoMo collect.
   *
   * Only allows retry when:
   * - Order is pending_payment with deposit_status pending or failed
   * - MoMo XAF deposit path (pay_at_delivery or pay_at_pickup)
   * - Order not cancelled
   * - Prior deposit transaction is missing, failed, expired, or cancelled
   */
  async retryDepositPayment(
    orderId: string,
    phoneNumberOverride?: string
  ) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'client',
      'Only clients can retry a deposit payment'
    );

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.client?.user_id !== user.id) {
      throw new HttpException(
        'Unauthorized to retry deposit payment for this order',
        HttpStatus.FORBIDDEN
      );
    }

    if (isCashAtPickupOrder(order as any)) {
      throw new HttpException(
        cashAtPickupOnlinePaymentNotAllowedError(),
        HttpStatus.BAD_REQUEST
      );
    }

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | 'pay_at_pickup'
      | undefined;
    const depositStatus = (order as any).deposit_status as
      | 'pending'
      | 'paid'
      | 'failed'
      | 'refunded'
      | 'forfeited'
      | undefined;
    const depositAmount = (order as any).deposit_amount as number | undefined;

    if (order.current_status !== 'pending_payment') {
      throw new HttpException(
        'Deposit payment retry is only available when order is pending payment',
        HttpStatus.BAD_REQUEST
      );
    }

    if (
      paymentTiming !== 'pay_at_delivery' &&
      paymentTiming !== 'pay_at_pickup'
    ) {
      throw new HttpException(
        'Deposit payment retry is only available for pay-at-delivery or pay-at-pickup orders',
        HttpStatus.BAD_REQUEST
      );
    }

    if (depositStatus === 'paid') {
      return {
        success: true,
        message: 'Deposit is already paid',
        current_status: order.current_status,
        deposit_status: depositStatus,
        deposit_amount: depositAmount || 0,
        amount_due: Math.max(0, (order.total_amount || 0) - (depositAmount || 0)),
      };
    }

    // pending = first attempt / in-flight; failed = MoMo declined — both are retryable
    if (depositStatus !== 'pending' && depositStatus !== 'failed') {
      throw new HttpException(
        `Cannot retry deposit payment when deposit_status is ${depositStatus}`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (!depositAmount || depositAmount <= 0) {
      throw new HttpException(
        'Order does not have a deposit amount',
        HttpStatus.BAD_REQUEST
      );
    }

    if ((order as any).payment_source !== 'mobile_payment') {
      throw new HttpException(
        'Deposit payment retry is only available for mobile payment orders',
        HttpStatus.BAD_REQUEST
      );
    }

    const existingTxnId = (order as any).deposit_mobile_payment_transaction_id;
    if (existingTxnId) {
      const existingTxn = await this.mobilePaymentsDatabaseService.getTransactionById(
        existingTxnId
      );
      if (existingTxn) {
        if (
          existingTxn.status === 'pending' ||
          existingTxn.status === 'processing'
        ) {
          this.throwDepositAttemptInFlight(
            order.order_number,
            existingTxn,
            depositStatus
          );
        }
        if (
          existingTxn.status === 'success' ||
          (existingTxn.status as any) === 'authorized'
        ) {
          return this.completePaidDepositFromSucceededTxn(
            order.order_number,
            existingTxnId
          );
        }
      }
    }

    const account = await this.hasuraSystemService.getAccount(
      order.client!.user_id,
      order.currency
    );
    if (!account) {
      throw new HttpException('Client account not found', HttpStatus.NOT_FOUND);
    }

    const phoneNumber =
      phoneNumberOverride?.trim() ||
      this.resolveOrderMobileMoneyPhone(order as any);
    if (!phoneNumber.trim()) {
      throw new HttpException(
        'Phone number is required for mobile payment',
        HttpStatus.BAD_REQUEST
      );
    }

    const momo = await this.orderMomoContext(order);
    const provider = momo.provider;

    const depositLongReference = `${order.order_number}-DEP-${Date.now()}-retry`;

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phoneNumber,
        provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: depositAmount,
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // Step 1: Create pending mobile_payment_transactions row FIRST (real FK target)
    const depositTransaction =
      await this.mobilePaymentsDatabaseService.createTransaction({
        reference: depositLongReference,
        amount: depositAmount,
        currency: order.currency,
        description: `Deposit retry for order ${order.order_number}`,
        provider,
        payment_method: 'mobile_money',
        customer_phone: phoneNumber,
        account_id: account.id,
        transaction_type: 'PAYMENT',
        payment_entity: 'order_deposit',
        entity_id: order.order_number,
      });

    // Step 2: TOCTOU guard - CAS FK to the real transaction id before initiating payment.
    // This prevents concurrent retries from both passing the guard and both initiating payment.
    // Hasura _eq: null does NOT match NULL columns; use _is_null: true for null prior FK.
    const claimDepositMutation = existingTxnId
      ? `
          mutation ClaimDepositRetry(
            $orderId: uuid!,
            $expectedPriorTxnId: uuid!,
            $claimValue: uuid!,
            $now: timestamptz!
          ) {
            update_orders(
              where: {
                id: { _eq: $orderId }
                deposit_mobile_payment_transaction_id: { _eq: $expectedPriorTxnId }
              }
              _set: {
                deposit_mobile_payment_transaction_id: $claimValue
                deposit_status: "pending"
                payment_status: "pending"
                updated_at: $now
              }
            ) {
              affected_rows
              returning {
                id
                deposit_mobile_payment_transaction_id
                deposit_status
              }
            }
          }
        `
      : `
          mutation ClaimDepositRetryNull(
            $orderId: uuid!,
            $claimValue: uuid!,
            $now: timestamptz!
          ) {
            update_orders(
              where: {
                id: { _eq: $orderId }
                deposit_mobile_payment_transaction_id: { _is_null: true }
              }
              _set: {
                deposit_mobile_payment_transaction_id: $claimValue
                deposit_status: "pending"
                payment_status: "pending"
                updated_at: $now
              }
            ) {
              affected_rows
              returning {
                id
                deposit_mobile_payment_transaction_id
                deposit_status
              }
            }
          }
        `;

    const claimVariables = existingTxnId
      ? {
          orderId: order.id,
          expectedPriorTxnId: existingTxnId,
          claimValue: depositTransaction.id,
          now: new Date().toISOString(),
        }
      : {
          orderId: order.id,
          claimValue: depositTransaction.id,
          now: new Date().toISOString(),
        };

    const claimResult = await this.hasuraSystemService.executeMutation(
      claimDepositMutation,
      claimVariables
    );

    if (claimResult.update_orders.affected_rows === 0) {
      this.logger.warn(
        `Concurrent retry-deposit-payment detected for order ${order.order_number} — FK changed since read`
      );
      await this.mobilePaymentsDatabaseService.updateTransaction(
        depositTransaction.id,
        {
          status: 'failed',
          error_message: 'Concurrent retry detected',
          error_code: 'CONCURRENT_RETRY',
        }
      );
      throw new HttpException(
        {
          success: false,
          message: 'Another deposit payment retry is already in progress. Please refresh and try again.',
          code: 'CONCURRENT_RETRY_DETECTED',
        },
        HttpStatus.CONFLICT
      );
    }

    // Step 3: Initiate provider payment
    const depositPaymentRequest = {
      amount: depositAmount,
      currency: order.currency,
      description: `Deposit retry for order ${order.order_number}`,
      customerPhone: phoneNumber,
      itemCountry: momo.itemCountry ?? undefined,
      transactionType: 'PAYMENT' as const,
    };

    const depositResult = await this.mobilePaymentsService.initiatePayment(
      depositPaymentRequest,
      depositLongReference,
      user.id
    );

    if (!depositResult.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(
        depositTransaction.id,
        {
          status: 'failed',
          error_message: depositResult.message || 'Payment initiation failed',
          error_code: depositResult.errorCode || 'INITIATION_FAILED',
        }
      );

      const restoreMutation = existingTxnId
        ? `
            mutation RestoreDepositFKAfterInitiateFail(
              $orderId: uuid!,
              $failedTxnId: uuid!,
              $priorTxnId: uuid!,
              $now: timestamptz!
            ) {
              update_orders(
                where: {
                  id: { _eq: $orderId }
                  deposit_mobile_payment_transaction_id: { _eq: $failedTxnId }
                }
                _set: {
                  deposit_mobile_payment_transaction_id: $priorTxnId
                  updated_at: $now
                }
              ) {
                affected_rows
              }
            }
          `
        : `
            mutation RestoreDepositFKToNullAfterInitiateFail(
              $orderId: uuid!,
              $failedTxnId: uuid!,
              $now: timestamptz!
            ) {
              update_orders(
                where: {
                  id: { _eq: $orderId }
                  deposit_mobile_payment_transaction_id: { _eq: $failedTxnId }
                }
                _set: {
                  deposit_mobile_payment_transaction_id: null
                  updated_at: $now
                }
              ) {
                affected_rows
              }
            }
          `;

      const restoreVariables = existingTxnId
        ? {
            orderId: order.id,
            failedTxnId: depositTransaction.id,
            priorTxnId: existingTxnId,
            now: new Date().toISOString(),
          }
        : {
            orderId: order.id,
            failedTxnId: depositTransaction.id,
            now: new Date().toISOString(),
          };

      await this.hasuraSystemService.executeMutation(
        restoreMutation,
        restoreVariables
      );

      throw new HttpException(
        {
          success: false,
          message: depositResult.message || 'Failed to initiate deposit payment',
          error: 'DEPOSIT_INITIATION_FAILED',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    if (depositResult.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(
        depositTransaction.id,
        {
          transaction_id: depositResult.transactionId,
        }
      );
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (depositResult.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          depositResult.transactionId,
          depositLongReference
        );
      }
    }

    try {
      await this.waitAndExecuteScheduleService.schedulePaymentTimeout(
        'order.created',
        { order_id: order.id, transaction_id: depositTransaction.id }
      );
    } catch (scheduleError: any) {
      this.logger.error(
        `Failed to schedule deposit timeout for order ${order.id}: ${
          scheduleError instanceof Error
            ? scheduleError.message
            : String(scheduleError)
        }`
      );
    }

    return {
      success: true,
      message: `Deposit payment retry initiated. Awaiting payment of ${depositAmount} ${order.currency}`,
      current_status: order.current_status,
      deposit_status: 'pending',
      deposit_amount: depositAmount,
      amount_due: Math.max(0, (order.total_amount || 0) - depositAmount),
      payment_transaction: {
        success: true,
        transaction_id: depositResult.transactionId,
        message: `Awaiting deposit payment of ${depositAmount} ${order.currency}`,
        mode: 'mobile_money' as const,
      },
    };
  }

  /**
   * Cash-exception fallback: agent marks the order paid in cash.
   * Completes the order and adjusts inventory; reconciliation only settles money.
   */
  async markPaidInCashException(orderId: string, notes?: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can mark cash exceptions'
    );
    const agent = this.requireAgentRecord(user);

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'Only the assigned agent can mark a cash exception',
        HttpStatus.FORBIDDEN
      );
    }
    assertNotCashAtDeliveryCompletion(order);

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | undefined;
    if (paymentTiming !== 'pay_at_delivery') {
      throw new HttpException(
        'Cash exception is only available for pay-at-delivery orders',
        HttpStatus.BAD_REQUEST
      );
    }

    const depositAmount = Number((order as any).deposit_amount) || 0;
    const depositStatus = (order as any).deposit_status as string | undefined;
    if (
      depositAmount > 0 &&
      depositStatus &&
      ['paid', 'applied', 'forfeited'].includes(depositStatus)
    ) {
      throw new HttpException(
        {
          success: false,
          message:
            'Cash exception is not available for orders with reservation deposits. Please contact support or use mobile payment reconciliation.',
          error: 'CASH_EXCEPTION_BLOCKED_FOR_DEPOSIT_ORDER',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.current_status !== 'out_for_delivery') {
      throw new HttpException(
        'Cash exception can only be reported when order is out for delivery',
        HttpStatus.BAD_REQUEST
      );
    }
    if ((order as any).reconciliation_status === 'reconciled') {
      return { success: true, message: 'Order is already reconciled' };
    }
    if ((order as any).reconciliation_status === 'pending_manual_reconciliation') {
      return { success: true, message: 'Cash exception already recorded' };
    }

    const at = new Date().toISOString();
    const clientConfirm = isClientConfirmDeliveryOrder(
      order as { delivery_pin_hash?: string; fulfillment_method?: string }
    );
    const mutation = `
      mutation MarkCashException(
        $orderId: uuid!
        $agentId: uuid!
        $at: timestamptz!
        $notes: String
        $status: order_status!
      ) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            reconciliation_status: pending_manual_reconciliation
            cash_exception_reported_by_agent_id: $agentId
            cash_exception_reported_at: $at
            reconciliation_notes: $notes
            current_status: $status
            client_confirmation_requested_at: $at
            updated_at: $at
          }
        ) {
          id
          current_status
          reconciliation_status
        }
      }
    `;

    await this.requirePaidDepositAppliedForCashException(order);
    await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      agentId: agent.id,
      at,
      notes: notes?.trim() || null,
      status: clientConfirm ? AWAITING_CLIENT_CONFIRMATION : 'complete',
    });
    if (clientConfirm) {
      await this.createStatusHistoryEntry(
        orderId,
        AWAITING_CLIENT_CONFIRMATION,
        `Cash received. ${CLIENT_CONFIRM_COPY.payReceivedNext.en}`,
        'agent',
        user.id
      );
      return {
        success: true,
        message: CLIENT_CONFIRM_COPY.payReceivedNext.en,
      };
    }
    await this.hasuraSystemService.executeMutation(
      `mutation StampCashCompletedAt($orderId: uuid!, $at: timestamptz!) {
        update_orders_by_pk(pk_columns: { id: $orderId }, _set: { completed_at: $at }) { id }
      }`,
      { orderId, at }
    );
    await this.creditAgentReferralIfDelivered(order);
    void this.representativeCompensationService?.evaluateForOrderSafe(
      order.id,
      order.business_id
    );

    try {
      await this.updateInventoryOnCompletion(order.order_items || []);
    } catch (error: any) {
      this.logger.error(
        `Failed to update inventory after cash exception: ${error.message}`
      );
    }
    try {
      await this.createStatusHistoryEntry(
        orderId,
        'complete',
        'Completed with cash exception (manual reconciliation required)',
        'agent',
        user.id
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to write cash-exception status history: ${error.message}`
      );
    }
    try {
      await this.orderQueueService.sendOrderCompletedMessage(orderId);
    } catch (error: any) {
      this.logger.error(
        `Failed to send order.completed for cash exception, order ${orderId}: ${error.message}`
      );
    }
    try {
      await this.handleOrderCompletionRewards(orderId);
    } catch (error: any) {
      this.logger.error(
        `Failed to handle loyalty rewards for cash exception completion: ${error.message}`
      );
    }
    await this.sendRateAgentPromptToClient(orderId);

    return { success: true, message: 'Cash exception recorded' };
  }

  /**
   * Business: start mobile collection to reconcile a cash-exception order.
   * On provider callback success, settlement runs without client wallet movements.
   */
  async reconcileCashException(
    orderId: string,
    customerPhone: string,
    reference?: string,
    notes?: string
  ) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'business',
      'Only business users can reconcile cash exceptions'
    );
    const business = this.requireBusinessRecord(user);

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.business_id !== business.id) {
      throw new HttpException(
        'You are not authorized to reconcile this order',
        HttpStatus.FORBIDDEN
      );
    }
    assertNotCashAtDeliveryCompletion(order);
    if ((order as any).reconciliation_status !== 'pending_manual_reconciliation') {
      throw new HttpException(
        'Order is not pending manual reconciliation',
        HttpStatus.BAD_REQUEST
      );
    }
    const paymentTiming = (order as any).payment_timing as string | undefined;
    if (paymentTiming !== 'pay_at_delivery') {
      throw new HttpException(
        'Cash exception mobile reconciliation is only for pay-at-delivery orders',
        HttpStatus.BAD_REQUEST
      );
    }

    const depositAmount = Number((order as any).deposit_amount) || 0;
    const depositStatus = (order as any).deposit_status as string | undefined;
    if (
      depositAmount > 0 &&
      depositStatus &&
      ['paid', 'applied', 'forfeited'].includes(depositStatus)
    ) {
      throw new HttpException(
        {
          success: false,
          message:
            'Cash exception reconciliation is not available for orders with reservation deposits.',
          error: 'CASH_EXCEPTION_BLOCKED_FOR_DEPOSIT_ORDER',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    if ((order as any).payment_status === 'paid') {
      throw new HttpException(
        'Order is already marked paid',
        HttpStatus.BAD_REQUEST
      );
    }

    const phone = customerPhone?.trim() || '';
    if (!phone) {
      throw new HttpException(
        'Payer phone number is required to collect reconciliation payment',
        HttpStatus.BAD_REQUEST
      );
    }

    const pending =
      await this.mobilePaymentsDatabaseService.getPendingCashReconciliationTransactionByOrderNumber(
        order.order_number
      );
    if (pending?.status === 'pending') {
      return {
        success: true,
        message: 'Reconciliation payment request already pending',
        payment_transaction: {
          success: true,
          transaction_id: pending.transaction_id ?? null,
          message: 'Payment request already pending',
          mode: 'mobile_money' as const,
        },
        database_transaction: {
          id: pending.id,
          reference: pending.reference,
          status: pending.status,
        },
      };
    }

    const at = new Date().toISOString();
    await this.hasuraSystemService.executeMutation(
      `
      mutation SetCashReconciliationMeta(
        $orderId: uuid!
        $at: timestamptz!
        $reference: String
        $notes: String
      ) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            reconciliation_reference: $reference
            reconciliation_notes: $notes
            updated_at: $at
          }
        ) {
          id
        }
      }
    `,
      {
        orderId,
        at,
        reference: reference?.trim() || null,
        notes: notes?.trim() || null,
      }
    );

    const momo = await this.orderMomoContext(order);
    const provider = momo.provider;
    const paymentAttemptReference = this.buildOrderPaymentAttemptReference(
      order.order_number
    );
    const chargeAmount = this.depositCalculationService.remainderPaymentAmount(
      order as any
    );

    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: phone,
        provider,
        itemCountry: momo.itemCountry ?? undefined,
        currency: order.currency,
        amount: chargeAmount,
      },
      momo.payerUserId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const tx = await this.mobilePaymentsDatabaseService.createTransaction({
      reference: paymentAttemptReference,
      amount: chargeAmount,
      currency: order.currency,
      description: `order ${order.order_number} (cash exception reconciliation)`,
      provider,
      payment_method: 'mobile_money',
      customer_phone: phone,
      ...(order.client?.user?.email
        ? { customer_email: order.client.user.email }
        : {}),
      transaction_type: 'PAYMENT',
      payment_entity: 'order_cash_reconciliation',
      entity_id: order.order_number,
    });

    const paymentRequest = {
      amount: chargeAmount,
      currency: order.currency,
      description: `Order ${order.order_number} reconciliation`,
      customerPhone: phone,
      provider,
      itemCountry: momo.itemCountry ?? undefined,
      ownerCharge: 'MERCHANT' as const,
      transactionType: 'PAYMENT' as const,
    };

    const paymentTransaction = await this.mobilePaymentsService.initiatePayment(
      paymentRequest,
      paymentAttemptReference,
      momo.payerUserId
    );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentTransaction.message,
        error_code: paymentTransaction.errorCode,
      });
      throw new HttpException(
        paymentTransaction.message || 'Failed to initiate payment',
        HttpStatus.BAD_REQUEST
      );
    }

    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentTransaction.transactionId,
      });
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          paymentAttemptReference
        );
      }
    }

    return {
      success: true,
      message: 'Reconciliation payment request sent; order reconciles when payment succeeds',
      payment_transaction: {
        success: true,
        transaction_id: paymentTransaction.transactionId,
        message: paymentTransaction.message,
        mode: 'mobile_money' as const,
      },
      database_transaction: {
        id: tx.id,
        reference: tx.reference,
        status: tx.status,
      },
    };
  }

  /**
   * Get delivery PIN for the order's client. Client can retrieve multiple times until order is completed.
   */
  async getDeliveryPinForClient(orderId: string): Promise<{ pin: string } | null> {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'client',
      'Only the order client can retrieve the delivery PIN'
    );
    this.requireClientRecord(user);
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.client?.user_id !== user.id) {
      throw new HttpException(
        'Only the order client can retrieve the delivery PIN',
        HttpStatus.FORBIDDEN
      );
    }
    if (order.current_status === 'complete') {
      throw new HttpException(
        'Order already completed. PIN is no longer needed.',
        HttpStatus.GONE
      );
    }
    if (
      (order as any).fulfillment_method === 'pickup' &&
      order.current_status === 'ready_for_pickup'
    ) {
      await this.ensurePickupPinIfNeeded(order);
    }
    const pin = await this.deliveryPinService.getPinForClient(orderId);
    if (pin) {
      await this.upgradeLegacyDeliveryPinHash(
        orderId,
        pin,
        (order as { delivery_pin_hash?: string | null }).delivery_pin_hash
      );
    }
    if (!pin) {
      const orderHasPinFlow = !!(order as { delivery_pin_hash?: string })
        ?.delivery_pin_hash;
      if (orderHasPinFlow) {
        throw new HttpException(
          'Delivery PIN is temporarily unavailable. Please try again in a moment.',
          HttpStatus.SERVICE_UNAVAILABLE
        );
      }
      throw new HttpException(
        'Delivery PIN is not used for this order. Confirm receipt in the app.',
        HttpStatus.NOT_FOUND
      );
    }
    return { pin };
  }

  /**
   * Generate overwrite code (business owner or support). Returns plain code once.
   */
  async generateDeliveryOverwriteCode(
    orderId: string,
    reason?: string
  ): Promise<{ overwriteCode: string }> {
    const user = await this.hasuraUserService.getUser();
    const order = await this.requireOrderForOverwrite(orderId);
    const actor = await this.resolveOverwriteActor(user, order);
    this.assertOverwriteGenerationStatus(order.current_status);
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const hash = this.deliveryPinService.hashOverwriteCode(orderId, code);
    await this.recordOverwriteGenerationAudit(order, actor, reason);
    await this.persistOverwriteHash(orderId, hash);
    return { overwriteCode: code };
  }

  private async requireOrderForOverwrite(orderId: string): Promise<Orders> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    return order;
  }

  private async resolveOverwriteActor(
    user: { id: string; business?: { id?: string } | null },
    order: Orders
  ): Promise<{ userId: string; actorType: 'business' | 'support' }> {
    const isOwner =
      isActivePersona(user, 'business') && order.business_id === user.business?.id;
    if (isOwner) return { userId: user.id, actorType: 'business' };
    if (await this.canAccessOrder(user.id, order.id)) {
      return { userId: user.id, actorType: 'support' };
    }
    throw new HttpException(
      'Only the order business can generate an overwrite code',
      HttpStatus.FORBIDDEN
    );
  }

  private assertOverwriteGenerationStatus(status: string | null | undefined): void {
    if (canOverwriteFromStatus(status)) return;
    throw new HttpException(
      overwriteGenerationStatusError(status),
      HttpStatus.BAD_REQUEST
    );
  }

  private async recordOverwriteGenerationAudit(
    order: Orders,
    actor: { userId: string; actorType: 'business' | 'support' },
    reason?: string
  ): Promise<void> {
    if (!isClientConfirmDeliveryOrder(order)) return;
    const trimmed = reason?.trim();
    if (!trimmed) {
      throw new HttpException(
        'A reason is required to generate a delivery overwrite code',
        HttpStatus.BAD_REQUEST
      );
    }
    const who = actor.actorType === 'support' ? 'Support' : 'Business';
    await this.createStatusHistoryEntry(
      order.id,
      order.current_status,
      `${who} generated delivery overwrite code: ${trimmed}`,
      actor.actorType,
      actor.userId
    );
  }

  private async persistOverwriteHash(orderId: string, hash: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation SetOverwriteCodeHash($orderId: uuid!, $hash: String!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { delivery_overwrite_code_hash: $hash }
        ) { id }
      }
    `,
      { orderId, hash }
    );
  }

  private async retryCashDeliveryRefusalReimbursement(
    order: Orders,
    agent: { id: string },
    userId: string,
    notes?: string,
    failureReasonId?: string
  ) {
    if (!isCashAtDeliveryOrder(order) || !(order as any).merchant_cash_paid_at) {
      throw new HttpException(
        `Cannot mark delivery as failed in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    const reimbursement = await this.coverCashDeliveryRefusal(order, agent.id, userId, notes);
    // Restore the case if the first attempt stopped after changing the order status.
    // Never overwrite an existing case.
    if (failureReasonId) {
      const existing = await this.hasuraSystemService.executeQuery(
        `query FailedDeliveryCaseExists($orderId: uuid!, $reasonId: uuid!) {
          failed_deliveries(where: { order_id: { _eq: $orderId } }, limit: 1) { id }
          delivery_failure_reasons_by_pk(id: $reasonId) { id }
        }`,
        { orderId: order.id, reasonId: failureReasonId }
      );
      if (
        Array.isArray(existing?.failed_deliveries) &&
        existing.failed_deliveries.length === 0 &&
        existing.delivery_failure_reasons_by_pk
      ) {
        await this.hasuraSystemService.executeMutation(
          `mutation RestoreFailedDeliveryCase($failedDelivery: failed_deliveries_insert_input!) {
            insert_failed_deliveries_one(
              object: $failedDelivery
              on_conflict: { constraint: failed_deliveries_order_id_key, update_columns: [] }
            ) { id }
          }`,
          {
            failedDelivery: {
              order_id: order.id,
              failure_reason_id: failureReasonId,
              notes: notes || null,
              status: 'pending',
            },
          }
        );
      }
    }
    return {
      success: true,
      order,
      ...(reimbursement ? { reimbursement } : {}),
      message: 'Delivery marked as failed',
    };
  }

  private async coverCashDeliveryRefusal(
    order: Orders,
    agentId: string,
    userId: string,
    notes?: string
  ): Promise<CashDeliveryReimbursementSummary | undefined> {
    if (!isCashAtDeliveryOrder(order) || !(order as any).merchant_cash_paid_at) {
      return;
    }
    const merchantCashPaid = resolveOrderMerchantCashAmount(order as any);
    let reimbursement: CashDeliveryReimbursementSummary | undefined;
    if (merchantCashPaid > 0 && !this.agentCashReimbursementsService) {
      throw new Error('Cash at Delivery reimbursement service is unavailable');
    }
    if (this.agentCashReimbursementsService && merchantCashPaid > 0) {
      // Subject to Rendasua approval: open (or return) the single pending
      // reimbursement for this order. The wallet is credited only on approval.
      const row = await this.agentCashReimbursementsService.requestForFailedOrder({
        orderId: order.id,
        agentId,
        merchantCashPaid,
        recordedByUserId: userId,
        notes: notes || 'Cash at Delivery refusal/no-show covered by Rendasua',
      });
      reimbursement = {
        amount: Number(row.amount),
        currency: String(row.currency || order.currency || 'XAF').trim().toUpperCase(),
        status: row.status,
        rejection_reason: row.status === 'rejected' ? row.rejection_reason : null,
      };
    }
    if (this.cashAtPickupService && order.client?.user_id && order.client_id) {
      try {
        await this.cashAtPickupService.recordNoShowStrike({
          userId: order.client.user_id,
          clientId: order.client_id,
          orderId: order.id,
          businessId: order.business_id,
          businessLocationId: order.business_location_id,
          recordedByUserId: userId,
          notes: notes || 'Cash at Delivery client refusal or no-show',
        });
      } catch (strikeErr: any) {
        this.logger.warn(
          `Failed to record buyer cash strike for failed Cash at Delivery order ${order.id}: ${strikeErr?.message}`
        );
      }
    }
    return reimbursement;
  }

  async failDelivery(request: OrderStatusChangeRequest) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can mark deliveries as failed'
    );
    const agent = this.requireAgentRecord(user);

    if (!request.failure_reason_id) {
      throw new HttpException(
        'failure_reason_id is required when marking a delivery as failed',
        HttpStatus.BAD_REQUEST
      );
    }

    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.assigned_agent_id !== agent.id)
      throw new HttpException(
        'Only the assigned agent can mark this delivery as failed',
        HttpStatus.FORBIDDEN
      );
    if (order.current_status === 'failed') {
      return this.retryCashDeliveryRefusalReimbursement(order, agent, user.id, request.notes, request.failure_reason_id);
    }
    if (order.current_status !== 'out_for_delivery')
      throw new HttpException(
        `Cannot mark delivery as failed in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );

    if (
      isCashAtDeliveryOrder(order) &&
      ((order as any).payment_status === 'paid' || (order as any).cash_collected_at)
    ) {
      throw new HttpException(
        'This order is already paid. Refresh the order and try again.',
        HttpStatus.CONFLICT
      );
    }

    // Validate failure reason exists and is active
    const validateFailureReasonQuery = `
      query ValidateFailureReason($reasonId: uuid!) {
        delivery_failure_reasons_by_pk(id: $reasonId) {
          id
          is_active
        }
      }
    `;

    const reasonResult = await this.hasuraSystemService.executeQuery(
      validateFailureReasonQuery,
      { reasonId: request.failure_reason_id }
    );

    if (!reasonResult.delivery_failure_reasons_by_pk) {
      throw new HttpException(
        'Invalid failure reason ID',
        HttpStatus.BAD_REQUEST
      );
    }

    if (!reasonResult.delivery_failure_reasons_by_pk.is_active) {
      throw new HttpException(
        'The selected failure reason is not active',
        HttpStatus.BAD_REQUEST
      );
    }

    // Mark order status as 'failed'
    let replayed = false;
    const updatedOrder = await this.orderStatusService.updateOrderStatus(
      request.orderId,
      'failed',
      {
        agentFailDelivery: { agentId: agent.id },
        onSameStatusReplay: () => {
          replayed = true;
        },
      }
    );
    if (replayed) {
      const fresh = await this.getOrderDetails(request.orderId);
      const current = fresh ?? order;
      if (
        !isCashAtDeliveryOrder(current) ||
        !(current as any).merchant_cash_paid_at
      ) {
        // A concurrent duplicate already marked this delivery as failed.
        return {
          success: true,
          order: current,
          message: 'Delivery marked as failed',
        };
      }
      return this.retryCashDeliveryRefusalReimbursement(
        fresh ?? order,
        agent,
        user.id,
        request.notes,
        request.failure_reason_id
      );
    }

    // Create entry in failed_deliveries table with status 'pending'
    const createFailedDeliveryMutation = `
      mutation CreateFailedDelivery($failedDelivery: failed_deliveries_insert_input!) {
        insert_failed_deliveries_one(object: $failedDelivery) {
          id
          order_id
          failure_reason_id
          notes
          status
          created_at
        }
      }
    `;

    try {
      await this.hasuraSystemService.executeMutation(
        createFailedDeliveryMutation,
        {
          failedDelivery: {
            order_id: request.orderId,
            failure_reason_id: request.failure_reason_id,
            notes: request.notes || null,
            status: 'pending',
          },
        }
      );

      // Create status history entry
      await this.createStatusHistoryEntry(
        request.orderId,
        'failed',
        'Delivery failed',
        'agent',
        user.id,
        request.notes
      );
    } catch (recordError) {
      // The order is already failed: still cover the agent's cash advance.
      try {
        await this.coverCashDeliveryRefusal(order, agent.id, user.id, request.notes);
      } catch (coverError: any) {
        this.logger.error(
          `Could not reimburse failed Cash at Delivery order ${order.id}: ${coverError?.message ?? coverError}`
        );
      }
      throw recordError;
    }

    const reimbursement = await this.coverCashDeliveryRefusal(order, agent.id, user.id, request.notes);

    // Note: Hold release is now handled in the resolution workflow, not here

    return {
      success: true,
      order: updatedOrder,
      ...(reimbursement ? { reimbursement } : {}),
      message: 'Delivery marked as failed',
    };
  }

  async getPickupNoshowPreview(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ) {
    await this.requireBusinessOrderAccess(
      orderId,
      'Only business users can view pickup no-show options',
      'Unauthorized to view pickup no-show options for this order',
      actor
    );
    const order = await this.requireOrder(orderId);
    if (isCashAtPickupOrder(order) && this.cashAtPickupService) {
      const clock = await this.cashAtPickupService.loadCashPickupNoshowClock(
        order as any
      );
      const eligible =
        order.fulfillment_method === 'pickup' &&
        order.current_status === 'ready_for_pickup';
      const reliabilityMap = order.client_id
        ? await this.cashAtPickupService.getBuyerReliabilityMap([
            order.client_id,
          ])
        : new Map();
      const buyerReliability = order.client_id
        ? reliabilityMap.get(order.client_id) ?? null
        : null;
      return {
        success: true,
        ...clock,
        noshowPenalty: 'strike' as const,
        cancellationFee: 0,
        cancellationFeePercent: 0,
        merchantShare: 0,
        depositForfeitAmount: 0,
        canCancel: clock.canCancel && eligible,
        buyer_reliability: buyerReliability,
        pickupReminderLastSentAt:
          (order as any).pickup_reminder_last_sent_at ?? null,
      };
    }
    const clock = await loadPickupNoshowClock(this.hasuraSystemService, order as any, this.logger);
    const quote = await this.quoteNoshowOutcome(order);
    return {
      success: true,
      ...clock,
      ...quote,
      canCancel:
        clock.canCancel &&
        (this.noshowCancelEligible(order) || this.deliveryCookedReady(order)),
      pickupReminderLastSentAt: (order as any).pickup_reminder_last_sent_at ?? null,
    };
  }

  async sendPickupReminder(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ) {
    await this.requireBusinessOrderAccess(
      orderId,
      'Only business users can remind a pickup client',
      'Unauthorized to remind the client for this order',
      actor
    );
    const order = await this.requireOrder(orderId);
    this.assertPickupReady(order);
    if (reminderCoolingDown((order as any).pickup_reminder_last_sent_at)) {
      throw new HttpException(
        'A pickup reminder was sent recently. Try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    const quote = await this.quoteNoshowFee(order);
    await this.notificationsService.sendStorePickupReminderPush({
      clientUserId:
        (order.client as any)?.user_id ?? (order.client as any)?.user?.id,
      orderId: order.id,
      orderNumber: order.order_number,
      preferredLanguage: (order.client as any)?.user?.preferred_language,
      includeWhatsapp: true,
      feePercent: quote.cancellationFeePercent,
    });
    await this.markPickupReminderSent(order.id);
    return { success: true, message: 'Pickup reminder sent' };
  }

  /**
   * Returns the authenticated client's Cash at Pickup standing
   * (strikes in rolling 90 days, open cash orders, cooldown/disabled state).
   */
  async getMyCashPickupStanding() {
    const user = await this.hasuraUserService.getUser();
    if (!user?.id || !user.client?.id) {
      throw new HttpException(
        'Only client users can view Cash at Pickup standing',
        HttpStatus.FORBIDDEN
      );
    }
    if (!this.cashAtPickupService) {
      return {
        success: true,
        standing: {
          eligible: true,
          strikes_90d: 0,
          open_cash_orders: 0,
          max_open_cash_orders: 2,
          cooldown_until: null,
          disabled: false,
        },
      };
    }
    const standing = await this.cashAtPickupService.getBuyerCashStanding({
      userId: user.id,
      clientId: user.client.id,
    });
    return {
      success: true,
      standing: {
        eligible: standing.eligible,
        blocker_code: standing.blockerCode,
        blocker_message: standing.blockerMessage,
        strikes_90d: standing.strikes90d,
        open_cash_orders: standing.openCashOrdersCount,
        max_open_cash_orders: standing.maxOpenCashOrders,
        completed_cash_orders: standing.completedCashOrdersCount,
        cooldown_until: standing.cooldownUntil,
        disabled: standing.disabled,
      },
    };
  }

  /**
   * Merchant or authorized delegate confirms receiving cash for a Cash at Pickup
   * order. Completes the order with $0 commission, $0 service fee, and zero
   * wallet/payout ledger movement. Applies 5-completed-order strike forgiveness.
   */
  async completeCashPickupOrder(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ) {
    const userId = await this.requireBusinessOrderAccess(
      orderId,
      'Only business users can complete Cash at Pickup orders',
      'Unauthorized to complete this order',
      actor
    );
    const order = await this.requireOrder(orderId);
    if (!isCashAtPickupOrder(order)) {
      throw new HttpException(
        {
          success: false,
          error: 'CASH_AT_PICKUP_REQUIRED',
          message: 'This endpoint is only for Cash at Pickup orders.',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.current_status === 'complete' && (order as any).cash_collected_at) {
      return {
        success: true,
        already_complete: true,
        order,
        cash_collected_at: (order as any).cash_collected_at,
        cash_collected_by_user_id: (order as any).cash_collected_by_user_id,
        strike_forgiven: false,
      };
    }
    if (order.current_status !== 'ready_for_pickup') {
      throw new HttpException(
        {
          success: false,
          error: 'ORDER_NOT_READY_FOR_PICKUP',
          message: `Cash at Pickup order must be ready_for_pickup to complete (currently ${order.current_status}).`,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    await this.orderStatusService.updateOrderStatus(
      orderId,
      'complete',
      actor,
      { viaCashPickupCompleteEndpoint: true }
    );

    const cashCollectedAt = new Date().toISOString();
    const updatedRes = await this.hasuraSystemService.executeMutation(
      `
      mutation MarkCashPickupCollected(
        $orderId: uuid!
        $cashCollectedAt: timestamptz!
        $collectedByUserId: uuid!
      ) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            payment_status: "paid"
            cash_collected_at: $cashCollectedAt
            cash_collected_by_user_id: $collectedByUserId
          }
        ) {
          id
          order_number
          current_status
          payment_status
          payment_method
          cash_collected_at
          cash_collected_by_user_id
          completed_at
        }
      }
      `,
      {
        orderId,
        cashCollectedAt,
        collectedByUserId: userId,
      }
    );

    try {
      await this.createStatusHistoryEntry(
        orderId,
        'complete',
        'Cash received at pickup',
        'business',
        userId
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to write cash pickup completion history for ${orderId}: ${error?.message}`
      );
    }

    try {
      await this.updateInventoryOnCompletion(order.order_items || []);
    } catch (error: any) {
      this.logger.error(
        `Failed to update inventory after cash pickup completion for ${orderId}: ${error?.message}`
      );
    }

    let strikeForgiven = false;
    const clientUserId =
      (order.client as any)?.user_id ?? (order.client as any)?.user?.id;
    if (this.cashAtPickupService && clientUserId && order.client_id) {
      try {
        const res =
          await this.cashAtPickupService.applyCompletedOrderForgiveness({
            userId: clientUserId,
            clientId: order.client_id,
          });
        strikeForgiven = res.forgiven;
      } catch (error: any) {
        this.logger.warn(
          `Cash pickup strike forgiveness skipped for ${orderId}: ${error?.message}`
        );
      }
    }

    return {
      success: true,
      already_complete: false,
      order: updatedRes?.update_orders_by_pk ?? order,
      cash_collected_at: cashCollectedAt,
      cash_collected_by_user_id: userId,
      strike_forgiven: strikeForgiven,
    };
  }

  /**
   * Marks an unpaid Cash at Pickup order in ready_for_pickup as no-show after
   * the food (45 min) or retail (2h) grace window, releases inventory, and
   * records a rolling 90-day buyer no-show strike. Zero wallet/refund movement.
   */
  private async markCashPickupNoShow(
    order: Orders,
    request: { orderId: string; failure_reason_id?: string; notes?: string },
    userId: string,
    actor?: AuthorizedBusinessActor
  ) {
    const existing = await this.findFailedPickupByOrderId(order.id);
    if (order.current_status === 'failed' && existing) {
      return {
        success: true,
        order,
        refund_amount: 0,
        fee_retained: 0,
        message: 'Cash at Pickup order already marked as no-show',
      };
    }
    if (order.current_status !== 'ready_for_pickup') {
      throw new HttpException(
        `Cannot mark Cash at Pickup order as no-show in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    if (!this.cashAtPickupService) {
      throw new HttpException(
        'Cash at Pickup service is unavailable',
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    const clock = await this.cashAtPickupService.loadCashPickupNoshowClock(
      order as any
    );
    if (!clock.canCancel) {
      const when = clock.opensAt ? ` after ${clock.opensAt}` : '';
      throw new HttpException(
        {
          success: false,
          error: 'CASH_PICKUP_NOSHOW_WINDOW_NOT_OPEN',
          message: `This Cash at Pickup order can be marked as no-show only after ${clock.graceMinutes} minutes in ready_for_pickup${when}`,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    if (request.failure_reason_id) {
      await this.assertActivePickupFailureReason(request.failure_reason_id);
      if (!existing) {
        await this.insertFailedPickupRecord({
          orderId: order.id,
          businessId: order.business_id,
          reasonId: request.failure_reason_id,
          notes: request.notes,
          refundAmount: 0,
          feeRetained: 0,
          currency: order.currency,
          fulfillmentMethod: order.fulfillment_method ?? null,
        });
      }
    }

    let updatedOrder;
    try {
      updatedOrder = await this.orderStatusService.updateOrderStatus(
        order.id,
        'failed',
        actor,
        { viaFailPickupEndpoint: true }
      );
    } catch (error: any) {
      if (request.failure_reason_id && !existing) {
        await this.deleteFailedPickupByOrderId(order.id);
      }
      throw error;
    }

    try {
      await this.createStatusHistoryEntry(
        order.id,
        'failed',
        'Cash at Pickup no-show',
        'business',
        userId,
        request.notes
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to write cash pickup no-show history for ${order.id}: ${error?.message}`
      );
    }

    try {
      await this.updateReservedQuantities(order.order_items || [], 'decrement');
    } catch (error: any) {
      this.logger.error(
        `Failed to release reserved inventory after cash pickup no-show for ${order.id}: ${error?.message}`
      );
    }

    const clientUserId =
      (order.client as any)?.user_id ?? (order.client as any)?.user?.id;
    let strikeResult: {
      id: string;
      strikes_90d: number;
      penalty: string;
      cooldown_until: string | null;
    } | null = null;
    if (clientUserId && order.client_id) {
      const recorded = await this.cashAtPickupService.recordNoShowStrike({
        orderId: order.id,
        userId: clientUserId,
        clientId: order.client_id,
        businessId: order.business_id,
        businessLocationId: order.business_location_id,
        recordedByUserId: userId,
        notes: request.notes,
      });
      strikeResult = {
        id: recorded.strikeId,
        strikes_90d: recorded.strikes90d,
        penalty: recorded.penalty,
        cooldown_until: recorded.cooldownUntil,
      };
    }

    return {
      success: true,
      order: updatedOrder,
      refund_amount: 0,
      fee_retained: 0,
      strike: strikeResult,
      message: 'Cash at Pickup order marked as no-show',
    };
  }

  /**
   * Client submits a 24-hour dispute against a recorded Cash at Pickup no-show strike.
   */
  async disputeCashPickupStrike(orderId: string, notes: string) {
    const user = await this.hasuraUserService.getUser();
    if (!user?.id) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }
    if (!this.cashAtPickupService) {
      throw new HttpException(
        'Cash at Pickup service is unavailable',
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }
    return this.cashAtPickupService.disputeNoShowStrike({
      orderId,
      userId: user.id,
      notes,
    });
  }

  async cancelUncollectedPickup(
    request: {
      orderId: string;
      failure_reason_id: string;
      notes?: string;
    },
    actor?: AuthorizedBusinessActor
  ) {
    const userId = await this.requireBusinessOrderAccess(
      request.orderId,
      'Only business users can cancel an uncollected pickup',
      'Unauthorized to cancel this pickup',
      actor
    );
    const order = await this.requireOrder(request.orderId);
    if (isCashAtPickupOrder(order)) {
      return this.markCashPickupNoShow(order, request, userId, actor);
    }
    const resumed = await this.resumeNoshowDepositForfeit(order);
    if (resumed) return resumed;
    if (this.isCookedFailPickupOrder(order)) return this.failPickup(request, actor);
    this.assertNoshowCancellable(order);
    await this.requireNoshowWindow(order);
    return this.commitUncollectedPickupCancel(order, request, userId);
  }

  async failPickup(
    request: {
      orderId: string;
      failure_reason_id: string;
      notes?: string;
    },
    actor?: AuthorizedBusinessActor
  ) {
    const userId = await this.requireBusinessOrderAccess(
      request.orderId,
      'Only business users can mark pickups as failed',
      'Unauthorized to fail pickup for this order',
      actor
    );
    if (!request.failure_reason_id) {
      throw new HttpException(
        'failure_reason_id is required when marking a pickup as failed',
        HttpStatus.BAD_REQUEST
      );
    }

    const order = await this.getOrderDetails(request.orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (isCashAtPickupOrder(order)) {
      return this.markCashPickupNoShow(order, request, userId, actor);
    }

    const existing = await this.findFailedPickupByOrderId(request.orderId);
    if (order.current_status === 'failed' && existing) {
      return {
        success: true,
        order,
        refund_amount: existing.refund_amount,
        fee_retained: existing.fee_retained,
        message: 'Pickup already marked as failed',
      };
    }

    if (order.current_status === 'failed' && !existing) {
      return this.repairFailedPickupWithoutRecord(
        order,
        request,
        await this.resolveFailPickupAmounts({
          ...order,
          current_status: 'ready_for_pickup',
        } as Orders)
      );
    }

    this.assertCookedFoodFailPickupEligible(order);
    await this.requireNoshowWindow(order);
    await this.assertActivePickupFailureReason(request.failure_reason_id);

    const { feeRetained, refundAmount } =
      await this.resolveFailPickupAmounts(order);
    await this.releaseStripeAuthorizationIfNeeded(order);

    return this.commitFailPickup({
      order,
      request,
      userId,
      feeRetained,
      refundAmount,
      existing,
      actor,
    });
  }

  private async commitFailPickup(params: {
    order: Orders;
    request: { orderId: string; failure_reason_id: string; notes?: string };
    userId: string;
    feeRetained: number;
    refundAmount: number;
    existing: { id: string } | null;
    actor?: AuthorizedBusinessActor;
  }) {
    const { order, request, userId, feeRetained, refundAmount, existing, actor } =
      params;
    if (!existing) {
      await this.insertFailedPickupRecord({
        orderId: request.orderId,
        businessId: order.business_id,
        reasonId: request.failure_reason_id,
        notes: request.notes,
        refundAmount,
        feeRetained,
        currency: order.currency,
        fulfillmentMethod: order.fulfillment_method ?? null,
      });
    }

    const previousStatus = order.current_status;
    let updatedOrder;
    try {
      updatedOrder = await this.orderStatusService.updateOrderStatus(
        request.orderId,
        'failed',
        actor,
        { viaFailPickupEndpoint: true }
      );
    } catch (error: any) {
      if (!existing) {
        await this.deleteFailedPickupByOrderId(request.orderId);
      }
      throw error;
    }

    await this.finishFailPickupSideEffects(
      order,
      request.orderId,
      previousStatus,
      userId,
      request.notes
    );

    return {
      success: true,
      order: updatedOrder,
      refund_amount: refundAmount,
      fee_retained: feeRetained,
      message: 'Pickup marked as failed',
    };
  }

  private async repairFailedPickupWithoutRecord(
    order: Orders,
    request: { orderId: string; failure_reason_id: string; notes?: string },
    amounts: { feeRetained: number; refundAmount: number }
  ) {
    await this.assertActivePickupFailureReason(request.failure_reason_id);
    await this.insertFailedPickupRecord({
      orderId: request.orderId,
      businessId: order.business_id,
      reasonId: request.failure_reason_id,
      notes: request.notes,
      refundAmount: amounts.refundAmount,
      feeRetained: amounts.feeRetained,
      currency: order.currency,
      fulfillmentMethod: order.fulfillment_method ?? null,
    });
    try {
      await this.orderQueueService.sendOrderCancelledMessage(
        request.orderId,
        'business',
        CLIENT_NO_SHOW_REASON,
        'ready_for_pickup',
        `order.cancelled:${request.orderId}`
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to enqueue fail-pickup refund for ${request.orderId}: ${error?.message}`
      );
    }
    await this.handleNoshowDeposit(
      order,
      request.orderId,
      'ready_for_pickup',
      request.notes
    );
    return {
      success: true,
      order,
      refund_amount: amounts.refundAmount,
      fee_retained: amounts.feeRetained,
      message: 'Pickup marked as failed',
    };
  }

  private async findFailedPickupByOrderId(orderId: string): Promise<{
    id: string;
    refund_amount: number;
    fee_retained: number;
  } | null> {
    const result = await this.hasuraSystemService.executeQuery(
      `
      query FailedPickupByOrder($orderId: uuid!) {
        failed_pickups(where: { order_id: { _eq: $orderId } }, limit: 1) {
          id
          refund_amount
          fee_retained
        }
      }
      `,
      { orderId }
    );
    return result.failed_pickups?.[0] ?? null;
  }

  private async assertActivePickupFailureReason(reasonId: string): Promise<string> {
    const reasonResult = await this.hasuraSystemService.executeQuery(
      `
      query ValidatePickupFailureReason($reasonId: uuid!) {
        pickup_failure_reasons_by_pk(id: $reasonId) {
          id
          is_active
          reason_en
        }
      }
      `,
      { reasonId }
    );
    const reason = reasonResult.pickup_failure_reasons_by_pk;
    if (!reason) {
      throw new HttpException(
        'Invalid failure reason ID',
        HttpStatus.BAD_REQUEST
      );
    }
    if (!reason.is_active) {
      throw new HttpException(
        'The selected failure reason is not active',
        HttpStatus.BAD_REQUEST
      );
    }
    return reason.reason_en || 'Client no-show';
  }

  private async resolveFailPickupAmounts(order: Orders): Promise<{
    feeRetained: number;
    refundAmount: number;
  }> {
    const quote = await this.quoteNoshowFee(order);
    return { feeRetained: quote.cancellationFee, refundAmount: quote.refundAmount };
  }

  private toPolicyOrder(order: Orders) {
    const countryCode =
      (order.business_location as any)?.address?.country ??
      (order as any).business_location?.country_code ??
      null;
    return {
      id: order.id,
      current_status: order.current_status,
      assigned_agent_id: order.assigned_agent_id,
      total_amount: order.total_amount,
      currency: order.currency,
      payment_source: (order as any).payment_source,
      payment_status: order.payment_status,
      payment_timing: (order as any).payment_timing,
      pay_after_merchant_confirm: (order as any).pay_after_merchant_confirm,
      is_cooked_food_pickup: (order as any).is_cooked_food_pickup,
      base_delivery_fee: order.base_delivery_fee,
      per_km_delivery_fee: order.per_km_delivery_fee,
      delivery_fee_waived: (order as any).delivery_fee_waived,
      tax_amount: order.tax_amount,
      service_fee: order.service_fee,
      business_location: { country_code: countryCode },
    };
  }

  private async insertFailedPickupRecord(params: {
    orderId: string;
    businessId: string;
    reasonId: string;
    notes?: string;
    refundAmount: number;
    feeRetained: number;
    currency: string;
    fulfillmentMethod: string | null;
  }): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation CreateFailedPickup($failedPickup: failed_pickups_insert_input!) {
        insert_failed_pickups_one(object: $failedPickup) {
          id
          order_id
        }
      }
      `,
      {
        failedPickup: {
          order_id: params.orderId,
          business_id: params.businessId,
          reason_id: params.reasonId,
          notes: params.notes || null,
          status: 'completed',
          refund_amount: params.refundAmount,
          fee_retained: params.feeRetained,
          currency: params.currency,
          fulfillment_method: params.fulfillmentMethod,
        },
      }
    );
  }

  private async deleteFailedPickupByOrderId(orderId: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `
        mutation DeleteFailedPickup($orderId: uuid!) {
          delete_failed_pickups(where: { order_id: { _eq: $orderId } }) {
            affected_rows
          }
        }
        `,
        { orderId }
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to roll back failed_pickups for ${orderId}: ${error?.message}`
      );
    }
  }

  private async finishFailPickupSideEffects(
    order: Orders,
    orderId: string,
    previousStatus: string,
    userId: string,
    notes?: string
  ): Promise<void> {
    try {
      await this.createStatusHistoryEntry(
        orderId,
        'failed',
        'Pickup failed',
        'business',
        userId,
        notes
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to write fail-pickup history for ${orderId}: ${error?.message}`
      );
    }

    try {
      await this.updateReservedQuantities(order.order_items || [], 'decrement');
    } catch (error: any) {
      this.logger.error(
        `Failed to update reserved quantities after fail pickup: ${error?.message}`
      );
    }

    try {
      await this.purchaseCreditsService?.restore(orderId);
    } catch (error: any) {
      this.logger.warn(
        `Purchase credit restore failed for ${orderId}: ${error?.message}`
      );
    }

    try {
      await this.orderQueueService.sendOrderCancelledMessage(
        orderId,
        'business',
        CLIENT_NO_SHOW_REASON,
        previousStatus,
        `order.cancelled:${orderId}`
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to enqueue fail-pickup refund for ${orderId}: ${error?.message}`
      );
    }
    await this.handleNoshowDeposit(order, orderId, previousStatus, notes);
  }

  private assertCookedFoodFailPickupEligible(order: Orders): void {
    if (order.current_status !== 'ready_for_pickup') {
      throw new HttpException(
        `Cannot mark pickup as failed in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    const payment = (order.payment_status || '').toLowerCase();
    if (payment !== 'paid' && payment !== 'authorized') {
      throw new HttpException(
        'Order must be paid before marking pickup as failed',
        HttpStatus.BAD_REQUEST
      );
    }
    const cooked =
      (order as any).is_cooked_food_pickup === true ||
      ((order as any).pay_after_merchant_confirm === true &&
        isCookedFoodOrderSnapshot(order as any)) ||
      isCookedFoodFulfillmentOrder({
        fulfillmentMethod: order.fulfillment_method,
        itemFlags: (order.order_items || []).map((oi: any) => ({
          is_cooked_food: oi.is_cooked_food ?? oi.item?.is_cooked_food,
        })),
      });
    if (!cooked) {
      throw new HttpException(
        'Fail pickup is only available for cooked-food orders',
        HttpStatus.BAD_REQUEST
      );
    }
    if (
      order.fulfillment_method === 'delivery' &&
      order.assigned_agent_id
    ) {
      throw new HttpException(
        'Use fail delivery after an agent is assigned',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async requireOrder(orderId: string): Promise<Orders> {
    const order = await this.getOrderDetails(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    return order;
  }

  private async requireNoshowWindow(order: Orders) {
    const clock = await loadPickupNoshowClock(
      this.hasuraSystemService,
      order as any,
      this.logger
    );
    assertNoshowWindowOpen(clock);
    return clock;
  }

  private paidPickupReady(order: Orders): boolean {
    if (order.fulfillment_method !== 'pickup') return false;
    if (order.current_status !== 'ready_for_pickup') return false;
    const payment = (order.payment_status || '').toLowerCase();
    return payment === 'paid' || payment === 'authorized';
  }

  private deliveryCookedReady(order: Orders): boolean {
    if (order.fulfillment_method !== 'delivery' || order.assigned_agent_id) return false;
    if (!this.isCookedFailPickupOrder(order)) return false;
    const payment = (order.payment_status || '').toLowerCase();
    return payment === 'paid' || payment === 'authorized';
  }

  private assertPickupReady(order: Orders): void {
    if (order.fulfillment_method === 'pickup' && order.current_status === 'ready_for_pickup') {
      return;
    }
    throw new HttpException(
      'Pickup reminders are only for orders that are ready for pickup',
      HttpStatus.BAD_REQUEST
    );
  }

  /** Classic MoMo pay-at-pickup / pay-at-delivery (not cooked pay-after-confirm). */
  private isClassicDeferredPayment(order: Orders): boolean {
    const timing = (order as any).payment_timing;
    return (
      (timing === 'pay_at_pickup' || timing === 'pay_at_delivery') &&
      (order as any).pay_after_merchant_confirm !== true
    );
  }

  /**
   * Unpaid pay-at-pickup order whose reservation deposit is captured and still
   * held, ready, not collected. The deposit is the only no-show penalty here.
   */
  private unpaidDepositPickupReady(order: Orders): boolean {
    if (order.fulfillment_method !== 'pickup') return false;
    if (order.current_status !== 'ready_for_pickup') return false;
    if ((order as any).payment_timing !== 'pay_at_pickup') return false;
    if ((order as any).pay_after_merchant_confirm === true) return false;
    const payment = (order.payment_status || '').toLowerCase();
    if (payment !== 'pending' && payment !== 'pending_payment') return false;
    return (
      (order as any).deposit_status === 'paid' &&
      Number((order as any).deposit_amount) > 0
    );
  }

  /**
   * Goods no-show cancel:
   * - paid pay-now pickup (percent fee, client refunded the rest), or
   * - unpaid pay-at-pickup with a held deposit (deposit forfeited, no fee).
   * Never a paid classic pay-at-pickup/delivery order: settlement already
   * consumed its deposit and paid the merchant (QA #459 B-1 / N-3).
   */
  private noshowCancelEligible(order: Orders): boolean {
    if (this.unpaidDepositPickupReady(order)) return true;
    return this.paidPickupReady(order) && !this.isClassicDeferredPayment(order);
  }

  private assertNoshowCancellable(order: Orders): void {
    if (this.noshowCancelEligible(order)) return;
    if (this.paidPickupReady(order)) {
      throw new HttpException(
        'This order was already paid at pickup, so it cannot be cancelled as a no-show. Use a refund instead.',
        HttpStatus.BAD_REQUEST
      );
    }
    throw new HttpException(
      'Only a ready pickup that is paid, or a pay-at-pickup order with a paid reservation deposit, can be cancelled as a no-show',
      HttpStatus.BAD_REQUEST
    );
  }

  /** Fee/refund preview; the deposit case keeps the deposit instead of a fee. */
  private async quoteNoshowOutcome(order: Orders) {
    if (this.unpaidDepositPickupReady(order)) {
      return {
        cancellationFee: 0,
        cancellationFeePercent: 0,
        merchantShare: 0,
        platformShare: 0,
        refundAmount: 0,
        currency: order.currency,
        depositForfeitAmount: Number((order as any).deposit_amount) || 0,
        noshowPenalty: 'deposit' as const,
      };
    }
    const quote = await this.quoteNoshowFee(order);
    return {
      ...quote,
      depositForfeitAmount: 0,
      noshowPenalty: quote.cancellationFee > 0 ? ('fee' as const) : ('none' as const),
    };
  }

  private isCookedFailPickupOrder(order: Orders): boolean {
    if (order.current_status !== 'ready_for_pickup') return false;
    return (
      (order as any).is_cooked_food_pickup === true ||
      ((order as any).pay_after_merchant_confirm === true &&
        isCookedFoodOrderSnapshot(order as any)) ||
      isCookedFoodFulfillmentOrder({
        fulfillmentMethod: order.fulfillment_method,
        itemFlags: (order.order_items || []).map((oi: any) => ({
          is_cooked_food: oi.is_cooked_food ?? oi.item?.is_cooked_food,
        })),
      })
    );
  }

  private async quoteNoshowFee(order: Orders) {
    return this.cancellationPolicyService.quoteNoshowFee(this.toPolicyOrder(order));
  }

  private async markPickupReminderSent(orderId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation MarkPickupReminderSent($id: uuid!, $at: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: { pickup_reminder_last_sent_at: $at }
        ) { id }
      }
      `,
      { id: orderId, at: new Date().toISOString() }
    );
  }

  private async commitUncollectedPickupCancel(
    order: Orders,
    request: { orderId: string; failure_reason_id: string; notes?: string },
    actorUserId?: string
  ) {
    const reason = await this.assertActivePickupFailureReason(
      request.failure_reason_id
    );
    const quote = await this.quoteNoshowOutcome(order);
    await this.releaseStripeAuthorizationIfNeeded(order);
    const previousStatus = order.current_status;
    
    const eligibleFromStatuses = ['ready_for_pickup'];
    const casSuccess = await this.casCancelUncollectedPickup(
      request.orderId,
      eligibleFromStatuses
    );
    if (!casSuccess) {
      throw new HttpException(
        'Order status has changed. Only orders in ready_for_pickup status can be cancelled as uncollected.',
        HttpStatus.CONFLICT
      );
    }
    
    const updatedOrder = { 
      id: request.orderId, 
      current_status: 'cancelled' as const 
    };
    await this.finishNoshowCancel(
      order,
      request,
      previousStatus,
      reason,
      actorUserId
    );
    return {
      success: true,
      order: updatedOrder,
      refund_amount: quote.refundAmount,
      fee_retained: quote.cancellationFee,
      merchant_share: quote.merchantShare,
      deposit_forfeit_amount: quote.depositForfeitAmount,
      message: 'Pickup cancelled because the client did not collect it',
    };
  }

  private async casCancelUncollectedPickup(
    orderId: string,
    eligibleFromStatuses: string[]
  ): Promise<boolean> {
    const result = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(
      `
      mutation CasCancelUncollectedPickup(
        $orderId: uuid!
        $eligibleFromStatuses: [order_status!]!
        $now: timestamptz!
      ) {
        update_orders(
          where: {
            id: { _eq: $orderId }
            current_status: { _in: $eligibleFromStatuses }
          }
          _set: {
            current_status: cancelled
            updated_at: $now
          }
        ) { affected_rows }
      }
      `,
      {
        orderId,
        eligibleFromStatuses,
        now: new Date().toISOString(),
      }
    );
    return (result?.update_orders?.affected_rows ?? 0) === 1;
  }

  private async finishNoshowCancel(
    order: Orders,
    request: { orderId: string; notes?: string },
    previousStatus: string,
    reason: string,
    actorUserId?: string
  ): Promise<void> {
    const userId = actorUserId ?? (await this.resolveOptionalUserId());
    const detail = [reason, request.notes].filter(Boolean).join('. ');
    await this.createStatusHistoryEntry(
      request.orderId,
      'cancelled',
      'Client did not pick up',
      'business',
      userId ?? undefined,
      detail
    );
    await this.runOrderCancellationSideEffects(
      order,
      request.orderId,
      previousStatus,
      'business',
      request.notes,
      CLIENT_NO_SHOW_REASON,
      userId ?? undefined
    );
  }

  private businessMayCancelDeferredUncollectedOrder(order: Orders): boolean {
    const timing = (
      order as Orders & { payment_timing?: string | null }
    ).payment_timing;
    if (timing !== 'pay_at_delivery' && timing !== 'pay_at_pickup')
      return false;
    const ps = order.payment_status;
    if (ps !== 'pending' && ps !== 'pending_payment') return false;
    const terminal = new Set([
      'cancelled',
      'refunded',
      'complete',
      'refund_requested',
      'refund_approved_full',
      'refund_approved_partial',
      'refund_approved_replace',
      'refund_rejected',
    ]);
    return !terminal.has(order.current_status);
  }

  private businessMayCancelOrder(order: Orders): boolean {
    // Cooked-food only (line snapshots): the kitchen already cooked once paid.
    if (
      (order as any).pay_after_merchant_confirm === true &&
      isCookedFoodOrderSnapshot(order as any)
    ) {
      const payment = ((order as any).payment_status || '').toLowerCase();
      if (payment === 'paid' || payment === 'authorized') {
        const status = order.current_status;
        if (
          status === 'confirmed' ||
          status === 'preparing' ||
          status === 'ready_for_pickup'
        ) {
          return false;
        }
      }
    }
    const early = [
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
    ];
    if (early.includes(order.current_status)) return true;
    return this.businessMayCancelDeferredUncollectedOrder(order);
  }

  async cancelOrder(
    request: OrderStatusChangeRequest,
    actor?: AuthorizedBusinessActor
  ) {
    // Validate required cancellation reason
    if (!request.cancellationReasonId) {
      throw new HttpException(
        'cancellationReasonId is required for order cancellation',
        HttpStatus.BAD_REQUEST
      );
    }

    if (actor) {
      await this.requireBusinessOrderAccess(
        request.orderId,
        'Only business users can cancel orders',
        'Unauthorized to cancel this order',
        actor
      );
    }
    const user = actor
      ? ({
          id: actor.userId,
          business: { id: actor.businessId, user_id: actor.userId },
          active_persona: 'business',
        } as any)
      : await this.hasuraUserService.getUser();

    // Allow both business users and clients to cancel orders
    if (!isActivePersona(user, 'business') && !isActivePersona(user, 'client'))
      throw new HttpException(
        'Only business users and clients can cancel orders',
        HttpStatus.FORBIDDEN
      );

    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);

    // Check authorization - business can cancel their orders, client can cancel their own orders
    const isBusinessOwner = actor
      ? true
      : isActivePersona(user, 'business') && order.business.user_id === user.id;
    const isOrderOwner =
      isActivePersona(user, 'client') &&
      order.client?.user_id === user.id;

    if (!isBusinessOwner && !isOrderOwner)
      throw new HttpException(
        'Unauthorized to cancel this order',
        HttpStatus.FORBIDDEN
      );

    // Client can only cancel when order is not yet assigned to an agent,
    // except for deferred pay-after-agent-assigned orders that are still unpaid.
    const canClientCancelUnpaidAssigned =
      isOrderOwner &&
      !!order.assigned_agent_id &&
      isPayAfterAgentAssignedUnpaid(order as any);
    if (isOrderOwner && order.assigned_agent_id && !canClientCancelUnpaidAssigned) {
      throw new HttpException(
        'Cannot cancel order that has been assigned to a delivery agent',
        HttpStatus.BAD_REQUEST
      );
    }

    const clientCancellableStatuses = [
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      ...(canClientCancelUnpaidAssigned ? ['assigned_to_agent'] : []),
    ];
    const mayCancel = isBusinessOwner
      ? this.businessMayCancelOrder(order)
      : clientCancellableStatuses.includes(order.current_status);

    if (!mayCancel) {
      const resumed = isOrderOwner
        ? await this.resumeClientDepositForfeit(order)
        : null;
      if (resumed) return resumed;
      throw new HttpException(
        `Cannot cancel order in ${order.current_status} status. Orders can only be cancelled before pickup by delivery agent.`,
        HttpStatus.BAD_REQUEST
      );
    }
    if (isCashDeliveryMerchantCashPaid(order as any)) {
      throw cashDeliveryMerchantCashPaidError();
    }

    // Create appropriate status history entry based on who cancelled
    const cancelledBy = isBusinessOwner ? 'business' : 'client';
    const cancelMessage = isBusinessOwner
      ? 'Order cancelled by business'
      : 'Order cancelled by client';

    const previousStatus = order.current_status;

    // Compare-and-set (#498): the conditional update only matches the status
    // validated above, and cancelled → cancelled is refused. A concurrent loser
    // gets 409 here, before any write, event, stock release, ledger move,
    // Stripe release or notification. The winner emits order.status.updated
    // (notifications) exactly once.
    const updatedOrder = await this.orderStatusService.updateOrderStatus(
      request.orderId,
      'cancelled',
      actor,
      { viaCancelEndpoint: true, expectedFromStatus: previousStatus }
    );

    // Only the CAS winner releases the Stripe authorization.
    await this.releaseStripeAuthorizationIfNeeded(order);
    await this.supersedePendingOrderTxsOnCancel(order);

    // Persist cancellation metadata on the orders row
    try {
      await this.hasuraSystemService.executeMutation(
        `
        mutation SetCancellationFields(
          $orderId: uuid!,
          $cancelledBy: String!,
          $cancelledAt: timestamptz!,
          $cancellationReasonId: Int!,
          $cancellationNotes: String
        ) {
          update_orders_by_pk(
            pk_columns: { id: $orderId },
            _set: {
              cancelled_by: $cancelledBy,
              cancelled_at: $cancelledAt,
              cancellation_reason_id: $cancellationReasonId,
              cancellation_notes: $cancellationNotes
            }
          ) { id }
        }
        `,
        {
          orderId: request.orderId,
          cancelledBy,
          cancelledAt: new Date().toISOString(),
          cancellationReasonId: request.cancellationReasonId,
          cancellationNotes: request.notes ?? null,
        }
      );
    } catch (error) {
      this.logger.error(
        `Failed to persist cancellation metadata: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    await this.createStatusHistoryEntry(
      request.orderId,
      'cancelled',
      cancelMessage,
      cancelledBy,
      user.id,
      request.notes
    );

    if (canClientCancelUnpaidAssigned) {
      await this.orderPickupMonitorService
        .clearMonitoring(request.orderId)
        .catch(() => undefined);
      await this.releaseAgentHoldOnUnpaidCancel(order);
    }

    await this.runOrderCancellationSideEffects(
      order,
      request.orderId,
      previousStatus,
      cancelledBy,
      request.notes
    );

    if (isBusinessOwner && previousStatus === 'pending') {
      try {
        await this.orderAcceptanceService.recordMerchantCancelOfPending(
          order.business_id
        );
      } catch (error: any) {
        this.logger.warn(
          `Failed to record merchant cancel reliability: ${error?.message}`
        );
      }
    }

    return {
      success: true,
      order: updatedOrder,
      message: 'Order cancelled successfully',
    };
  }

  /**
   * #627 C2: the cancel write is a compare-and-set on `expectedFromStatus` (the status
   * the caller validated; defaults to the one read here), so a concurrent change gets
   * 409 before the card authorisation is released or anything else runs.
   *
   * #627 C4/C7: after the status CAS, every step runs on its own, keyed by a durable
   * per-step marker (admin-cancel-progress.ts). A failed step never stops the others;
   * it is alerted and listed in failedSteps (names only). A retry of this endpoint on
   * the cancelled order resumes only the steps not yet done, one resume at a time.
   */
  async cancelOrderAsAdmin(orderId: string, notes?: string, expectedFromStatus?: string) {
    const existing = await loadAdminCancelProgress(this.hasuraSystemService, orderId);
    if (existing) {
      // A full-refund cancel is resumed through its own endpoint only.
      if (progressKind(existing.payload) !== 'admin_cancel') throw adminPrePickupRefusal('cancelled');
      const { failed, notStarted } = await this.resumeAdminCancel(orderId, existing);
      return this.adminCancelResult(orderId, failed, true, notStarted);
    }
    const order = await this.requireCancellableAdminOrder(orderId);
    const adminUserId = await this.resolveOptionalUserId();
    const ctx: AdminCancelContext = {
      kind: 'admin_cancel',
      order,
      previousStatus: order.current_status,
      adminUserId,
      notes,
    };
    const { failed, notStarted } = await this.startAdminCancelSteps(ctx, expectedFromStatus ?? order.current_status);
    return this.adminCancelResult(orderId, failed, false, notStarted);
  }

  /**
   * QA #642 M1: the progress row (all steps pending, this caller's lease,
   * statusCancelled=false) is written BEFORE the status CAS, so a crash right after the
   * order flips to cancelled is still resumable: the retry finds the row. If the row
   * cannot be written, nothing is cancelled (503). If the status CAS loses (a concurrent
   * call, or the status moved), our row is deleted and the CAS error (409) propagates.
   */
  private async startAdminCancelSteps(ctx: AdminCancelContext, expectedFromStatus: string): Promise<AdminCancelRun> {
    const owner = randomUUID();
    let row: AdminCancelProgressRow;
    try {
      row = await insertAdminCancelProgress(this.hasuraSystemService, ctx.order.id, ctx.adminUserId, {
        version: 1,
        kind: ctx.kind,
        previousStatus: ctx.previousStatus,
        notes: ctx.notes ?? null,
        adminUserId: ctx.adminUserId,
        steps: Object.fromEntries(stepsForKind(ctx.kind).map((n) => [n, 'pending'])) as AdminCancelProgress['steps'],
        leaseOwner: owner,
        leaseUntil: new Date(Date.now() + ADMIN_CANCEL_LEASE_MS).toISOString(),
        statusCancelled: false,
      });
    } catch (error: unknown) {
      // QA #642 r2 N1: the partial unique index lets one progress row exist per order;
      // a duplicate means another request holds this cancel. Nothing is deleted.
      if (isUniqueViolation(error)) {
        throw new HttpException('This order is already being cancelled by another request', HttpStatus.CONFLICT);
      }
      this.logger.error(`Admin cancel of ${ctx.order.id}: progress row not written: ${safeErrorMessage(error)}`);
      throw new HttpException('Could not start the cancellation; nothing was changed. Retry.', HttpStatus.SERVICE_UNAVAILABLE);
    }
    try {
      // Status CAS, stamping this row's id as the ownership token in the same UPDATE.
      await this.markOrderCancelledAsSystem(ctx.order.id, expectedFromStatus, row.id);
    } catch (error: unknown) {
      await this.discardAdminCancelProgress(ctx, row);
      throw error;
    }
    return this.afterStatusCas(ctx, row, owner);
  }

  /**
   * QA #642 r2 N3: the order IS cancelled by us. Record that on the row (retry once on
   * failure). If it still cannot be recorded, alert and report the steps as not started
   * (no step runs without durable markers); a retry resumes them, since the token on
   * the order proves this cancel set the status.
   */
  private async afterStatusCas(ctx: AdminCancelContext, row: AdminCancelProgressRow, owner: string): Promise<AdminCancelRun> {
    let marked = await this.markStatusCancelled(row).catch(() => null);
    if (!marked) {
      const fresh = await loadAdminCancelProgress(this.hasuraSystemService, ctx.order.id).catch(() => null);
      if (fresh && fresh.id === row.id && fresh.payload.leaseOwner === owner && fresh.payload.statusCancelled === false) {
        marked = await this.markStatusCancelled(fresh).catch(() => null);
      }
    }
    if (!marked) {
      reportMoneyAnomaly(
        this.logger,
        this.adminCancelStepMarker(ctx.kind),
        `Admin cancel of order ${ctx.order.order_number}: the order is cancelled but its progress row ${row.id} could not be updated; no follow-up step ran. Retry the cancel to run them.`,
        { orderId: ctx.order.id, step: 'progressMarker', kind: ctx.kind, rowId: row.id }
      );
      return { failed: [...stepsForKind(ctx.kind)], notStarted: true };
    }
    return { failed: await this.runAdminCancelSteps(ctx, marked, owner), notStarted: false };
  }

  private async markStatusCancelled(row: AdminCancelProgressRow): Promise<AdminCancelProgressRow | null> {
    return casAdminCancelProgress(this.hasuraSystemService, row, {
      ...row.payload,
      statusCancelled: true,
      leaseUntil: new Date(Date.now() + ADMIN_CANCEL_LEASE_MS).toISOString(),
    });
  }

  /** QA #642 r2 N2: the ownership token the admin-cancel status CAS stamped on the order. */
  private async loadAdminCancelToken(orderId: string): Promise<string | null> {
    const res = await this.hasuraSystemService.executeQuery<{ orders_by_pk: { admin_cancel_token: string | null } | null }>(
      `query AdminCancelToken($orderId: uuid!) { orders_by_pk(id: $orderId) { admin_cancel_token } }`,
      { orderId }
    );
    return res?.orders_by_pk?.admin_cancel_token ?? null;
  }

  /** The status CAS never happened for this row: remove it (alert if that fails). */
  private async discardAdminCancelProgress(ctx: AdminCancelContext, row: AdminCancelProgressRow): Promise<void> {
    const ok = await deleteAdminCancelProgress(this.hasuraSystemService, row).catch(() => false);
    if (!ok) {
      reportMoneyAnomaly(
        this.logger,
        this.adminCancelStepMarker(ctx.kind),
        `Admin cancel of order ${ctx.order.order_number}: the status CAS lost but its progress row ${row.id} could not be removed; check the order by hand`,
        { orderId: ctx.order.id, step: 'progressMarker', kind: ctx.kind, rowId: row.id }
      );
    }
  }

  private adminCancelStepMarker(kind: AdminCancelKind): string {
    return kind === 'full_refund' ? ADMIN_FULL_REFUND_STEP_FAILED_MARKER : ADMIN_CANCEL_STEP_FAILED_MARKER;
  }

  /**
   * A retry on an order that already has a progress row: resume what is not done, one
   * resume at a time (lease claimed by CAS). A completed cancel is refused (409).
   */
  private async resumeAdminCancel(
    orderId: string,
    row: AdminCancelProgressRow
  ): Promise<{ ctx: AdminCancelContext } & AdminCancelRun> {
    const order = await this.getOrderDetails(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    // QA #642 r2 N2: a row whose cancel was proven not ours is never resumed.
    if (row.payload.abandoned) throw adminPrePickupRefusal('cancelled');
    if (pendingSteps(row.payload).length === 0) {
      // Completed cancel: nothing left to resume.
      throw adminPrePickupRefusal(order.current_status);
    }
    if (leaseIsLive(row.payload)) {
      throw new HttpException('This cancellation is already being resumed', HttpStatus.CONFLICT);
    }
    const owner = randomUUID();
    const claimed = await casAdminCancelProgress(this.hasuraSystemService, row, {
      ...row.payload,
      leaseOwner: owner,
      leaseUntil: new Date(Date.now() + ADMIN_CANCEL_LEASE_MS).toISOString(),
    });
    if (!claimed) {
      throw new HttpException('This cancellation is already being resumed', HttpStatus.CONFLICT);
    }
    const ctx: AdminCancelContext = {
      kind: progressKind(row.payload),
      order,
      previousStatus: row.payload.previousStatus,
      adminUserId: (await this.resolveOptionalUserId()) ?? row.payload.adminUserId,
      notes: row.payload.notes ?? undefined,
    };
    if (claimed.payload.statusCancelled === false) {
      return { ctx, ...(await this.finishStatusCas(ctx, claimed, owner)) };
    }
    return { ctx, failed: await this.runAdminCancelSteps(ctx, claimed, owner), notStarted: false };
  }

  /**
   * QA #642 M1 / r2 N2: the earlier request died between writing the row and recording
   * that the status CAS was done. No step has run (steps only start once the row says
   * statusCancelled).
   * - Still at previousStatus: the CAS never ran; run it now (lose -> drop the row, 409).
   * - Cancelled: proceed only if orders.admin_cancel_token (stamped by our status CAS
   *   in the same UPDATE) is this row's id. Otherwise another flow cancelled it: alert,
   *   mark the row abandoned and refuse (409), touching no metadata, history or deposit.
   * - Anything else: the status moved; drop the row and refuse.
   */
  private async finishStatusCas(ctx: AdminCancelContext, row: AdminCancelProgressRow, owner: string): Promise<AdminCancelRun> {
    const status = ctx.order.current_status;
    if (status === ctx.previousStatus) {
      try {
        await this.markOrderCancelledAsSystem(ctx.order.id, ctx.previousStatus, row.id);
      } catch (error: unknown) {
        await this.discardAdminCancelProgress(ctx, row);
        throw error;
      }
      return this.afterStatusCas(ctx, row, owner);
    }
    if (status !== 'cancelled') {
      await this.discardAdminCancelProgress(ctx, row);
      throw adminPrePickupRefusal(status);
    }
    const token = await this.loadAdminCancelToken(ctx.order.id);
    if (token !== row.id) {
      reportMoneyAnomaly(
        this.logger,
        this.adminCancelStepMarker(ctx.kind),
        `Admin cancel of order ${ctx.order.order_number}: the order was cancelled by another flow after this cancel wrote its progress row ${row.id}; nothing was run. Check the order by hand.`,
        { orderId: ctx.order.id, step: 'ownership', kind: ctx.kind, rowId: row.id, tokenMatches: false }
      );
      await casAdminCancelProgress(this.hasuraSystemService, row, {
        ...row.payload,
        abandoned: true,
        leaseOwner: null,
        leaseUntil: null,
      }).catch(() => null);
      throw adminPrePickupRefusal('cancelled');
    }
    return this.afterStatusCas(ctx, row, owner);
  }

  /**
   * #627 nit: an admin's explicit acknowledgement that a half-done non-repeatable step
   * (reserved-stock decrement, inventory hook) was checked and settled by hand. The step
   * is marked done (with who / when / why on the row), so retries stop alerting on it.
   * Refused while a resume holds the lease; a CAS, so it never races a resume.
   */
  async acknowledgeAdminCancelStep(
    orderId: string,
    step: string,
    note: string,
    allowedKinds: readonly AdminCancelKind[]
  ) {
    const row = await loadAdminCancelProgress(this.hasuraSystemService, orderId);
    if (!row) throw new HttpException('No admin cancel in progress for this order', HttpStatus.NOT_FOUND);
    // QA #642 H1: only the cancel kinds the caller may act on (unknown kinds never).
    const kind: string = row.payload.kind ?? 'admin_cancel';
    if (!(allowedKinds as readonly string[]).includes(kind)) {
      throw new HttpException(
        { message: 'This cancellation cannot be acknowledged here', error: 'CANCEL_KIND_NOT_ALLOWED' },
        HttpStatus.FORBIDDEN
      );
    }
    // QA #642 Low: a repeat acknowledge is an idempotent 200.
    const prior = row.payload.acknowledged?.[step as AdminCancelStepName];
    if (prior && row.payload.steps[step as AdminCancelStepName] === 'done') {
      return {
        success: true,
        step,
        from: prior.from,
        alreadyAcknowledged: true,
        acknowledged: prior,
        pendingSteps: pendingSteps(row.payload),
      };
    }
    if (!canAcknowledgeStep(row.payload, step)) {
      throw new HttpException(
        { message: `Step ${step} cannot be acknowledged`, error: 'STEP_NOT_ACKNOWLEDGEABLE' },
        HttpStatus.CONFLICT
      );
    }
    if (leaseIsLive(row.payload)) {
      throw new HttpException('This cancellation is being resumed; try again shortly', HttpStatus.CONFLICT);
    }
    const adminUserId = await this.resolveOptionalUserId();
    const from = row.payload.steps[step] as AdminCancelStepState;
    const next = await casAdminCancelProgress(this.hasuraSystemService, row, {
      ...row.payload,
      steps: { ...row.payload.steps, [step]: 'done' },
      acknowledged: {
        ...(row.payload.acknowledged ?? {}),
        [step]: { by: adminUserId, at: new Date().toISOString(), note, from },
      },
    });
    if (!next) {
      throw new HttpException('The cancellation changed meanwhile; reload and retry', HttpStatus.CONFLICT);
    }
    this.logger.log(`admin_cancel_step_acknowledged order=${orderId} step=${step} from=${from} by=${adminUserId}`);
    return { success: true, step, from, alreadyAcknowledged: false, pendingSteps: pendingSteps(next.payload) };
  }

  /** One admin-cancel step. Repeatable ones are idempotent on their own keys. */
  private async adminCancelStep(name: AdminCancelStepName, ctx: AdminCancelContext): Promise<void> {
    const { order } = ctx;
    switch (name) {
      case 'voidStripeAuthorization':
        return this.voidStripeAuthorizationOrThrow(order);
      case 'supersedePendingOrderTxs':
        return this.supersedePendingOrderTxsOnCancel(order);
      case 'persistCancellationMetadata':
        return this.persistCancellationMetadata(order.id, 'system', ctx.notes);
      case 'createStatusHistoryEntry':
        if (!ctx.adminUserId) return;
        return this.createStatusHistoryEntry(
          order.id,
          'cancelled',
          ctx.kind === 'full_refund'
            ? 'Order cancelled by admin with a full refund (no cancellation fee)'
            : 'Order cancelled by admin',
          'system',
          ctx.adminUserId,
          ctx.notes
        );
      case 'restorePurchaseCredits':
        await this.purchaseCreditsService?.restore(order.id);
        return;
      case 'releaseReservedStock':
        return this.updateReservedQuantities(order.order_items || [], 'decrement');
      case 'inventoryReleaseHook':
        if (!this.commerceOrderInventoryHook || !INVENTORY_COMMITTED_STATUSES.has(ctx.previousStatus)) return;
        return this.commerceOrderInventoryHook.onOrderCancelledAfterCommit({
          orderId: order.id,
          items: (order.order_items || []).map((oi: any) => ({
            id: oi.id,
            business_inventory_id: oi.business_inventory_id,
            quantity: oi.quantity,
          })),
        });
      case 'depositRefund':
        return this.refundDepositForAdminCancel(order);
      case 'enqueueOrderCancelled':
        return this.orderQueueService.sendOrderCancelledMessage(
          order.id,
          'system',
          ctx.notes,
          ctx.previousStatus,
          `order.cancelled:${order.id}`,
          { strict: true }
        );
    }
  }

  /**
   * System cancel: release a captured deposit (even after lock). Re-reads the row.
   * refunded + pending is an unfinished claim and is resumed. refunded + failed
   * throws so a retry cannot mark the step done while the hold is still withheld.
   */
  private async refundDepositForAdminCancel(order: Orders): Promise<void> {
    const fresh = (await this.getOrderDetails(order.id).catch(() => null)) ?? order;
    const view = this.depositRefundView(fresh);
    if (this.depositRefundIsSettled(view)) return;
    if (view.status === 'refunded' && view.refundStatus === 'failed') {
      throw new Error('Deposit refund is marked failed');
    }
    if (!this.depositRefundShouldRelease(view)) return;
    const result = await this.depositRefundService.refundDeposit(order.id, {
      allowAfterLock: true,
    });
    if (!result.success) {
      throw new Error(`Deposit refund failed: ${result.message ?? 'unknown'}`);
    }
  }

  private depositRefundView(order: Orders): {
    status: string | null;
    refundStatus: string | null;
    amount: number;
  } {
    const row = order as Orders & {
      deposit_status?: string | null;
      deposit_refund_status?: string | null;
      deposit_amount?: number | string | null;
    };
    return {
      status: row.deposit_status ?? null,
      refundStatus: row.deposit_refund_status ?? null,
      amount: Number(row.deposit_amount) || 0,
    };
  }

  /** refunded and not an unfinished or failed release. */
  private depositRefundIsSettled(view: {
    status: string | null;
    refundStatus: string | null;
  }): boolean {
    return (
      view.status === 'refunded' &&
      view.refundStatus !== 'pending' &&
      view.refundStatus !== 'failed'
    );
  }

  /** paid, or a claim whose wallet release has not finished. */
  private depositRefundShouldRelease(view: {
    status: string | null;
    refundStatus: string | null;
    amount: number;
  }): boolean {
    if (view.amount <= 0) return false;
    if (view.status === 'paid') return true;
    return view.status === 'refunded' && view.refundStatus === 'pending';
  }

  private async runAdminCancelSteps(
    ctx: AdminCancelContext,
    start: AdminCancelProgressRow | null,
    owner: string
  ): Promise<AdminCancelStepName[]> {
    let row = start;
    const failed: AdminCancelStepName[] = [];
    const lost = () => {
      throw new HttpException('This cancellation is being resumed by another request', HttpStatus.CONFLICT);
    };
    const setStep = async (name: AdminCancelStepName, state: AdminCancelStepState) => {
      if (!row) return;
      const next = await casAdminCancelProgress(this.hasuraSystemService, row, {
        ...row.payload,
        steps: { ...row.payload.steps, [name]: state },
        leaseUntil: new Date(Date.now() + ADMIN_CANCEL_LEASE_MS).toISOString(),
      });
      if (!next) lost();
      row = next;
    };
    const alert = (name: AdminCancelStepName, detail: string) =>
      reportMoneyAnomaly(
        this.logger,
        ctx.kind === 'full_refund' && name === 'depositRefund'
          ? ADMIN_FULL_REFUND_DEPOSIT_FAILED_MARKER
          : this.adminCancelStepMarker(ctx.kind),
        `Admin ${ctx.kind === 'full_refund' ? 'full-refund cancel' : 'cancel'} of order ${ctx.order.order_number}: step ${name} ${detail} (the order is cancelled)`,
        { orderId: ctx.order.id, step: name, previousStatus: ctx.previousStatus, kind: ctx.kind }
      );
    const steps = row ? pendingSteps(row.payload) : [...stepsForKind(ctx.kind)];
    for (const name of steps) {
      const state = row?.payload.steps?.[name] ?? 'pending';
      if (state === 'running' && ADMIN_CANCEL_NON_REPEATABLE.includes(name)) {
        // Outcome unknown (an earlier run died mid-step): never run it twice.
        failed.push(name);
        alert(name, 'has an unknown outcome and is not re-run; check it by hand');
        continue;
      }
      await setStep(name, 'running');
      try {
        await this.adminCancelStep(name, ctx);
      } catch (error: unknown) {
        failed.push(name);
        // The detail goes to the log / alert only, never to the API response.
        alert(name, `failed: ${safeErrorMessage(error)}`);
        await setStep(name, 'failed');
        continue;
      }
      await setStep(name, 'done');
    }
    if (row && row.payload.leaseOwner === owner) {
      const released = await casAdminCancelProgress(this.hasuraSystemService, row, {
        ...row.payload,
        leaseOwner: null,
        leaseUntil: null,
      }).catch(() => null);
      if (!released) this.logger.warn(`Admin cancel lease of ${ctx.order.id} not released (expires on its own)`);
    }
    return failed;
  }

  /** Stripe void whose non-throwing failure result counts as a failed step. */
  private async voidStripeAuthorizationOrThrow(order: Orders): Promise<void> {
    const result = await this.releaseStripeAuthorizationIfNeeded(order);
    if (result && !result.ok) {
      throw new Error(`Stripe authorization void failed: ${result.message ?? 'unknown'}`);
    }
  }

  /** I2: the response carries the order as it is now (re-read after the steps). */
  private async adminCancelResult(orderId: string, failedSteps: AdminCancelStepName[], resumed: boolean, notStarted = false) {
    const order = await this.getOrderDetails(orderId).catch(() => null);
    const partial = failedSteps.length > 0;
    return {
      success: true,
      partialFailure: partial,
      failedSteps,
      stepsNotStarted: notStarted,
      resumed,
      order,
      message: notStarted
        ? ADMIN_CANCEL_STEPS_NOT_STARTED_MESSAGE
        : partial
        ? `Order cancelled, but ${failedSteps.join(', ')} failed and needs follow-up (alerted). Retry this request to resume.`
        : resumed
        ? 'Order cancellation completed (resumed)'
        : 'Order cancelled successfully',
    };
  }

  /**
   * Ops cleanup (admin full-refund cancel): cancel as `system`, so the order.cancelled
   * Lambda charges no cancellation fee, releases the client's hold (or refunds the
   * payment) and any agent hold under its per-order idempotency keys, and a paid
   * deposit is refunded. Refused after pickup (the goods are with the agent: use the
   * return / refund flow). The status write is a compare-and-set on the status read
   * here (expectedFromStatus), so a concurrent second call gets 409 before any side
   * effect; the caller audit-logs only after this returns.
   *
   * `enqueueOrderCancelled` swallows SQS failures, so this path also sends
   * `order.cancelled` with `{ strict: true }`. A retry on the same full-refund
   * cancel re-enqueues (Lambda keys are per-order) instead of 409ing.
   */
  async adminFullRefundCancel(orderId: string, reason: string) {
    const existing = await loadAdminCancelProgress(this.hasuraSystemService, orderId);
    if (existing) {
      if (progressKind(existing.payload) !== 'full_refund') throw adminPrePickupRefusal('cancelled');
      const { ctx, failed, notStarted } = await this.resumeAdminCancel(orderId, existing);
      return this.adminFullRefundResult(ctx, failed, true, notStarted);
    }
    const order = await this.getOrderDetails(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    const adminUserId = await this.resolveOptionalUserId();
    if (!adminUserId) {
      throw new HttpException('Admin user required', HttpStatus.UNAUTHORIZED);
    }
    if (isResumableAdminFullRefundCancel(this.adminFullRefundCancelFields(order))) {
      return this.resumeAdminFullRefundCancel(order, reason, adminUserId);
    }
    if (
      isAdminTerminalStatus(order.current_status) ||
      !isAdminPrePickupCancellableStatus(order.current_status)
    ) {
      throw adminPrePickupRefusal(order.current_status);
    }
    if (isCashDeliveryMerchantCashPaid(order as any)) {
      throw cashDeliveryMerchantCashPaidError();
    }
    const ctx: AdminCancelContext = {
      kind: 'full_refund',
      order,
      previousStatus: order.current_status,
      adminUserId,
      notes: adminFullRefundNotes(reason),
    };
    const { failed, notStarted } = await this.startAdminCancelSteps(ctx, order.current_status);
    return this.adminFullRefundResult(ctx, failed, false, notStarted);
  }

  /**
   * The full-refund response: failedSteps carry names and a generic message only (the
   * detail is in the log and the alert), and the order is re-read after the steps.
   */
  private async adminFullRefundResult(
    ctx: AdminCancelContext,
    failed: AdminCancelStepName[],
    resumed: boolean,
    notStarted = false
  ) {
    const order = await this.getOrderDetails(ctx.order.id).catch(() => null);
    const hadDeposit = this.fullRefundTrackedDeposit(ctx.order);
    const depositFailed = failed.includes('depositRefund');
    if (notStarted) {
      return {
        success: true,
        resumed,
        partialFailure: true,
        stepsNotStarted: true,
        failedSteps: failed.map((step) => ({ step, error: ADMIN_CANCEL_STEP_NOT_STARTED_MESSAGE })),
        order,
        previousStatus: ctx.previousStatus,
        cancellationFee: 0,
        depositRefund: (hadDeposit
          ? { status: 'pending', message: ADMIN_CANCEL_STEP_NOT_STARTED_MESSAGE }
          : { status: 'none' }) as DepositCancelOutcome,
        message: ADMIN_CANCEL_STEPS_NOT_STARTED_MESSAGE,
      };
    }
    const depositRefund: DepositCancelOutcome = depositFailed
      ? { status: 'failed', message: ADMIN_FULL_REFUND_DEPOSIT_FAILED_MESSAGE }
      : hadDeposit
      ? { status: 'refunded' }
      : { status: 'none' };
    const otherFailed = failed.filter((f) => f !== 'depositRefund');
    const partial = failed.length > 0;
    return {
      success: true,
      resumed,
      partialFailure: partial,
      failedSteps: failed.map((step) => ({ step, error: ADMIN_FULL_REFUND_STEP_FAILED_MESSAGE })),
      order,
      previousStatus: ctx.previousStatus,
      cancellationFee: 0,
      depositRefund,
      message: otherFailed.length
        ? `Order cancelled, but ${failed.join(', ')} FAILED and needs manual follow-up (alerted). Retry this request to resume.`
        : depositFailed
        ? 'Order cancelled with no fee and the wallet releases queued, but the DEPOSIT REFUND FAILED and needs manual follow-up. Retry this request to resume.'
        : resumed
        ? 'Full-refund cancel completed (resumed)'
        : 'Order cancelled with a full refund to the client wallet; the refund and hold releases are queued',
    };
  }

  /** A deposit this cancel must show as refunded, failed, or still in flight. */
  private fullRefundTrackedDeposit(order: Orders | null | undefined): boolean {
    const view = this.depositRefundView(order ?? ({} as Orders));
    if (view.amount <= 0) return false;
    if (view.status === 'paid') return true;
    if (view.status !== 'refunded') return false;
    return (
      view.refundStatus === 'pending' ||
      view.refundStatus === 'failed' ||
      view.refundStatus === 'refunded'
    );
  }

  private adminFullRefundCancelFields(order: Orders) {
    const row = order as Orders & {
      cancelled_by?: string | null;
      cancellation_notes?: string | null;
    };
    return {
      current_status: order.current_status,
      cancelled_by: row.cancelled_by,
      cancellation_notes: row.cancellation_notes,
    };
  }

  private async enqueueAdminFullRefundCancelled(
    orderId: string,
    previousStatus: string,
    notes: string
  ): Promise<void> {
    await this.orderQueueService.sendOrderCancelledMessage(
      orderId,
      'system',
      notes,
      previousStatus,
      `order.cancelled:${orderId}`,
      { strict: true }
    );
  }

  /**
   * Legacy: a full-refund cancel made before it used the step engine has no progress
   * row; a retry re-queues order.cancelled and (QA #642 M2) retries the deposit refund
   * if the deposit is still paid. The deposit refund claims by CAS in
   * DepositRefundService, and a refunded deposit is not touched again, so this is
   * idempotent; depositRefund reports the real outcome.
   */
  private async resumeAdminFullRefundCancel(order: Orders, reason: string, adminUserId: string) {
    const previousStatus =
      (await this.getPreviousStatusBeforeCancelled(order.id)) ?? 'ready_for_pickup';
    const failedSteps: Array<{ step: string; error: string }> = [];
    try {
      await this.enqueueAdminFullRefundCancelled(
        order.id,
        previousStatus,
        adminFullRefundNotes(reason)
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      failedSteps.push({ step: 'enqueueOrderCancelled', error: ADMIN_FULL_REFUND_STEP_FAILED_MESSAGE });
      reportMoneyAnomaly(
        this.logger,
        ADMIN_FULL_REFUND_STEP_FAILED_MARKER,
        `Step enqueueOrderCancelled failed after the admin full-refund cancel of order ${order.order_number ?? order.id} (the order is cancelled): ${message}`,
        { orderId: order.id, previousStatus, adminUserId, step: 'enqueueOrderCancelled' }
      );
    }
    const depositRefund = await this.retryLegacyDepositRefund(order, previousStatus, adminUserId, failedSteps);
    const partial = failedSteps.length > 0;
    return {
      success: true,
      resumed: true,
      partialFailure: partial,
      failedSteps,
      order,
      previousStatus,
      cancellationFee: 0,
      depositRefund,
      message: partial
        ? `Order already cancelled; ${failedSteps.map((f) => f.step).join(', ')} FAILED and needs manual follow-up (alerted)`
        : 'Order already cancelled; the refund and hold releases were re-queued',
    };
  }

  /**
   * QA #642 M2 / r2 N4: the deposit part of a legacy full-refund retry, reporting the
   * real state (deposit_status / deposit_refund_status as DepositRefundService sets them):
   * - paid: refund now (the paid->refunded claim is a CAS, so retries are single);
   * - refunded + refund pending (claimed, release not finished): resume it through
   *   refundDeposit (it resumes in-flight refunds);
   * - refunded + refund failed: failed, alerted (needs a human);
   * - refunded otherwise: refunded; forfeited: forfeited; applied: applied;
   * - pending (deposit payment not confirmed yet): pending, alerted (a late capture
   *   on a cancelled order needs a manual refund);
   * - none / failed payment / no amount: none.
   */
  private async retryLegacyDepositRefund(
    order: Orders,
    previousStatus: string,
    adminUserId: string,
    failedSteps: Array<{ step: string; error: string }>
  ): Promise<DepositCancelOutcome> {
    const depositStatus = (order as any).deposit_status;
    const refundStatus = (order as any).deposit_refund_status;
    const amount = Number((order as any).deposit_amount) || 0;
    const fail = (detail: string): DepositCancelOutcome => {
      failedSteps.push({ step: 'depositRefund', error: ADMIN_FULL_REFUND_STEP_FAILED_MESSAGE });
      reportMoneyAnomaly(
        this.logger,
        ADMIN_FULL_REFUND_DEPOSIT_FAILED_MARKER,
        `Deposit refund retry failed for the legacy admin full-refund cancel of order ${order.order_number ?? order.id} (the order is cancelled): ${detail}`,
        { orderId: order.id, previousStatus, adminUserId, step: 'depositRefund', depositStatus, refundStatus }
      );
      return { status: 'failed', message: ADMIN_FULL_REFUND_DEPOSIT_FAILED_MESSAGE };
    };
    if (depositStatus === 'refunded') {
      if (refundStatus === 'failed') return fail('the deposit refund is marked failed');
      if (refundStatus === 'pending') {
        try {
          const r = await this.depositRefundService.refundDeposit(order.id, { allowAfterLock: true });
          return r.success ? { status: 'refunded' } : fail(`in-flight refund not resumed: ${r.message ?? 'unknown'}`);
        } catch (error: unknown) {
          return fail(`in-flight refund not resumed: ${safeErrorMessage(error)}`);
        }
      }
      return { status: 'refunded' };
    }
    if (depositStatus === 'forfeited') return { status: 'forfeited' };
    if (depositStatus === 'applied') return { status: 'applied' };
    if (depositStatus === 'pending') {
      reportMoneyAnomaly(
        this.logger,
        ADMIN_FULL_REFUND_DEPOSIT_FAILED_MARKER,
        `Legacy admin full-refund cancel of order ${order.order_number ?? order.id}: the deposit payment is still unconfirmed; if it is captured later it must be refunded by hand`,
        { orderId: order.id, previousStatus, adminUserId, step: 'depositRefund', depositStatus }
      );
      return { status: 'pending', message: ADMIN_FULL_REFUND_DEPOSIT_PENDING_MESSAGE };
    }
    if (depositStatus !== 'paid' || amount <= 0) return { status: 'none' };
    try {
      await this.refundDepositForAdminCancel(order);
      return { status: 'refunded' };
    } catch (error: unknown) {
      return fail(safeErrorMessage(error));
    }
  }


  private async requireCancellableAdminOrder(orderId: string): Promise<Orders> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (
      isAdminTerminalStatus(order.current_status) ||
      !isAdminPrePickupCancellableStatus(order.current_status)
    ) {
      throw adminPrePickupRefusal(order.current_status);
    }
    if (isCashDeliveryMerchantCashPaid(order as any)) {
      throw cashDeliveryMerchantCashPaidError();
    }
    return order;
  }

  private async resolveOptionalUserId(): Promise<string | null> {
    try {
      const user = await this.hasuraUserService.getUser();
      return user?.id ?? null;
    } catch {
      return null;
    }
  }

  private async markOrderCancelledAsSystem(orderId: string, expectedFromStatus: string, adminCancelToken: string) {
    return this.orderStatusService.updateOrderStatus(orderId, 'cancelled', {
      viaCancelEndpoint: true,
      viaSystem: true,
      expectedFromStatus,
      adminCancelToken,
    });
  }

  private async persistCancellationMetadata(
    orderId: string,
    cancelledBy: string,
    notes?: string
  ): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `
        mutation SetCancellationFields(
          $orderId: uuid!,
          $cancelledBy: String!,
          $cancelledAt: timestamptz!,
          $cancellationReasonId: Int,
          $cancellationNotes: String
        ) {
          update_orders_by_pk(
            pk_columns: { id: $orderId },
            _set: {
              cancelled_by: $cancelledBy,
              cancelled_at: $cancelledAt,
              cancellation_reason_id: $cancellationReasonId,
              cancellation_notes: $cancellationNotes
            }
          ) { id }
        }
        `,
        {
          orderId,
          cancelledBy,
          cancelledAt: new Date().toISOString(),
          cancellationReasonId: null,
          cancellationNotes: notes ?? null,
        }
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to persist cancellation metadata: ${error.message}`
      );
    }
  }

  async getCancellationPreview(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ): Promise<CancellationPolicy> {
    if (actor) {
      await this.requireBusinessOrderAccess(
        orderId,
        'Only business users can preview cancellation',
        'Unauthorized to view cancellation preview for this order',
        actor
      );
    }
    const user = actor
      ? ({
          id: actor.userId,
          business: { id: actor.businessId },
          active_persona: 'business',
        } as any)
      : await this.hasuraUserService.getUser();

    if (!isActivePersona(user, 'client') && !isActivePersona(user, 'business'))
      throw new HttpException(
        'Only clients and business users can preview cancellation',
        HttpStatus.FORBIDDEN
      );

    const order = await this.getOrderDetails(orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);

    const isBusinessOwner = actor
      ? true
      : isActivePersona(user, 'business') && order.business.user_id === user.id;
    const isOrderOwner =
      isActivePersona(user, 'client') && order.client?.user_id === user.id;

    if (!isBusinessOwner && !isOrderOwner)
      throw new HttpException(
        'Unauthorized to view cancellation preview for this order',
        HttpStatus.FORBIDDEN
      );

    const persona = isBusinessOwner ? 'business' : 'client';
    // No silent GA default: an unknown country is logged by the fee resolver.
    const countryCode =
      (order.business_location as any)?.address?.country ?? null;

    const orderForPolicy = {
      id: order.id,
      current_status: order.current_status,
      assigned_agent_id: order.assigned_agent_id,
      total_amount: order.total_amount,
      base_delivery_fee: order.base_delivery_fee,
      per_km_delivery_fee: order.per_km_delivery_fee,
      delivery_fee_waived: (order as any).delivery_fee_waived,
      tax_amount: order.tax_amount,
      service_fee: order.service_fee,
      currency: order.currency,
      payment_source: (order as any).payment_source,
      payment_status: order.payment_status,
      payment_timing: (order as any).payment_timing,
      pay_after_merchant_confirm: (order as any).pay_after_merchant_confirm,
      is_cooked_food_pickup: (order as any).is_cooked_food_pickup,
      order_items: (order.order_items || []).map((oi: any) => ({
        is_cooked_food: oi.is_cooked_food,
      })),
      business_location: { country_code: countryCode },
    };

    return this.cancellationPolicyService.getPolicy(orderForPolicy, persona);
  }

  async refundOrder(request: OrderStatusChangeRequest) {
    return this.orderRefundsService.legacyDirectFullRefund(
      request.orderId,
      request.notes
    );
  }
  /** Convert a free-text search into a Hasura orders_bool_exp. */
  private buildOrderSearchFilter(search: string): Record<string, unknown> {
    const pattern = `%${search}%`;
    return {
      _or: [
        { order_number: { _ilike: pattern } },
        { client: { user: { first_name: { _ilike: pattern } } } },
        { client: { user: { last_name: { _ilike: pattern } } } },
        { business_location: { name: { _ilike: pattern } } },
      ],
    };
  }

  private mergeFilterParts(
    rest: Record<string, unknown>,
    part: Record<string, unknown>
  ): Record<string, unknown> {
    if (Object.keys(rest).length === 0) return part;
    if (Object.keys(part).length === 0) return rest;
    return { _and: [rest, part] };
  }

  /**
   * Normalize filters to convert convenience fields (status, search, etc.)
   * into valid Hasura orders_bool_exp shapes.
   */
  private normalizeFilters(filters: any): any {
    if (!filters || typeof filters !== 'object') {
      return filters;
    }

    // Handle _and array
    if (Array.isArray(filters._and)) {
      return {
        ...filters,
        _and: filters._and.map((filter: any) => this.normalizeFilters(filter)),
      };
    }

    // Handle _or array
    if (Array.isArray(filters._or)) {
      return {
        ...filters,
        _or: filters._or.map((filter: any) => this.normalizeFilters(filter)),
      };
    }

    if ('search' in filters) {
      const { search, ...rest } = filters;
      const term = typeof search === 'string' ? search.trim() : '';
      const normalizedRest =
        Object.keys(rest).length > 0 ? this.normalizeFilters(rest) : {};
      if (!term) return normalizedRest;
      return this.mergeFilterParts(
        normalizedRest,
        this.buildOrderSearchFilter(term)
      );
    }

    if ('dateFrom' in filters || 'dateTo' in filters) {
      const { dateFrom, dateTo, ...rest } = filters;
      const created_at: Record<string, string> = {};
      if (typeof dateFrom === 'string' && dateFrom) created_at._gte = dateFrom;
      if (typeof dateTo === 'string' && dateTo) created_at._lte = dateTo;
      const datePart =
        Object.keys(created_at).length > 0 ? { created_at } : {};
      const normalizedRest =
        Object.keys(rest).length > 0 ? this.normalizeFilters(rest) : {};
      return this.mergeFilterParts(normalizedRest, datePart);
    }

    if (
      'reconciliation_status' in filters &&
      typeof filters.reconciliation_status === 'string'
    ) {
      const { reconciliation_status, ...rest } = filters;
      const normalizedRest =
        Object.keys(rest).length > 0 ? this.normalizeFilters(rest) : {};
      return {
        ...normalizedRest,
        reconciliation_status: { _eq: reconciliation_status },
      };
    }

    // Scope to one of the business's locations (Locations tab). The persona
    // filter is ANDed in getOrders, so this can only narrow, never widen.
    // A blank id is "all locations": do not turn it into `_eq: ""`.
    if (
      'business_location_id' in filters &&
      typeof filters.business_location_id === 'string'
    ) {
      const { business_location_id, ...rest } = filters;
      const locationId = business_location_id.trim();
      const normalizedRest =
        Object.keys(rest).length > 0 ? this.normalizeFilters(rest) : {};
      if (!locationId) return normalizedRest;
      return {
        ...normalizedRest,
        business_location_id: { _eq: locationId },
      };
    }

    // Convert 'status' to 'current_status' if present
    if ('status' in filters && !('current_status' in filters)) {
      const { status, ...rest } = filters;
      return {
        ...this.normalizeFilters(rest),
        current_status: typeof status === 'string' ? { _eq: status } : status,
      };
    }

    // Convert 'current_status' string to Hasura format if needed
    if (
      'current_status' in filters &&
      typeof filters.current_status === 'string'
    ) {
      const { current_status, ...rest } = filters;
      return {
        ...rest,
        current_status: { _eq: current_status },
      };
    }

    // Recursively normalize nested objects
    const normalized: any = {};
    for (const [key, value] of Object.entries(filters)) {
      if (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value)
      ) {
        normalized[key] = this.normalizeFilters(value);
      } else {
        normalized[key] = value;
      }
    }

    return normalized;
  }

  /**
   * One page of the order list (newest first, keyset on created_at then id).
   * Same persona scoping and filters as getOrders; fetches one extra row to
   * know whether another page exists.
   */
  async getOrdersPage(filters: any, page: OrdersPageRequest) {
    const rows = (await this.getOrders(
      filters,
      page.pageSize + 1,
      buildOrdersCursorWhere(page.cursor)
    )) as Array<{ id: string; created_at?: string }>;
    return finishOrdersPage(rows, page.pageSize);
  }

  /**
   * Counts of active, completed, cancelled and failed orders for the business
   * (same business scope and filters as GET /orders, e.g. one location).
   * Business only: other personas never see this summary.
   */
  async getOrdersSummary(filters?: any): Promise<OrdersSummary> {
    const user = await this.hasuraUserService.getUser();
    const persona = resolveActivePersona(
      user,
      this.hasuraUserService.sessionPersonaContext()
    );
    if (persona !== 'business' || !user.business?.id) {
      throw new HttpException(
        'Order summary is only available to businesses',
        HttpStatus.FORBIDDEN
      );
    }
    const normalizedFilters = filters
      ? this.normalizeFilters(filters)
      : undefined;
    const businessScope = { business_id: { _eq: user.business.id } };
    const scope = normalizedFilters
      ? { _and: [businessScope, normalizedFilters] }
      : businessScope;
    return this.queryOrdersSummary(scope);
  }

  /** Four index-backed counts for any orders_bool_exp scope, in one request. */
  async queryOrdersSummary(
    scope: Record<string, unknown>
  ): Promise<OrdersSummary> {
    const result = await this.hasuraSystemService.executeQuery(
      ORDERS_SUMMARY_QUERY,
      buildOrdersSummaryVariables(scope)
    );
    return readOrdersSummary(result);
  }

  /**
   * Fetch orders for the current user (client, agent, or business) with optional filters
   */
  /**
   * `limit` caps the list (newest first); omit it for the full list.
   * `extraWhere` (keyset cursor) is AND-ed after the persona scope.
   */
  async getOrders(
    filters?: any,
    limit?: number,
    extraWhere?: Record<string, unknown>
  ): Promise<Orders[]> {
    const user = await this.hasuraUserService.getUser();
    const persona = resolveActivePersona(
      user,
      this.hasuraUserService.sessionPersonaContext()
    );
    let personaFilter: any = {};
    const pendingClaimTransactionsByOrderNumber = new Map<
      string,
      { id: string; transaction_id?: string }
    >();
    if (persona === 'client') {
      if (!user.client?.id) {
        throw new HttpException(
          'Invalid user persona for orders query',
          HttpStatus.FORBIDDEN
        );
      }
      personaFilter = { client_id: { _eq: user.client.id } };
    } else if (persona === 'agent') {
      if (!user.agent?.id) {
        throw new HttpException(
          'Invalid user persona for orders query',
          HttpStatus.FORBIDDEN
        );
      }
      const pendingClaimTransactions =
        await this.mobilePaymentsDatabaseService.getPendingClaimOrderTransactionsForUserId(
          user.id
        );
      const pendingClaimOrderNumbers = pendingClaimTransactions
        .map((transaction) => transaction.entity_id)
        .filter((orderNumber) => !!orderNumber);

      pendingClaimTransactions.forEach((transaction) => {
        pendingClaimTransactionsByOrderNumber.set(transaction.entity_id, {
          id: transaction.id,
          transaction_id: transaction.transaction_id,
        });
      });

      if (pendingClaimOrderNumbers.length > 0) {
        personaFilter = {
          _or: [
            { assigned_agent_id: { _eq: user.agent.id } },
            {
              order_number: { _in: pendingClaimOrderNumbers },
              current_status: { _eq: 'ready_for_pickup' },
            },
          ],
        };
      } else {
        personaFilter = { assigned_agent_id: { _eq: user.agent.id } };
      }
    } else if (persona === 'business') {
      if (!user.business?.id) {
        throw new HttpException(
          'Invalid user persona for orders query',
          HttpStatus.FORBIDDEN
        );
      }
      personaFilter = { business_id: { _eq: user.business.id } };
    } else {
      throw new HttpException(
        'Invalid user persona for orders query',
        HttpStatus.FORBIDDEN
      );
    }

    // Normalize filters to convert 'status' to 'current_status'
    const normalizedFilters = filters
      ? this.normalizeFilters(filters)
      : undefined;

    // Merge persona filter with any additional filters
    const scoped = normalizedFilters
      ? { _and: [personaFilter, normalizedFilters] }
      : personaFilter;
    const where = extraWhere ? { _and: [scoped, extraWhere] } : scoped;

    const variables = { filters: where, limit: limit ?? null };
    const result = await this.hasuraSystemService.executeQuery(
      GET_ORDERS,
      variables
    );

    const ordersWithPendingClaimMetadata = (result.orders as any[]).map(
      (order) => {
        const pendingClaimTransaction =
          pendingClaimTransactionsByOrderNumber.get(order.order_number);
        if (!pendingClaimTransaction) {
          return order;
        }

        return {
          ...order,
          is_claim_pending: true,
          claim_transaction_id:
            pendingClaimTransaction.transaction_id ??
            pendingClaimTransaction.id,
        };
      }
    );

    // Buyers never see staff notes or staff identities in status history.
    const visibleOrders =
      persona === 'client'
        ? ordersWithPendingClaimMetadata.map((order) =>
            withPrivateAssignedAgent(withClientSafeStatusHistory(order, user.id), {
              persona: 'client',
              userId: user.id,
            })
          )
        : persona === 'business'
          ? ordersWithPendingClaimMetadata.map((order) =>
              withPrivateAssignedAgent(order, {
                persona: 'business',
                businessId: user.business?.id ?? null,
                userId: user.id,
              })
            )
          : ordersWithPendingClaimMetadata;

    // Business cards show what the business is paid for the items on orders placed before
    // net pricing (the payout, not the buyer subtotal). Never includes the service fee.
    const listedOrders =
      persona === 'business'
        ? await this.withBuyerReliability(
            await this.withBusinessItemsAmounts(visibleOrders)
          )
        : visibleOrders;

    // Transform orders for agents to show commission amounts
    const agentInfo = await this.getAgentInfo();
    if (agentInfo?.isAgent) {
      // Get commission config and hold percentage once for all orders
      const commissionConfig =
        await this.commissionsService.getCommissionConfigs();
      const holdPercentage = await this.agentHoldService.getHoldPercentageForAgent();
      return this.transformOrdersForAgentSync(
        visibleOrders,
        agentInfo.isVerified,
        commissionConfig,
        holdPercentage
      );
    }

    return listedOrders;
  }

  /**
   * Adds business_items_amount to orders placed before net pricing (see
   * business-items-amount.util). One indexed payout query per list
   * (commission_payouts: order_id, recipient_type, commission_type).
   */
  async withBusinessItemsAmounts(orders: any[]): Promise<any[]> {
    try {
      return await this.attachBusinessItemsAmounts(orders);
    } catch (error: any) {
      // The list is load-bearing: a failed payout lookup must not break it.
      this.logger.error(`business_items_amount skipped: ${error?.message}`);
      return orders;
    }
  }

  /**
   * Attaches `buyer_reliability` ({ completed_orders_count, noshow_strikes_90d, is_new_buyer })
   * to Cash at Pickup orders in a single batched indexed query (zero N+1; zero queries when
   * no Cash at Pickup orders are in the list).
   */
  async withBuyerReliability(orders: any[]): Promise<any[]> {
    if (!this.cashAtPickupService || !orders.length) return orders;
    const cashOrders = orders.filter((o) => isCashAtPickupOrder(o));
    if (cashOrders.length === 0) return orders;
    const clientIds = cashOrders
      .map((o) => o.client_id ?? o.client?.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (clientIds.length === 0) return orders;
    try {
      const reliabilityMap =
        await this.cashAtPickupService.getBuyerReliabilityMap(clientIds);
      return orders.map((order) => {
        if (!isCashAtPickupOrder(order)) return order;
        const cid = order.client_id ?? order.client?.id;
        const summary = cid ? reliabilityMap.get(cid) : undefined;
        return summary ? { ...order, buyer_reliability: summary } : order;
      });
    } catch (error: any) {
      this.logger.warn(`buyer_reliability skipped: ${error?.message}`);
      return orders;
    }
  }

  private async attachBusinessItemsAmounts(orders: any[]): Promise<any[]> {
    return withBusinessItemsAmount(orders, {
      fetchBusinessPayouts: async (orderIds) => {
        const res = await this.hasuraSystemService.executeQuery(
          `query BusinessItemPayouts($ids: [uuid!]!, $recipient: String!, $type: String!) {
            commission_payouts(where: {
              order_id: { _in: $ids }
              recipient_type: { _eq: $recipient }
              commission_type: { _eq: $type }
            }) { order_id amount }
          }`,
          { ids: orderIds, recipient: 'business', type: 'order_subtotal' }
        );
        return res?.commission_payouts ?? [];
      },
      itemCommissionPercent: async (locationId) =>
        (await this.commissionsService.getCommissionConfigs(locationId))
          .rendasuaItemCommissionPercentage,
    });
  }

  async getOpenOrders() {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can view open orders'
    );
    const agent = this.requireAgentRecord(user);

    const agentStatus = await this.getAgentStatus(agent.id);
    if (agentStatus === 'suspended') {
      return { success: true, orders: [], canClaim: false };
    }

    const agentAddresses = await this.hasuraSystemService.getAllUserAddresses(
      user.id,
      'agent'
    );
    const agentLocation = await this.locationsService.getLatestAgentLocation(
      agent.id
    );
    const mappedAddresses = (agentAddresses ?? []).map((addr) => ({
      address: {
        country: addr.country,
        state: addr.state,
        is_primary: addr.is_primary,
      },
    }));
    const locationCoords = agentLocation
      ? {
          latitude: agentLocation.latitude,
          longitude: agentLocation.longitude,
        }
      : null;
    const reverseGeocode = async (lat: number, lng: number) => {
      const geo = await this.googleDistanceService.reverseGeocode(lat, lng);
      // Prefer the ISO-2 code — addresses store "CA"/"CM", not "Canada".
      return { country: geo.country_code || geo.country, state: geo.state };
    };

    const isVerified = Boolean(agent.is_verified);
    const operatingRegion = await resolveAgentOperatingRegion({
      agentAddresses: mappedAddresses,
      agentLocation: locationCoords,
      reverseGeocode,
    });
    const previewCountry = await resolveAgentPreviewCountry({
      agentAddresses: mappedAddresses,
      agentLocation: locationCoords,
      reverseGeocode,
    });

    let canClaim = false;
    let previewMode: 'country' | 'region' | undefined;
    let agentCountry: string | null = null;
    let agentState: string | null = null;

    if (isVerified && operatingRegion) {
      canClaim = true;
      previewMode = 'region';
      agentCountry = operatingRegion.country;
      agentState = operatingRegion.state;
    } else if (previewCountry) {
      // Country-only profile (or GPS without state): still list by country.
      // Verified agents may claim; unverified stay preview-only.
      canClaim = isVerified;
      previewMode = 'country';
      agentCountry = previewCountry;
    } else {
      return { success: true, orders: [], canClaim: false };
    }

    if (canClaim && this.agentContractGate) {
      canClaim = await this.agentContractGate.canOperate(agent.id);
    }

    // Query for orders in ready_for_pickup and assigned_agent_id is null
    // Note: base_delivery_fee and per_km_delivery_fee are kept in query for commission calculation
    // subtotal is kept for agent_hold_amount calculation
    // but all financial fields will be removed in transformation. Financial fields like total_amount,
    // order_holds, and order item prices are excluded.
    const query = `
      query OpenOrders($now: timestamptz!) {
        orders(where: {_and: [{current_status: {_eq: "ready_for_pickup"}}, {assigned_agent_id: {_is_null: true}}, {fulfillment_method: {_eq: delivery}}, {_or: [{dispatch_ready_at: {_is_null: true}}, {dispatch_ready_at: {_lte: $now}}]}]}) {
          id
          order_number
          payment_method
          subtotal
          base_delivery_fee
          per_km_delivery_fee
          recipient_name
          recipient_phone
          is_third_party_recipient
          is_diaspora_order
          fulfillment_country
          business {
            name
          }
          client {
              user {
                id
                first_name
                last_name
                phone_number
                email
              }
            }
          business_location {
            id
            name
            address {
              address_line_1
              city
              state
              country
              postal_code
              latitude
              longitude
              instructions
            }
          }
          
          delivery_address {
            address_line_1
            city
            state
            country
            postal_code
            latitude
            longitude
            instructions
          }
          currency
          current_status
          fulfillment_timing
          preferred_delivery_time
          estimated_delivery_time
          promised_fulfill_by
          requires_fast_delivery
          delivery_time_window_id
          verified_agent_delivery
          created_at
          delivery_time_windows(order_by: { is_confirmed: desc, created_at: desc }, limit: 5) {
            id
            slot_id
            preferred_date
            time_slot_start
            time_slot_end
            is_confirmed
            slot {
              id
              slot_name
              slot_type
              start_time
              end_time
            }
          }
          order_items {
            id
            quantity
            special_instructions
            item {
              weight
              weight_unit
              dimensions
              is_fragile
              is_perishable
              item_sub_category {
                name
                item_category {
                  name
                }
              }
            }
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      now: new Date().toISOString(),
    });

    // Exclude orders with a pending claim_order mobile payment (another agent may be completing topup)
    const pendingClaimOrderNumbers =
      await this.mobilePaymentsDatabaseService.getOrderNumbersWithPendingClaimOrder();
    const ordersExcludingPendingClaim = (result.orders as any[]).filter(
      (o) => !pendingClaimOrderNumbers.includes(o.order_number)
    );

    const filteredOrders = ordersExcludingPendingClaim.filter((order: any) => {
      if (
        !agent.is_internal &&
        (isCashAtDeliveryOrder(order) || order.verified_agent_delivery === true)
      ) {
        return false;
      }
      const businessLocation = order.business_location;
      if (!businessLocation || !businessLocation.address) {
        return false;
      }

      const businessCountry = businessLocation.address.country;
      const businessState = businessLocation.address.state;

      if (previewMode === 'country') {
        return businessCountry === agentCountry;
      }

      return (
        businessCountry === agentCountry && businessState === agentState
      );
    });

    // Transform orders for agents to show commission amounts
    const commissionConfig =
      await this.commissionsService.getCommissionConfigs();
    const holdPercentage = await this.agentHoldService.getHoldPercentageForAgent(agent.id);
    const transformedOrders = this.transformOrdersForAgentSync(
      filteredOrders,
      agent.is_verified || false,
      commissionConfig,
      holdPercentage
    );

    const ordersWithAgentCaution = await this.attachAgentCautionAmounts(
      user.id,
      transformedOrders
    );
    const ordersWithDistance = this.attachPickupDistances(
      ordersWithAgentCaution,
      locationCoords
    );
    const ordersWithDedicated = await this.attachDedicatedStoreFlags(
      agent.id,
      ordersWithDistance
    );

    return {
      success: true,
      orders: ordersWithDedicated,
      canClaim,
      previewMode,
    };
  }

  /** True when this agent still covers the pickup store (active or paused). */
  private async attachDedicatedStoreFlags(
    agentId: string,
    orders: any[]
  ): Promise<any[]> {
    if (!orders.length) return orders;
    const covered = await this.dedicatedStoreLocationIds(agentId);
    return orders.map((order) => ({
      ...order,
      my_dedicated_store: covered.has(order.business_location?.id),
    }));
  }

  private async dedicatedStoreLocationIds(agentId: string): Promise<Set<string>> {
    const ids = new Set<string>();
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        dedicated_agent_assignments: Array<{ business_location_id?: string | null }>;
      }>(
        `query AgentDedicatedStores($agentId: uuid!) {
          dedicated_agent_assignments(
            where: {
              agent_id: { _eq: $agentId }
              status: { _in: ["active", "paused"] }
            }
          ) { business_location_id }
        }`,
        { agentId }
      );
      for (const row of res?.dedicated_agent_assignments ?? []) {
        if (row.business_location_id) ids.add(row.business_location_id);
      }
    } catch (error: any) {
      this.logger.warn(
        `Dedicated store flags skipped: ${error?.message ?? error}`
      );
    }
    return ids;
  }

  async checkOrderClaimAvailability(
    orderId: string,
    platformHeader?: string
  ): Promise<ClaimAvailabilityResponse> {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can claim orders'
    );
    const agent = this.requireAgentRecord(user);

    if (!agent.is_verified) {
      const order = await this.getOrderWithItems(orderId);
      const { holdAmount, rawHoldAmount, holdPercentage, ceilingApplied, ceilingXaf } =
        await this.resolveOrderHoldAmount(order, agent.id);
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'Complete account verification before claiming orders.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    if (this.agentContractGate && !(await this.agentContractGate.canOperate(agent.id))) {
      const order = await this.getOrderWithItems(orderId);
      const hold = await this.resolveOrderHoldAmount(order, agent.id);
      return this.createClaimAvailabilityFailure(
        hold.holdAmount,
        'Sign your agent agreement before claiming orders.',
        hold.holdPercentage,
        hold.rawHoldAmount,
        hold.ceilingApplied,
        hold.ceilingXaf,
        0
      );
    }

    try {
      await assertMobileLocationConsentAccepted(
        this.hasuraSystemService,
        agent.id,
        platformHeader
      );
    } catch (error: any) {
      const order = await this.getOrderWithItems(orderId);
      const { holdAmount, rawHoldAmount, holdPercentage, ceilingApplied, ceilingXaf } =
        await this.resolveOrderHoldAmount(order, agent.id);
      return this.createClaimAvailabilityFailure(
        holdAmount,
        error?.response?.error ??
          'Location tracking consent is required to claim orders.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    const order = await this.getOrderWithItems(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    const { rail, holdPercentage, holdAmount, rawHoldAmount, ceilingApplied, ceilingXaf } =
      await this.resolveOrderHoldAmount(order, agent.id);

    const agentStatus = await this.getAgentStatus(agent.id);
    if (agentStatus === 'suspended') {
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'Your account is suspended. You cannot claim orders. Contact support.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    if (order.current_status !== 'ready_for_pickup') {
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'This order is no longer open for claim.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    if ((order as any).fulfillment_method === 'pickup') {
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'This order is for customer pickup at the store and is not available to claim for delivery.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    if (order.assigned_agent_id) {
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'This order is no longer open for claim.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    if ((order.verified_agent_delivery || isCashAtDeliveryOrder(order)) && !agent.is_internal) {
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'This order requires an internal agent. Contact support to become an internal agent.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }
    if (isCashAtDeliveryOrder(order) && this.agentCashLedgerService) {
      const cashBal = await this.agentCashLedgerService.getAgentBalance(
        agent.id,
        order.currency || 'XAF'
      );
      if (cashBal.blocked) {
        return {
          code: 'AGENT_CASH_OWED_LIMIT_EXCEEDED',
          currency: cashBal.currency || order.currency || 'XAF',
          owed_balance: cashBal.owed_balance,
          ...this.createClaimAvailabilityFailure(
              holdAmount,
              `Cash at Delivery orders are paused until you remit your outstanding cash balance (${cashBal.owed_balance} ${cashBal.currency}).`,
              holdPercentage,
              rawHoldAmount,
              ceilingApplied,
              ceilingXaf,
              0
          ),
        };
      }
    }

    const hasPendingClaim =
      await this.mobilePaymentsDatabaseService.hasPendingClaimOrderForOrderNumber(
        order.order_number
      );
    if (hasPendingClaim) {
      return this.createClaimAvailabilityFailure(
        holdAmount,
        'This order has a pending claim. Another agent may be completing payment. Please choose another order.',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        0
      );
    }

    if (holdAmount <= 0) {
      // Emit funds check without balance (Phase 0 #453)
      this.emitClaimFundsCheck({
        orderId: order.id,
        orderNumber: order.order_number,
        agentId: agent.id,
        city: (order as any).business_location?.address?.city ?? null,
        state: (order as any).business_location?.address?.state ?? null,
        subtotal: order.subtotal,
        currency: order.currency,
        holdPercentage,
        holdAmount,
        availableBalance: 0,
        needsTopUp: false,
        hasEnoughFunds: true,
        rail,
        source: 'availability',
      });

      return {
        success: true,
        orderOpenStatus: true,
        hasEnoughFundsForHold: true,
        needsTopUpToClaim: false,
        holdAmount,
        message: 'Order is open and available to claim',
        holdPercentage,
        rawHoldAmount,
        ceilingApplied,
        ceilingXaf,
        availableBalance: 0,
        shortfallXaf: 0,
      };
    }

    const agentAccount = await this.hasuraSystemService.getAccount(
      user.id,
      order.currency
    );
    const availableBalance = Number(agentAccount?.available_balance ?? 0);
    const hasEnoughFundsForHold = availableBalance >= holdAmount;

    // Emit funds check event (Phase 0 #453)
    this.emitClaimFundsCheck({
      orderId: order.id,
      orderNumber: order.order_number,
      agentId: agent.id,
      city: (order as any).business_location?.address?.city ?? null,
      state: (order as any).business_location?.address?.state ?? null,
      subtotal: order.subtotal,
      currency: order.currency,
      holdPercentage,
      holdAmount,
      availableBalance,
      needsTopUp: !hasEnoughFundsForHold,
      hasEnoughFunds: hasEnoughFundsForHold,
      rail,
      source: 'availability',
    });

    return {
      success: true,
      orderOpenStatus: true,
      hasEnoughFundsForHold,
      needsTopUpToClaim: !hasEnoughFundsForHold,
      holdAmount,
      message: hasEnoughFundsForHold
        ? 'Order is open and available to claim'
        : 'Top up is required before claiming this order',
      holdPercentage,
      rawHoldAmount,
      ceilingApplied,
      ceilingXaf,
      availableBalance,
      shortfallXaf: Math.max(0, holdAmount - availableBalance),
    };
  }

  /**
   * Get a specific order by ID with access control
   * Accessible by:
   * - Business that owns the order (order.business_id or platform orders permission)
   * - Client that made the order (order.client_id)
   * - Agent assigned to the order (order.assigned_agent_id)
   */
  async getOrderById(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ): Promise<OrderWithDetails> {
    if (actor) {
      await this.requireBusinessOrderAccess(
        orderId,
        'Unauthorized',
        'Unauthorized',
        actor
      );
    }
    const user = actor
      ? ({
          id: actor.userId,
          business: { id: actor.businessId },
          active_persona: 'business',
        } as any)
      : await this.hasuraUserService.getUser();

    // First, get the order to check ownership
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    // Check access permissions
    let hasAccess = false;
    let accessReason = '';

    if (isActivePersona(user, 'business') && user.business) {
      // Business users can access if they own the order or are admin
      if (order.business_id === user.business.id) {
        hasAccess = true;
        accessReason = 'business_owner';
      } else if (await this.canAccessOrder(user.id, orderId)) {
        hasAccess = true;
        accessReason = 'platform_orders';
      }
    } else if (
      isActivePersona(user, 'client') &&
      order.client?.user_id === user.id
    ) {
      // Client can access their own orders
      hasAccess = true;
      accessReason = 'order_client';
    } else if (
      isActivePersona(user, 'agent') &&
      user.agent &&
      (order.assigned_agent_id === user.agent.id ||
        order.assigned_agent_id === null)
    ) {
      // Agent can access orders assigned to them
      hasAccess = true;
      accessReason = 'assigned_agent';
    }

    if (!hasAccess && (await this.canAccessOrder(user.id, orderId))) {
      hasAccess = true;
      accessReason = 'platform_orders';
    }

    if (!hasAccess) {
      throw new HttpException(
        'Unauthorized to access this order',
        HttpStatus.FORBIDDEN
      );
    }

    // Get comprehensive order data with all relationships
    // For agents, exclude financial fields (order_holds, order item prices).
    // base_delivery_fee, per_km_delivery_fee and subtotal feed commission / hold
    // amounts; total_amount feeds amount_due (cash to collect after a deposit).
    // transformOrderForAgentSync strips all of them from the response.
    const isAgent = isActivePersona(user, 'agent');
    const query = isAgent
      ? `
      query GetOrderById($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          client_id
          business_id
          business_location_id
          assigned_agent_id
          assignment_source
          dedicated_release_until
          delivery_address_id
      fulfillment_method
      fulfillment_timing
      promised_ready_at
      promised_fulfill_by
      shipping_tracking_number
          shipping_carrier
          shipped_at
          received_at
          recipient_name
          recipient_phone
          is_third_party_recipient
          is_diaspora_order
          fulfillment_country
          subtotal
          total_amount
          base_delivery_fee
          per_km_delivery_fee
          delivery_fee_waived
          first_order_delivery_fee_promo
          currency
          current_status
          delivery_overdue_at
          acceptance_state
          acceptance_deadline_at
          acceptance_activates_at
          deposit_amount
          deposit_mobile_payment_transaction_id
          deposit_status
          deposit_refund_status
          deposit_forfeit_reason
          deposit_forfeited_at
          deposit_forfeited_by_user_id
          deposit_refunded_at
          grace_deadline_at
          accepted_at
          busy_extra_prep_minutes
          estimated_prep_minutes
          client_ready_nudge_sent_at
          estimated_delivery_time
          actual_delivery_time
          special_instructions
          preferred_delivery_time
          requires_fast_delivery
          payment_method
          payment_status
          payment_source
          cash_collected_at
          cash_collected_by_user_id
          merchant_cash_amount
          merchant_cash_paid_at
          merchant_cash_received_at
          business_net_total
          merchant_items_subtotal
          item_tax_amount
          commission_amount
          payment_timing
          reconciliation_status
          is_cooked_food_pickup
          eat_in
          eat_in_unavailable
          table_label
          table_id
          client_arrived_at
          pay_after_merchant_confirm
          pay_after_agent_assigned
          payment_requested_at
          verified_agent_delivery
          created_at
          updated_at
          completed_at
          assigned_at
          pickup_by
          pickup_due_at
          pickup_state
          pickup_extension_minutes
          pickup_paused_at
          pickup_pause_reason
          reassignment_count
          agent_arrived_pickup_at
          client {
            id
            user_id
            user {
              id
              first_name
              last_name
              email
              phone_number
            }
          }
          business {
            id
            user_id
            name
            user {
              id
              first_name
              last_name
              email
              phone_number
            }
          }
          business_location {
            id
            name
            location_type
            address {
              id
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
              latitude
              longitude
              instructions
            }
          }
          delivery_address {
            id
            address_line_1
            address_line_2
            city
            state
            postal_code
            country
            latitude
            longitude
            instructions
          }
          assigned_agent {
            id
            user_id
            is_verified
            user {
              id
              first_name
              last_name
              email
              phone_number
              profile_picture_url
            }
          }
          order_items {
            id
            quantity
            special_instructions
            is_cooked_food
            item {
              weight
              weight_unit
              dimensions
              is_fragile
              is_perishable
              is_cooked_food
              item_sub_category {
                name
                item_category {
                  name
                }
              }
            }
          }
          order_status_history {
            id
            order_id
            status
            previous_status
            notes
            changed_by_type
            changed_by_user_id
            created_at
            changed_by_user {
              id
              first_name
              last_name
              email
              agent {
                id
                user {
                  first_name
                  last_name
                  email
                }
              }
              business {
                id
                name
                user {
                  first_name
                  last_name
                  email
                }
              }
              client {
                id
                user {
                  first_name
                  last_name
                  email
                }
              }
            }
          }
          delivery_time_windows {
            id
            order_id
            slot_id
            preferred_date
            time_slot_start
            time_slot_end
            is_confirmed
            special_instructions
            confirmed_at
            confirmed_by
            created_at
            updated_at
            slot {
              id
              slot_name
              slot_type
              start_time
              end_time
              is_active
            }
            confirmedByUser {
              id
              first_name
              last_name
              email
            }
          }
        }
      }
    `
      : `
      query GetOrderById($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          client_id
          business_id
          business_location_id
          assigned_agent_id
          delivery_address_id
      fulfillment_method
      fulfillment_timing
      promised_ready_at
      promised_fulfill_by
      shipping_tracking_number
          shipping_carrier
          shipped_at
          received_at
          recipient_name
          recipient_phone
          recipient_email
          recipient_notify_whatsapp
          is_third_party_recipient
          payer_name
          payer_country
          payer_payment_rail
          fulfillment_country
          is_diaspora_order
          presentment_currency
          presentment_amount
          presentment_fx_rate
          presentment_fx_source
          subtotal
          base_delivery_fee
          per_km_delivery_fee
          delivery_fee_waived
          first_order_delivery_fee_promo
          tax_amount
          tax_jurisdiction
          service_fee
          pricing_version
          commission_pricing_mode
          merchant_items_subtotal
          item_tax_amount
          commission_tax_amount
          service_fee_tax_amount
          client_charged_total
          tax_snapshot { status total_including_tax captured_total_including_tax }
          stripe_receipt_url
          items_tax_exempt
          business_net_total
          total_amount
          currency
          current_status
          delivery_overdue_at
          acceptance_state
          acceptance_deadline_at
          acceptance_activates_at
          grace_deadline_at
          accepted_at
          busy_extra_prep_minutes
          estimated_prep_minutes
          client_ready_nudge_sent_at
          estimated_delivery_time
          actual_delivery_time
          special_instructions
          preferred_delivery_time
          requires_fast_delivery
          payment_method
          payment_status
          payment_source
          cash_collected_at
          cash_collected_by_user_id
          merchant_cash_amount
          merchant_cash_paid_at
          merchant_cash_received_at
          payment_timing
          reconciliation_status
          is_cooked_food_pickup
          eat_in
          eat_in_unavailable
          table_label
          table_id
          client_arrived_at
          pay_after_merchant_confirm
          pay_after_agent_assigned
          payment_requested_at
          verified_agent_delivery
          deposit_amount
          deposit_mobile_payment_transaction_id
          deposit_status
          deposit_refund_status
          deposit_forfeit_reason
          deposit_forfeited_at
          deposit_forfeited_by_user_id
          deposit_refunded_at
          created_at
          updated_at
          completed_at
          assigned_at
          pickup_by
          pickup_due_at
          pickup_state
          pickup_extension_minutes
          pickup_paused_at
          pickup_pause_reason
          reassignment_count
          agent_arrived_pickup_at
          client {
            id
            user_id
            user {
              id
              first_name
              last_name
              email
              phone_number
            }
          }
          business {
            id
            user_id
            name
            user {
              id
              first_name
              last_name
              email
              phone_number
            }
          }
          business_location {
            id
            name
            location_type
            mobile_payment_phone {
              is_verified
            }
            address {
              id
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
              latitude
              longitude
            }
          }
          delivery_address {
            id
            address_line_1
            address_line_2
            city
            state
            postal_code
            country
            latitude
            longitude
          }
          assigned_agent {
            id
            user_id
            is_verified
            user {
              id
              first_name
              last_name
              email
              phone_number
              profile_picture_url
            }
          }
          order_items {
            id
            business_inventory_id
            item_id
            item_name
            item_description
            unit_price
            quantity
            total_price
            merchant_unit_price
            variant_name
            special_instructions
            is_cooked_food
            item {
              id
              sku
              name
              description
              currency
              model
              color
              weight
              weight_unit
              dimensions
              is_cooked_food
              brand {
                id
                name
                description
              }
              item_sub_category {
                id
                name
                description
                item_category {
                  id
                  name
                  description
                }
              }
              item_images(order_by: { display_order: asc }) {
                id
                image_url
                alt_text
                image_type
                display_order
                thumbnail
                thumbnail_status
                display_url
              }
            }
          }
          order_status_history {
            id
            order_id
            status
            previous_status
            notes
            changed_by_type
            changed_by_user_id
            created_at
            changed_by_user {
              id
              first_name
              last_name
              email
              agent {
                id
                user {
                  first_name
                  last_name
                  email
                }
              }
              business {
                id
                name
                user {
                  first_name
                  last_name
                  email
                }
              }
              client {
                id
                user {
                  first_name
                  last_name
                  email
                }
              }
            }
          }
          delivery_time_windows {
            id
            order_id
            slot_id
            preferred_date
            time_slot_start
            time_slot_end
            is_confirmed
            special_instructions
            confirmed_at
            confirmed_by
            created_at
            updated_at
            slot {
              id
              slot_name
              slot_type
              start_time
              end_time
              is_active
            }
            confirmedByUser {
              id
              first_name
              last_name
              email
            }
          }
          order_holds {
            id
            client_id
            agent_id
            client_hold_amount
            agent_hold_amount
            delivery_fees
            currency
            status
            created_at
            updated_at
          }
        }
      }
    `;

    // Load the agent's rating in the same request, only for an active delivery.
    const ratingAgentId: string | null =
      !isAgent &&
      (accessReason === 'order_client' || accessReason === 'business_owner') &&
      isActiveAgentOrder(order as any)
        ? (order as any).assigned_agent_id
        : null;
    let result: any;
    if (ratingAgentId) {
      const close = query.lastIndexOf('}');
      const detailQuery =
        query
          .slice(0, close)
          .replace(
            'query GetOrderById($orderId: uuid!)',
            'query GetOrderById($orderId: uuid!, $agentRatingId: uuid!)'
          ) +
        `        rating_aggregates(
          where: {
            entity_type: { _eq: "agent" }
            entity_id: { _eq: $agentRatingId }
          }
          limit: 1
        ) {
          average_rating
          total_ratings
        }
      }`;
      result = await this.hasuraSystemService.executeQuery(detailQuery, {
        orderId,
        agentRatingId: ratingAgentId,
      });
    } else {
      result = await this.hasuraSystemService.executeQuery(query, {
        orderId,
      });
    }

    const orderData = result.orders_by_pk;
    if (!orderData) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    // Transform order for agents to show commission amounts
    const agentInfo = await this.getAgentInfo();
    if (agentInfo?.isAgent) {
      const commissionConfig =
        await this.commissionsService.getCommissionConfigs();
      const holdPercentage = await this.agentHoldService.getHoldPercentageForAgent();
      const transformedOrder = this.transformOrderForAgentSync(
        orderData,
        agentInfo.isVerified,
        commissionConfig,
        holdPercentage
      );
      const mobileAvailability =
        (orderData as any).assigned_agent_id &&
        (orderData as any).assigned_agent_id === (user as any)?.agent?.id
          ? await this.cashDeliveryPaymentAvailability(orderData)
          : {};
      const doorstepPending =
        (orderData as any).assigned_agent_id &&
        (orderData as any).assigned_agent_id === (user as any)?.agent?.id
          ? await this.cashDeliveryPendingPayment(orderData)
          : {};
      return {
        ...transformedOrder,
        ...mobileAvailability,
        ...doorstepPending,
        access_reason: accessReason,
      };
    }

    // Buyers never see staff notes or staff identities in status history.
    const orderForViewer = isActivePersona(user, 'client')
      ? withClientSafeStatusHistory(orderData, user.id)
      : isCashAtPickupOrder(orderData)
        ? (await this.withBuyerReliability([orderData]))[0]
        : orderData;

    const response = {
      ...withDeliveryContact(orderForViewer),
      access_reason: accessReason,
      // Only the buyer sees the number used at checkout for this unpaid deferred payment.
      ...(accessReason === 'order_client' &&
      (((order as any).pay_after_merchant_confirm === true &&
        order.current_status === 'confirmed') ||
        (isPayAfterAgentAssignedOrder(order as any) &&
          order.current_status === 'assigned_to_agent')) &&
      !isOrderPaymentSettledOrAuthorized(order)
        ? {
            client_payment_phone:
              this.resolveOrderMobileMoneyPhone(order as any) || null,
          }
        : {}),
      ...(accessReason === 'order_client'
        ? await this.clientCashDeliveryPaymentDetails(order)
        : {}),
      // What the client paid, tax included, computed like the client receipt.
      ...(isActivePersona(user, 'client')
        ? (() => {
            const totals = clientOrderTotals(orderData as any);
            return { client_tax_total: totals.taxTotal, client_total_paid: totals.totalPaid };
          })()
        : {}),
      // Clients need remainder for deposit UI (not a DB column)
      ...(Number(orderData.deposit_amount) > 0
        ? {
            amount_due: Math.max(
              0,
              Number(orderData.total_amount || 0) -
                Number(orderData.deposit_amount || 0)
            ),
          }
        : {}),
    };

    if (isActivePersona(user, 'client') || isActivePersona(user, 'business')) {
      const viewer: AgentViewer = isActivePersona(user, 'client')
        ? { persona: 'client', userId: user.id }
        : {
            persona: 'business',
            businessId: user.business?.id ?? null,
            userId: user.id,
          };
      let rating = result.rating_aggregates?.[0] ?? null;
      // Reassigned between the two reads: never show the previous agent's rating.
      if (canViewAssignedAgent(orderData, viewer)) {
        if (ratingAgentId !== orderData.assigned_agent_id) {
          rating = await this.getAgentRating(orderData.assigned_agent_id);
        }
      } else {
        rating = null;
      }
      return withPrivateAssignedAgent(response, viewer, {
        includeCard: true,
        rating,
      });
    }
    return response;
  }

  /** Indexed lookup (unique entity_type + entity_id). A missing rating must not break the order. */
  private async getAgentRating(agentId: string): Promise<any> {
    try {
      const res: any = await this.hasuraSystemService.executeQuery(
        `query GetAssignedAgentRating($agentRatingId: uuid!) {
          rating_aggregates(
            where: {
              entity_type: { _eq: "agent" }
              entity_id: { _eq: $agentRatingId }
            }
            limit: 1
          ) {
            average_rating
            total_ratings
          }
        }`,
        { agentRatingId: agentId }
      );
      return res?.rating_aggregates?.[0] ?? null;
    } catch {
      this.logger.warn('Could not load agent rating');
      return null;
    }
  }

  /**
   * Get all messages for a specific order
   * Accessible by:
   * - Business that owns the order (order.business_id or platform orders permission)
   * - Client that made the order (order.client_id)
   * - Agent assigned to the order (order.assigned_agent_id)
   */
  async getOrderMessages(orderId: string) {
    const user = await this.hasuraUserService.getUser();

    // First, get the order to check ownership
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    // Check access permissions (same logic as getOrderById)
    let hasAccess = false;

    if (isActivePersona(user, 'business') && user.business) {
      if (
        order.business_id === user.business.id ||
        (await this.canAccessOrder(user.id, orderId))
      ) {
        hasAccess = true;
      }
    } else if (
      isActivePersona(user, 'client') &&
      order.client?.user_id === user.id
    ) {
      hasAccess = true;
    } else if (
      isActivePersona(user, 'agent') &&
      user.agent &&
      (order.assigned_agent_id === user.agent.id ||
        order.assigned_agent_id === null)
    ) {
      hasAccess = true;
    }

    if (!hasAccess && (await this.canAccessOrder(user.id, orderId))) {
      hasAccess = true;
    }

    if (!hasAccess) {
      throw new HttpException(
        'Unauthorized to access messages for this order',
        HttpStatus.FORBIDDEN
      );
    }

    // Query messages for this order
    const query = `
      query GetOrderMessages($orderId: uuid!, $entityType: entity_types_enum!) {
        user_messages(
          where: {
            entity_id: { _eq: $orderId }
            entity_type: { _eq: $entityType }
          }
          order_by: { created_at: desc }
        ) {
          id
          user_id
          entity_type
          entity_id
          message
          created_at
          updated_at
          user {
            id
            email
            first_name
            last_name
          }
          entity_type_info {
            id
            comment
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
      entityType: 'order',
    });

    return result.user_messages || [];
  }

  /**
   * Create a new message for a specific order
   * Accessible by:
   * - Business that owns the order (order.business_id or platform orders permission)
   * - Client that made the order (order.client_id)
   * - Agent assigned to the order (order.assigned_agent_id)
   */
  async createOrderMessage(orderId: string, message: string) {
    const user = await this.hasuraUserService.getUser();

    // First, get the order to check ownership
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    // Check access permissions (same logic as getOrderById)
    let hasAccess = false;

    if (isActivePersona(user, 'business') && user.business) {
      if (
        order.business_id === user.business.id ||
        (await this.canAccessOrder(user.id, orderId))
      ) {
        hasAccess = true;
      }
    } else if (
      isActivePersona(user, 'client') &&
      order.client?.user_id === user.id
    ) {
      hasAccess = true;
    } else if (
      isActivePersona(user, 'agent') &&
      user.agent &&
      (order.assigned_agent_id === user.agent.id ||
        order.assigned_agent_id === null)
    ) {
      hasAccess = true;
    }

    if (!hasAccess && (await this.canAccessOrder(user.id, orderId))) {
      hasAccess = true;
    }

    if (!hasAccess) {
      throw new HttpException(
        'Unauthorized to post messages for this order',
        HttpStatus.FORBIDDEN
      );
    }

    // Validate message
    if (!message || !message.trim()) {
      throw new HttpException(
        'Message cannot be empty',
        HttpStatus.BAD_REQUEST
      );
    }

    // Create the message
    const mutation = `
      mutation CreateOrderMessage($user_id: uuid!, $entity_type: entity_types_enum!, $entity_id: uuid!, $message: String!) {
        insert_user_messages_one(object: {
          user_id: $user_id,
          entity_type: $entity_type,
          entity_id: $entity_id,
          message: $message
        }) {
          id
          user_id
          entity_type
          entity_id
          message
          created_at
          updated_at
          user {
            id
            email
            first_name
            last_name
          }
          entity_type_info {
            id
            comment
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeMutation(mutation, {
      user_id: user.id,
      entity_type: 'order',
      entity_id: orderId,
      message: message.trim(),
    });

    if (!result.insert_user_messages_one) {
      throw new HttpException(
        'Failed to create message',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }

    await this.notifyOrderMessageParticipants(
      order,
      user.id,
      result.insert_user_messages_one
    );

    return result.insert_user_messages_one;
  }

  /**
   * Best-effort push notification to the other order participants when a new
   * message is posted. Failures never block the message creation response.
   */
  private async notifyOrderMessageParticipants(
    order: {
      id: string;
      order_number: string;
      client?: { user_id?: string | null } | null;
      business?: { user_id?: string | null } | null;
      assigned_agent?: { user_id?: string | null } | null;
    },
    senderUserId: string,
    created: { user?: { first_name?: string; last_name?: string } }
  ): Promise<void> {
    try {
      const senderName = `${created.user?.first_name ?? ''} ${
        created.user?.last_name ?? ''
      }`.trim();
      const recipientIds = Array.from(
        new Set(
          [
            order.client?.user_id,
            order.business?.user_id,
            order.assigned_agent?.user_id,
          ].filter((id): id is string => !!id && id !== senderUserId)
        )
      );

      await Promise.all(
        recipientIds.map((recipientUserId) =>
          this.notificationsService.sendNewOrderMessagePush({
            recipientUserId,
            orderId: order.id,
            orderNumber: order.order_number,
            senderName,
            persona:
              order.client?.user_id === recipientUserId
                ? 'client'
                : order.business?.user_id === recipientUserId
                  ? 'business'
                  : order.assigned_agent?.user_id === recipientUserId
                    ? 'agent'
                    : undefined,
          })
        )
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to send order message push for order ${order.order_number}: ${
          error?.message ?? String(error)
        }`
      );
    }
  }

  async dropOrder(request: OrderStatusChangeRequest) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can drop orders'
    );
    const agent = this.requireAgentRecord(user);
    // Get the order and check if assigned to this agent and in assigned_to_agent status
    const order = await this.getOrderDetails(request.orderId);
    if (!order)
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.current_status !== 'assigned_to_agent') {
      throw new HttpException(
        'Order is not in assigned_to_agent status',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'You are not assigned to this order',
        HttpStatus.FORBIDDEN
      );
    }
    if (isCashDeliveryMerchantCashPaid(order as any)) {
      throw cashDeliveryMerchantCashPaidError();
    }
    // Clear assigned_agent_id and set status to ready_for_pickup.
    // merchant_cash_paid_at must still be null so a cash handoff cannot be dropped.
    const mutation = `
      mutation DropOrder($orderId: uuid!, $agentId: uuid!) {
        update_orders(
          where: {
            id: { _eq: $orderId }
            current_status: { _eq: assigned_to_agent }
            assigned_agent_id: { _eq: $agentId }
            merchant_cash_paid_at: { _is_null: true }
          }
          _set: { assigned_agent_id: null, current_status: ready_for_pickup }
        ) {
          affected_rows
          returning { id current_status assigned_agent_id }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeMutation(mutation, {
      orderId: request.orderId,
      agentId: agent.id,
    });
    if (Number(result?.update_orders?.affected_rows ?? 0) !== 1) {
      const fresh = await this.getOrderDetails(request.orderId);
      if (isCashDeliveryMerchantCashPaid(fresh as any)) {
        throw cashDeliveryMerchantCashPaidError();
      }
      throw new HttpException(
        'The order changed before it could be dropped. Refresh and try again.',
        HttpStatus.CONFLICT
      );
    }
    // Coverage Take reopens leftover `accepted` dedicated rows. Decline this
    // agent and clear designated stamps so they cannot reclaim and the next
    // agent does not inherit their cutoff/strike window (#770 sibling).
    await this.orderReassignmentService.afterDroppedDesignatedAssignment(
      request.orderId,
      agent.id,
      user.id
    );
    // Add order status history entry
    await this.createStatusHistoryEntry(
      request.orderId,
      'ready_for_pickup',
      'Order dropped by agent and made available for other agents',
      'agent',
      user.id
    );

    const agentAccount = await this.hasuraSystemService.getAccount(
      user.id,
      order.currency
    );

    const orderHold = await this.getOrCreateOrderHold(order.id);

    await this.updateOrderHold(orderHold.id, {
      status: 'cancelled',
    });

    await this.releaseDroppedAgentHold(order, agentAccount.id, orderHold.agent_hold_amount);
    await this.orderPickupMonitorService.clearMonitoring(request.orderId);
    if (isPayAfterAgentAssignedOrder(order as any)) {
      await this.hasuraSystemService
        .executeMutation(
          `mutation ResetDispatchAfterDrop($id: uuid!) {
            update_orders_by_pk(
              pk_columns: { id: $id }
              _set: { dispatch_round: 0, dispatch_exhausted_at: null, updated_at: "now()" }
            ) { id }
          }`,
          { id: request.orderId }
        )
        .catch(() => undefined);
      void this.orderOffersService.runDispatchRound(request.orderId, 1);
    }
    return {
      success: true,
      order: result.update_orders?.returning?.[0] ?? {
        id: request.orderId,
        current_status: 'ready_for_pickup',
        assigned_agent_id: null,
      },
      message: 'Order dropped and made available for other agents.',
    };
  }

  /**
   * Get current time in UTC
   * @param _timezone - IANA timezone identifier (unused, kept for API consistency)
   * @returns Date object representing the current moment in UTC
   */
  private getCurrentTimeInTimezone(_timezone: string): Date {
    // Simply return current time in UTC
    return new Date();
  }

  private async resolveOrderDeliveryTimezone(
    order: Orders,
    countryCode: string
  ): Promise<string> {
    const clientTz = order.client?.user?.timezone;
    if (clientTz && isValidIanaTimezone(clientTz)) {
      return clientTz;
    }
    const configTz = await this.deliveryConfigService.getTimezone(countryCode);
    if (configTz && isValidIanaTimezone(configTz)) {
      return configTz;
    }
    const fromCountry = timezoneFromAddressCountryCode(
      order.delivery_address?.country ?? countryCode
    );
    if (isValidIanaTimezone(fromCountry)) {
      return fromCountry;
    }
    return DEFAULT_USER_TIMEZONE;
  }

  /**
   * Create a date-time in the specified timezone and convert it to UTC for comparison
   */
  private createDateTimeInTimezone(
    preferredDate: string | Date,
    hours: number,
    minutes: number,
    timezone: string
  ): Date {
    try {
      const { year, month, day } =
        parseCalendarDatePartsFromPreferredDate(preferredDate);

      const dateTimeInTimezone = DateTime.fromObject(
        {
          year,
          month,
          day,
          hour: hours,
          minute: minutes,
          second: 0,
        },
        { zone: timezone }
      );

      if (!dateTimeInTimezone.isValid) {
        this.logger.error(
          `Invalid datetime created in timezone ${timezone}: ${dateTimeInTimezone.invalidReason}`
        );
        throw new Error(
          `Invalid datetime: ${dateTimeInTimezone.invalidReason}`
        );
      }

      // Convert to UTC and return as Date object
      const utcDate = dateTimeInTimezone.toUTC().toJSDate();

      this.logger.debug(
        `Created datetime in ${timezone}: ${dateTimeInTimezone.toISO()} (UTC: ${utcDate.toISOString()})`
      );

      return utcDate;
    } catch (error: any) {
      this.logger.error(
        `Error creating datetime in timezone ${timezone}: ${error.message}`
      );
      throw error;
    }
  }

  private async getOrderDetails(orderId: string): Promise<Orders | null> {
    const query = `
      query GetOrder($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          current_status
          acceptance_state
          acceptance_deadline_at
          acceptance_activates_at
          grace_deadline_at
          accepted_at
          busy_extra_prep_minutes
          estimated_prep_minutes
          client_ready_nudge_sent_at
          pickup_reminder_last_sent_at
          created_at
          subtotal
          base_delivery_fee
          per_km_delivery_fee
          delivery_fee_waived
          first_order_delivery_fee_promo
          first_order_base_delivery_discount_amount
          tax_amount
          service_fee
          pricing_version
          merchant_items_subtotal
          item_tax_amount
          commission_tax_amount
          service_fee_tax_amount
          client_charged_total
          tax_snapshot { status total_including_tax captured_total_including_tax }
          stripe_receipt_url
          items_tax_exempt
          business_net_total
          total_amount
          currency
          payment_method
          payment_status
          payment_source
          cash_collected_at
          cash_collected_by_user_id
          merchant_cash_amount
          merchant_cash_paid_at
          merchant_cash_received_at
          merchant_cash_paid_by_user_id
          delivery_confirmation_method
          cash_delivery_commission_amount: commission_amount
          payment_timing
          payment_failed_at
          payment_failure_message
          payer_phone
          reconciliation_status
          is_cooked_food_pickup
          eat_in
          eat_in_unavailable
          table_label
          table_id
          client_arrived_at
          pay_after_merchant_confirm
          pay_after_agent_assigned
          payment_requested_at
          deposit_amount
          deposit_mobile_payment_transaction_id
          deposit_status
          deposit_refund_status
          deposit_forfeit_reason
          deposit_forfeited_at
          deposit_forfeited_by_user_id
          deposit_refunded_at
          cancelled_by
          cancellation_notes
          completed_at
          business_id
          client_id
          delivery_address_id
          fulfillment_method
          is_diaspora_order
          dispatch_ready_at
          pickup_by
          dispatch_round
          dispatch_exhausted_at
          assigned_at
          pickup_due_at
          pickup_state
          pickup_extension_minutes
          pickup_paused_at
          pickup_pause_reason
          reassignment_count
          agent_arrived_pickup_at
          estimated_delivery_time
          client {
            user_id
            user {
              id
              timezone
              first_name
              last_name
              email
              phone_number
              preferred_language
            }
          }
          business {
            user_id
            name
          }
          business_location_id
          business_location {
            id
            address_id
            mobile_payment_phone {
              is_verified
            }
            address {
              country
              latitude
              longitude
            }
          }
          delivery_address {
            country
          }
          assigned_agent_id
          assigned_agent {
            user_id
            is_verified
            status
            user {
              first_name
              last_name
              email
              preferred_language
              phone_number
            }
          }
          delivery_pin_hash
          delivery_pin_attempts
          delivery_overwrite_code_hash
          delivery_overwrite_code_used_at
          order_items {
            id
            business_inventory_id
            item_variant_id
            quantity
            is_cooked_food
            variant_snapshot
          }
          delivery_time_windows {
            id
            order_id
            slot_id
            preferred_date
            time_slot_start
            time_slot_end
            is_confirmed
            special_instructions
            confirmed_at
            confirmed_by
            created_at
            updated_at
            slot {
              id
              slot_name
              slot_type
              start_time
              end_time
              is_active
            }
            confirmedByUser {
              id
              first_name
              last_name
              email
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
    });
    const order = result.orders_by_pk;
    if (order && 'cash_delivery_commission_amount' in order) {
      // Only Cash at Delivery needs the saved commission here (ledger breakdown).
      // Other orders keep their existing settlement behavior.
      const { cash_delivery_commission_amount, ...rest } = order;
      return isCashAtDeliveryOrder(rest)
        ? { ...rest, commission_amount: cash_delivery_commission_amount }
        : rest;
    }
    return order;
  }

  /**
   * Internal contact details for platform support to send email or SMS.
   * The admin controller must verify platform permissions and order scope
   * first. This data must not be returned to client or business responses.
   */
  async getAgentContactForPlatformSupport(orderId: string): Promise<{
    user_id?: string | null;
    user?: {
      id?: string | null;
      email?: string | null;
      phone_number?: string | null;
    } | null;
  } | null> {
    const res: any = await this.hasuraSystemService.executeQuery(
      `query GetPlatformSupportAgentContact($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          assigned_agent {
            user_id
            user {
              id
              email
              phone_number
            }
          }
        }
      }`,
      { orderId }
    );
    return res?.orders_by_pk?.assigned_agent ?? null;
  }

  /**
   * Action responses for merchant confirmation and store pickup never need
   * the delivery agent's personal data. The order detail endpoint provides
   * the current agent card when a delivery is active.
   */
  private async getActionOrderWithoutAgentDetails(
    orderId: string
  ): Promise<Orders | null> {
    const order = await this.getOrderDetails(orderId);
    if (!order || !(order as any).assigned_agent) return order;
    const agent = (order as any).assigned_agent;
    return {
      ...order,
      assigned_agent: {
        ...(agent.id ? { id: agent.id } : {}),
        ...(agent.user_id ? { user_id: agent.user_id } : {}),
        user: null,
      },
    } as unknown as Orders;
  }

  /**
   * Get agent earnings for a specific order. Only the assigned agent can access.
   */
  async getOrderAgentEarnings(orderId: string): Promise<{
    success: boolean;
    earnings: {
      totalEarnings: number;
      baseDeliveryCommission: number;
      perKmDeliveryCommission: number;
      currency: string;
    };
    message?: string;
  }> {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agents can access order earnings'
    );
    const agent = this.requireAgentRecord(user);
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'Unauthorized to access this order earnings',
        HttpStatus.FORBIDDEN
      );
    }
    const config = await this.commissionsService.getCommissionConfigs();
    const earnings = this.commissionsService.calculateAgentEarningsSync(
      {
        id: order.id,
        base_delivery_fee: order.base_delivery_fee ?? 0,
        per_km_delivery_fee: order.per_km_delivery_fee ?? 0,
        currency: order.currency ?? 'XAF',
        first_order_delivery_fee_promo: !!(
          order as { first_order_delivery_fee_promo?: boolean }
        ).first_order_delivery_fee_promo,
      },
      agent.is_verified ?? false,
      config
    );
    return {
      success: true,
      earnings: {
        totalEarnings: earnings.totalEarnings,
        baseDeliveryCommission: earnings.baseDeliveryCommission,
        perKmDeliveryCommission: earnings.perKmDeliveryCommission,
        currency: earnings.currency,
      },
      message: 'Agent earnings calculated successfully',
    };
  }

  private async getOrderDetailsByNumber(
    orderNumber: string
  ): Promise<Orders | null> {
    const query = `
      query GetOrderByNumber($orderNumber: String!) {
        orders(where: { order_number: { _eq: $orderNumber } }, limit: 1) {
          id
          order_number
          current_status
          assigned_agent_id
          acceptance_state
          acceptance_deadline_at
          acceptance_activates_at
          subtotal
          base_delivery_fee
          per_km_delivery_fee
          delivery_fee_waived
          first_order_delivery_fee_promo
          tax_amount
          service_fee
          pricing_version
          merchant_items_subtotal
          item_tax_amount
          commission_tax_amount
          service_fee_tax_amount
          client_charged_total
          tax_snapshot { status total_including_tax captured_total_including_tax }
          stripe_receipt_url
          items_tax_exempt
          business_net_total
          total_amount
          currency
          payment_method
          payment_status
          payment_source
          cash_collected_at
          cash_collected_by_user_id
          payment_timing
          reconciliation_status
          is_cooked_food_pickup
          eat_in
          eat_in_unavailable
          table_label
          table_id
          client_arrived_at
          pay_after_merchant_confirm
          pay_after_agent_assigned
          payment_requested_at
          deposit_amount
          deposit_mobile_payment_transaction_id
          deposit_status
          deposit_refund_status
          deposit_forfeit_reason
          deposit_forfeited_at
          deposit_forfeited_by_user_id
          deposit_refunded_at
          estimated_delivery_time
          special_instructions
          business_id
          client_id
          delivery_address_id
          fulfillment_method
          pay_after_merchant_confirm
          pay_after_agent_assigned
          payment_requested_at
          requires_fast_delivery
          client {
            user_id
            user {
              id
              first_name
              last_name
              email
              phone_number
              preferred_language
            }
          }
          business_location {
            id
            name
            address_id
            business {
              id
              name
              is_verified
              user {
                id
                email
                preferred_language
              }
            }
            address {
              id
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
              instructions
            }
          }
          delivery_address {
            id
            address_line_1
            address_line_2
            city
            state
            postal_code
            country
            instructions
          }
          assigned_agent_id
          assigned_agent {
            user_id
            user {
              id
              first_name
              last_name
              email
              preferred_language
              profile_picture_url
            }
          }
          order_items {
            id
            item_name
            quantity
            unit_price
            total_price
            merchant_unit_price
            business_inventory_id
            business_inventory {
              id
              item {
                id
                name
              }
            }
          }
          delivery_time_windows {
            id
            order_id
            slot_id
            preferred_date
            time_slot_start
            time_slot_end
            is_confirmed
            special_instructions
            confirmed_at
            confirmed_by
            created_at
            updated_at
            slot {
              id
              slot_name
              slot_type
              start_time
              end_time
              is_active
            }
            confirmedByUser {
              id
              first_name
              last_name
              email
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      orderNumber,
    });
    return result.orders[0] || null;
  }

  /**
   * Get order by number for HTTP clients. Applies agent API transforms (hides
   * financial fields). Do not use for settlement, holds, or payment callbacks.
   */
  async getOrderByNumber(orderNumber: string): Promise<Orders> {
    if (!orderNumber) {
      throw new HttpException(
        'Order number is required',
        HttpStatus.BAD_REQUEST
      );
    }

    const order = await this.getOrderDetailsByNumber(orderNumber);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    // Transform order for agents to show commission amounts
    const agentInfo = await this.getAgentInfo();
    if (agentInfo?.isAgent) {
      const commissionConfig =
        await this.commissionsService.getCommissionConfigs();
      const holdPercentage = await this.agentHoldService.getHoldPercentageForAgent();
      return this.transformOrderForAgentSync(
        order,
        agentInfo.isVerified,
        commissionConfig,
        holdPercentage
      );
    }

    const user = await this.hasuraUserService.getUser();
    let viewer: AgentViewer = { persona: 'client', userId: null };
    if (isActivePersona(user, 'client')) {
      viewer = { persona: 'client', userId: user.id };
    } else if (isActivePersona(user, 'business')) {
      viewer = {
        persona: 'business',
        businessId: user.business?.id ?? null,
        userId: user.id,
      };
    }
    return isActivePersona(user, 'client')
      ? withPrivateAssignedAgent(
          withClientSafeStatusHistory(order as any, user.id),
          viewer
        )
      : withPrivateAssignedAgent(order as any, viewer);
  }

  /**
   * Full order row by number for settlement, notifications, and webhooks.
   * Never applies agent API transforms.
   */
  async getOrderForProcessingByNumber(orderNumber: string): Promise<Orders> {
    return this.requireOrderDetailsByNumber(orderNumber);
  }

  /**
   * Finalize order after wallet/mobile incoming payment: holds (pay_now), order_hold row, notifications.
   * Pay-at-delivery: mobile credit is already on the client wallet; settlement debits the client and
   * distributes to business/agent via commission flows (no client hold/release).
   */
  async finalizeOrderAfterAuthorization(transaction: any): Promise<void> {
    try {
      const orderNumber = transaction.entity_id || transaction.reference;
      const order = await this.requireOrderDetailsByNumber(orderNumber);
      if (await this.abortFinalizeOnTerminalOrder(order, 'authorization')) {
        return;
      }
      const paymentTiming = (order as any).payment_timing as
        | 'pay_now'
        | 'pay_at_delivery'
        | 'pay_at_pickup'
        | undefined;
      if (paymentTiming !== 'pay_now') return;
      if ((order as any).payment_status === 'authorized') return;
      if (this.isTerminalOrderForPaymentFinalize(order)) {
        await this.rejectLateStripePaymentForOrder(order);
        return;
      }

      const at = new Date().toISOString();
      const paymentIntentId = transaction.transaction_id ?? null;
      const authorized = await this.tryAuthorizePendingOrder({
        orderId: order.id,
        at,
        paymentIntentId,
      });
      if (!authorized) {
        await this.rejectLateStripePaymentForOrder(order);
        return;
      }

      await this.createStatusHistoryEntry(
        order.id,
        'pending',
        'Card authorized; awaiting business confirmation',
        'system',
        order.client?.user_id ?? order.client_id,
        undefined
      );

      const orderWithDetails = await this.requireOrderDetailsByNumber(
        order.order_number
      );
      if (shouldMintDeliveryPin(orderWithDetails as { fulfillment_method?: string })) {
        const deliveryPin = this.deliveryPinService.generatePin();
        const deliveryPinHash = this.deliveryPinService.hashPin(
          orderWithDetails.id,
          deliveryPin
        );
        await this.setOrderDeliveryPinHash(orderWithDetails.id, deliveryPinHash);
        await this.deliveryPinService.setPinForClient(
          orderWithDetails.id,
          deliveryPin
        );
        await this.shareDeliveryPinWithRecipient(
          orderWithDetails.id,
          deliveryPin
        );
      }
      try {
        await this.orderAcceptanceService.startAcceptanceSla(order.id);
      } catch (slaError: any) {
        this.logger.warn(
          `Failed to start acceptance SLA after authorization for ${order.id}: ${slaError?.message}`
        );
      }
      void this.remindBusinessToConfirmCoveredOrder(order.id);
      await this.sendOrderPlacedNotifications(orderWithDetails, 'pending');
    } catch (error) {
      this.logger.error(
        `Failed to authorize order payment: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw error;
    }
  }

  async finalizeOrderAfterIncomingPayment(transaction: any): Promise<void> {
    try {
      const orderNumber = transaction.entity_id || transaction.reference;
      const order = await this.requireOrderDetailsByNumber(orderNumber);
      if (isCashAtDeliveryOrder(order)) {
        await this.finalizeCashDeliveryMobilePayment(order, transaction);
        return;
      }
      if (this.isPayAfterMomoTx(order, transaction)) {
        // #545: duplicate / post-cancel SUCCESS stays in the wallet (D5) + alert, once per tx.
        if (transaction.error_code === DUPLICATE_PAYMENT_CREDITED) return;
        const extra = await this.classifyExtraOrderPayment(order, transaction);
        if (extra) {
          await this.recordDuplicateOrderPayment(order, transaction, extra, true);
          return;
        }
      }
      if (await this.abortFinalizeOnTerminalOrder(order, 'payment')) {
        return;
      }
      const paymentTiming = (order as any).payment_timing as
        | 'pay_now'
        | 'pay_at_delivery'
        | 'pay_at_pickup'
        | undefined;

      if (this.isTerminalOrderForPaymentFinalize(order)) {
        await this.rejectLateStripePaymentForOrder(order);
        return;
      }

      if (
        paymentTiming === 'pay_now' &&
        (order as any).payment_status === 'paid'
      ) {
        return;
      }

      if ((order as any).pay_after_merchant_confirm === true) {
        await this.finalizeCookedFoodPayAfterConfirm(order);
        return;
      }

      if (isPayAfterAgentAssignedOrder(order as any)) {
        await this.finalizePayAfterAgentAssignedPayment(
          order,
          transaction.account_id
        );
        return;
      }

      if (
        paymentTiming === 'pay_at_delivery' ||
        paymentTiming === 'pay_at_pickup'
      ) {
        await this.finalizePayAtDeliveryPaymentAndComplete(order);
        return;
      }

      await this.finalizeClientOrderPayment(order, transaction.account_id);
    } catch (error) {
      this.logger.error(
        `Failed to process order payment: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw error;
    }
  }

  /**
   * Finalize deposit after successful MoMo callback.
   *
   * CRITICAL: This is NOT a full order payment. Do not call finalizePayAtDeliveryPaymentAndComplete.
   *
   * On deposit SUCCESS:
   * - Credit client wallet then hold (withheld) so client cannot withdraw
   * - CAS-mark deposit paid + pending only while the order is still live
   * - Terminal or CAS lose to cancel: capture ledger then refund (never resurrect)
   * - CAS lose to a concurrent SUCCESS winner: repair hold only, do not refund
   * - Start acceptance SLA only after a successful live CAS
   *
   * Settlement: At Delivered/remainder paid, release the deposit hold then debit
   * client for FULL total (deposit + remainder) and credit merchant from full GMV.
   */
  async finalizeDepositAfterCallback(
    orderNumber: string,
    transactionDbId: string
  ): Promise<void> {
    try {
      const order = await this.requireOrderDetailsByNumber(orderNumber);
      this.assertDepositCallbackTxnMatches(order, transactionDbId);

      const depositStatus = (order as any).deposit_status as string | undefined;
      if (depositStatus && RESOLVED_DEPOSIT_STATUSES.has(depositStatus)) {
        // Late / replayed SUCCESS after the deposit was forfeited, refunded or
        // applied: the ledger already has the credit; move nothing, do not throw.
        this.logger.log(
          `deposit_callback_noop order=${orderNumber} deposit_status=${depositStatus}`
        );
        return;
      }

      if (depositStatus === 'paid') {
        await this.repairPaidDepositHoldIfMissing(order, transactionDbId);
        if (this.isTerminalForDepositCallback(order.current_status)) {
          await this.refundPaidDepositOnTerminalOrder(order.id);
        }
        return;
      }

      await this.creditAndHoldOrderDeposit(order, transactionDbId);
      if (this.isTerminalForDepositCallback(order.current_status)) {
        await this.refundLateDepositWithoutResurrecting(order.id);
        return;
      }

      const claimed = await this.casActivatePaidDeposit(order.id);
      if (!claimed) {
        await this.resolveLostPaidDepositCas(orderNumber, transactionDbId);
        return;
      }

      const depositAmount = (order as any).deposit_amount || 0;
      const amountDue = Math.max(0, (order.total_amount || 0) - depositAmount);
      this.logger.log(
        `Deposit ${depositAmount} captured and held for order ${orderNumber}. ` +
        `Amount due: ${amountDue}. Transitioning to pending (awaiting merchant).`
      );

      // Settlement math: At Delivered, full order total will be debited from client wallet
      // and settled to merchant, so deposit is counted once in GMV, not double-paid to merchant.

      // Start acceptance SLA now that deposit is captured
      try {
        await this.orderAcceptanceService.startAcceptanceSla(order.id);
      } catch (error: any) {
        this.logger.warn(
          `Failed to start acceptance SLA after deposit for ${order.id}: ${error?.message}`
        );
      }
      void this.remindBusinessToConfirmCoveredOrder(order.id);

      // Send order.created message to SQS queue after deposit success
      try {
        await this.orderQueueService.sendOrderCreatedMessage(order.id);
      } catch (error) {
        this.logger.error(
          `Failed to send order.created message to SQS after deposit for order ${order.id}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }

      // Send order created notifications
      try {
        const notificationsEnabled =
          this.configService.get('notification').orderStatusChangeEnabled;
        if (notificationsEnabled) {
          const orderWithDetails = await this.requireOrderDetailsByNumber(
            order.order_number
          );
          const notifyAddress = resolveOrderNotificationAddress(orderWithDetails);
          if (
            orderWithDetails?.business_location?.business?.name &&
            orderWithDetails?.business_location?.business?.user?.email &&
            notifyAddress
          ) {
            const businessId =
              orderWithDetails.business_id ||
              orderWithDetails.business_location?.business?.id ||
              orderWithDetails.business?.id;
            const acceptanceNotify = await this.resolveAcceptanceNotifyFields(
              businessId,
              (orderWithDetails as any).acceptance_state,
              (orderWithDetails as any).acceptance_activates_at
            );

            const notificationData: NotificationData = {
              orderId: orderWithDetails.id,
              clientId: orderWithDetails.client?.id,
              clientUserId: orderWithDetails.client?.user?.id ?? undefined,
              businessUserId:
                orderWithDetails.business_location?.business?.user?.id ??
                orderWithDetails.business?.user_id ??
                undefined,
              orderNumber: orderWithDetails.order_number,
              clientName: `${orderWithDetails.client?.user?.first_name || ''} ${
                orderWithDetails.client?.user?.last_name || ''
              }`.trim(),
              clientEmail: orderWithDetails.client?.user?.email,
              clientPreferredLanguage: (
                orderWithDetails.client?.user as { preferred_language?: string }
              )?.preferred_language,
              businessName: orderWithDetails.business_location.business.name,
              businessLocationName: orderWithDetails.business_location?.name || undefined,
              businessEmail: orderWithDetails.business_location.business.user.email,
              businessPreferredLanguage: (
                orderWithDetails.business_location.business.user as {
                  preferred_language?: string;
                }
              )?.preferred_language,
              businessVerified:
                orderWithDetails.business_location.business.is_verified || false,
              agentPreferredLanguage: (
                orderWithDetails.assigned_agent?.user as {
                  preferred_language?: string;
                }
              )?.preferred_language,
              orderStatus: 'pending',
              orderItems:
                orderWithDetails.order_items?.map((item: any) => ({
                  name: item.item_name || 'Unknown Item',
                  quantity: item.quantity || 0,
                  unitPrice: item.unit_price || 0,
                  totalPrice: item.total_price || 0,
                  merchantUnitPrice: item.merchant_unit_price != null ? Number(item.merchant_unit_price) : null,
                })) || [],
              subtotal: orderWithDetails.subtotal || 0,
              deliveryFee:
                (orderWithDetails.base_delivery_fee || 0) +
                (orderWithDetails.per_km_delivery_fee || 0),
              fastDeliveryFee: orderWithDetails.per_km_delivery_fee || 0,
              taxAmount: orderWithDetails.tax_amount || 0,
              serviceFee: Number(orderWithDetails.service_fee) || 0,
              pricingVersion: Number((orderWithDetails as any).pricing_version) || 1,
              merchantItemsSubtotal: (orderWithDetails as any).merchant_items_subtotal != null ? Number((orderWithDetails as any).merchant_items_subtotal) : null,
              itemTaxAmount: (orderWithDetails as any).item_tax_amount != null ? Number((orderWithDetails as any).item_tax_amount) : null,
              totalAmount: orderWithDetails.total_amount || 0,
              currency: orderWithDetails.currency || 'USD',
              deliveryAddress: this.formatAddress(notifyAddress as Addresses),
              clientTotals: clientOrderTotals(orderWithDetails as any),
              estimatedDeliveryTime:
                orderWithDetails.estimated_delivery_time || undefined,
              specialInstructions: orderWithDetails.special_instructions || undefined,
              fulfillmentMethod:
                (orderWithDetails as any).fulfillment_method || undefined,
              fulfillmentTiming:
                (orderWithDetails as any).fulfillment_timing || undefined,
              ...acceptanceNotify,
            };

            await this.notificationsService.sendOrderCreatedNotifications(
              notificationData
            );
          }
        }
      } catch (error) {
        this.logger.error(
          `Failed to send order created notifications after deposit: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    } catch (error: any) {
      this.logger.error(
        `Failed to finalize deposit for order ${orderNumber}:`,
        safeErrorMessage(error)
      );
      throw error;
    }
  }

  private throwDepositAttemptInFlight(
    orderNumber: string,
    existingTxn: Pick<MobilePaymentTransaction, 'id' | 'status'>,
    depositStatus?: string
  ): never {
    this.logger.warn(
      `Blocking retry-deposit-payment for order ${orderNumber} — prior deposit ${existingTxn.id} is ${existingTxn.status}`
    );
    throw new HttpException(
      {
        success: false,
        message:
          existingTxn.status === 'processing'
            ? 'Prior deposit payment is still being finalized. Please wait.'
            : 'Prior deposit payment is still pending. Please wait or poll the existing transaction.',
        code: 'DEPOSIT_PAYMENT_PENDING',
        existing_transaction_id: existingTxn.id,
        deposit_status: depositStatus,
      },
      HttpStatus.CONFLICT
    );
  }

  private async completePaidDepositFromSucceededTxn(
    orderNumber: string,
    transactionDbId: string
  ): Promise<{
    success: true;
    message: string;
    current_status: string;
    deposit_status: 'paid';
  }> {
    this.logger.warn(
      `Replaying deposit finalize for order ${orderNumber} — prior txn ${transactionDbId} succeeded but deposit still pending`
    );
    await this.finalizeDepositAfterCallback(orderNumber, transactionDbId);
    return {
      success: true,
      message: 'Deposit payment completed',
      current_status: 'pending',
      deposit_status: 'paid',
    };
  }

  private depositLedgerReferenceId(
    transactionDbId: string,
    orderDepositTxnId?: string
  ): string {
    const referenceId = transactionDbId || orderDepositTxnId;
    if (!referenceId) {
      throw new Error('Missing deposit mobile payment transaction id');
    }
    return referenceId;
  }

  private isTerminalForDepositCallback(status?: string): boolean {
    return (
      status === 'cancelled' || status === 'failed' || status === 'refunded'
    );
  }

  private assertDepositCallbackTxnMatches(
    order: { order_number: string },
    transactionDbId: string
  ): void {
    const depositTxnId = (order as any).deposit_mobile_payment_transaction_id;
    if (transactionDbId && depositTxnId && transactionDbId !== depositTxnId) {
      throw new Error(
        `Transaction ID mismatch for deposit callback on ${order.order_number}: ` +
          `callback=${transactionDbId}, order FK=${depositTxnId}`
      );
    }
  }

  private async creditAndHoldOrderDeposit(
    order: any,
    transactionDbId: string
  ): Promise<void> {
    const depositAmount = order.deposit_amount || 0;
    if (!depositAmount || depositAmount <= 0) return;
    const clientAccount = await this.requireClientAccountForDeposit(order);
    await this.depositLedgerService.creditAndHoldDeposit({
      clientAccountId: clientAccount.id,
      amount: depositAmount,
      orderNumber: order.order_number,
      depositTransactionId: this.depositLedgerReferenceId(
        transactionDbId,
        order.deposit_mobile_payment_transaction_id
      ),
    });
  }

  private async requireClientAccountForDeposit(
    order: any
  ): Promise<{ id: string }> {
    const clientAccount = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    if (!clientAccount?.id) {
      throw new Error(
        `No account found for client user ${order.client.user_id} currency ${order.currency}`
      );
    }
    return clientAccount;
  }

  private async resolveLostPaidDepositCas(
    orderNumber: string,
    transactionDbId: string
  ): Promise<void> {
    const fresh = await this.requireOrderDetailsByNumber(orderNumber);
    if (this.isTerminalForDepositCallback(fresh.current_status)) {
      await this.refundLateDepositWithoutResurrecting(fresh.id);
      return;
    }
    if ((fresh as any).deposit_status === 'paid') {
      await this.repairPaidDepositHoldIfMissing(fresh, transactionDbId);
      return;
    }
    this.logger.error(
      `Deposit CAS lost for live unpaid order ${orderNumber} ` +
        `(status=${fresh.current_status}, deposit=${(fresh as any).deposit_status}); not refunding`
    );
  }

  private async casActivatePaidDeposit(orderId: string): Promise<boolean> {
    const result = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(CAS_ACTIVATE_PAID_DEPOSIT, {
      orderId,
      now: new Date().toISOString(),
      liveStatuses: ['pending_payment', 'pending'],
      pendingDeposit: ['pending', 'failed'],
    });
    return (result?.update_orders?.affected_rows ?? 0) === 1;
  }

  private async markDepositCapturedOnly(orderId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(MARK_DEPOSIT_CAPTURED_ONLY, {
      orderId,
      pendingDeposit: ['pending', 'failed'],
    });
  }

  private async refundLateDepositWithoutResurrecting(
    orderId: string
  ): Promise<void> {
    await this.markDepositCapturedOnly(orderId);
    await this.refundPaidDepositOnTerminalOrder(orderId);
  }

  private async refundPaidDepositOnTerminalOrder(
    orderId: string
  ): Promise<void> {
    const result = await this.depositRefundService.refundDeposit(orderId, {
      allowAfterLock: true,
    });
    if (
      result.success ||
      result.errorCode === 'ALREADY_REFUNDED' ||
      result.errorCode === 'DEPOSIT_NOT_CAPTURED' ||
      result.errorCode === 'DEPOSIT_FORFEITED' ||
      result.errorCode === 'DEPOSIT_APPLIED'
    ) {
      return;
    }
    throw new Error(result.message || 'Late deposit refund failed');
  }

  /** Idempotent catch-up when deposit was credited without a hold. */
  private async repairPaidDepositHoldIfMissing(
    order: any,
    transactionDbId?: string
  ): Promise<void> {
    const depositAmount = Number(order.deposit_amount) || 0;
    const depositTxnId =
      transactionDbId || order.deposit_mobile_payment_transaction_id;
    if (depositAmount <= 0 || !depositTxnId) return;
    const clientAccount = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    if (!clientAccount?.id) return;
    try {
      await this.depositLedgerService.ensureDepositHeld({
        clientAccountId: clientAccount.id,
        amount: depositAmount,
        orderNumber: order.order_number,
        depositTransactionId: depositTxnId,
      });
    } catch (error: any) {
      this.logger.error(
        `Failed to repair deposit hold for order ${order.order_number}: ${error?.message}`
      );
    }
  }

  /**
   * Cash exception consumes the held reservation deposit before complete.
   * Fail closed: do not mark complete if apply throws (partial release+debit).
   */
  private paidDepositApplyParams(order: Orders): {
    amount: number;
    depositTxnId: string;
    userId: string;
  } | null {
    const amount = Number((order as any).deposit_amount) || 0;
    const depositTxnId = (order as any)
      .deposit_mobile_payment_transaction_id as string | undefined;
    const userId = order.client?.user_id;
    const status = (order as any).deposit_status;
    // 'applied' = an earlier attempt already claimed it: resume the keyed moves.
    if ((status !== 'paid' && status !== 'applied') || amount <= 0 || !depositTxnId || !userId) {
      return null;
    }
    return { amount, depositTxnId, userId };
  }

  /**
   * Settlement consumes the held deposit: claim it (paid → applied) before any
   * ledger move so a racing no-show forfeit or refund cannot also take it.
   * Returns true when the caller should run the (idempotent) deposit ledger moves.
   */
  private async claimDepositForSettlement(order: Orders): Promise<boolean> {
    const status = await this.depositRefundService.claimDepositApplied(order.id);
    if (status === 'applied') return true;
    if (status === 'forfeited') this.throwForfeitedDepositAtSettlement(order);
    this.logger.warn(
      `deposit_not_applied_at_settlement order=${order.order_number} deposit_status=${status}`
    );
    return false;
  }

  /**
   * The deposit went to HQ as a no-show / late-cancel penalty: never also count
   * it in a settlement (the full item debit would charge the client for it twice).
   */
  private assertDepositNotForfeitedForSettlement(order: Orders): void {
    const amount = Number((order as any).deposit_amount) || 0;
    if ((order as any).deposit_status === 'forfeited' && amount > 0) {
      this.throwForfeitedDepositAtSettlement(order);
    }
  }

  private throwForfeitedDepositAtSettlement(order: Orders): never {
    throw new Error(
      `Deposit for order ${order.order_number} was forfeited; refusing to settle it as payment`
    );
  }

  private async applyPaidDepositForExternalSettlement(
    order: Orders
  ): Promise<void> {
    this.assertDepositNotForfeitedForSettlement(order);
    const params = this.paidDepositApplyParams(order);
    if (!params) return;
    if (!(await this.claimDepositForSettlement(order))) return;
    const clientAccount = await this.hasuraSystemService.getAccount(
      params.userId,
      order.currency
    );
    if (!clientAccount?.id) {
      throw new Error(
        `Client account not found for deposit apply on ${order.order_number}`
      );
    }
    await this.depositLedgerService.applyHeldDepositAsPayment({
      clientAccountId: clientAccount.id,
      amount: params.amount,
      orderNumber: order.order_number,
      depositTransactionId: params.depositTxnId,
    });
  }

  private async requirePaidDepositAppliedForCashException(
    order: Orders
  ): Promise<void> {
    try {
      await this.applyPaidDepositForExternalSettlement(order);
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        {
          success: false,
          message: error?.message || 'Failed to apply reservation deposit',
          error: 'DEPOSIT_APPLY_FAILED',
        },
        HttpStatus.CONFLICT
      );
    }
  }

  /**
   * Classic PAP/PAD settlement: claim the deposit as applied (paid → applied),
   * then release its hold so the full item debit can include it.
   * Idempotent via the deposit txn release reference + key; a retry after the
   * claim sees 'applied' and only finishes the release.
   */
  private async releasePaidDepositHoldIfNeeded(
    order: Orders,
    clientAccountId: string
  ): Promise<void> {
    const depositAmount = Number((order as any).deposit_amount) || 0;
    const depositStatus = (order as any).deposit_status;
    const depositTxnId = (order as any)
      .deposit_mobile_payment_transaction_id as string | undefined;
    this.assertDepositNotForfeitedForSettlement(order);
    if (
      (depositStatus !== 'paid' && depositStatus !== 'applied') ||
      depositAmount <= 0 ||
      !depositTxnId
    ) {
      return;
    }
    if (!(await this.claimDepositForSettlement(order))) return;
    await this.depositLedgerService.releaseDepositToAvailable({
      clientAccountId,
      amount: depositAmount,
      orderNumber: order.order_number,
      depositTransactionId: depositTxnId,
      memo: `Deposit released for settlement of order ${order.order_number}`,
    });
  }

  private isTerminalOrderForPaymentFinalize(order: {
    current_status?: string;
    payment_status?: string | null;
  }): boolean {
    const paymentStatus = order.payment_status;
    return (
      order.current_status === 'cancelled' ||
      order.current_status === 'failed' ||
      order.current_status === 'refunded' ||
      paymentStatus === 'cancelled' ||
      paymentStatus === 'refunded'
    );
  }

  private async rejectLateStripePaymentForOrder(order: Orders): Promise<void> {
    this.logger.warn(
      `Ignoring late Stripe payment for ${order.current_status} order ${order.order_number}`
    );
    await this.stripeCaptureService.cancelOrderPaymentIntent({
      orderNumber: order.order_number,
      orderId: order.id,
    });
  }

  private async tryAuthorizePendingOrder(params: {
    orderId: string;
    at: string;
    paymentIntentId: string | null;
  }): Promise<boolean> {
    const result = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(
      `
      mutation AuthorizeOrderPayment(
        $orderId: uuid!
        $at: timestamptz!
        $paymentIntentId: String
        $allowedStatuses: [order_status!]!
      ) {
        update_orders(
          where: {
            _and: [
              { id: { _eq: $orderId } }
              { current_status: { _in: $allowedStatuses } }
            ]
          }
          _set: {
            current_status: pending
            payment_status: "authorized"
            payment_authorized_at: $at
            stripe_payment_intent_id: $paymentIntentId
            updated_at: $at
          }
        ) {
          affected_rows
        }
      }
    `,
      {
        orderId: params.orderId,
        at: params.at,
        paymentIntentId: params.paymentIntentId,
        allowedStatuses: ['pending_payment', 'pending'],
      }
    );
    return (result?.update_orders?.affected_rows ?? 0) === 1;
  }

  /**
   * After successful mobile collection for cash-exception reconciliation: settle parties
   * without crediting or debiting the order client's wallet (external payer / off-ledger).
   */
  async finalizeCashExceptionReconciliationAfterMobilePayment(
    transaction: MobilePaymentTransaction
  ): Promise<void> {
    const orderNumber = String(
      transaction.entity_id || transaction.reference || ''
    ).trim();
    if (!orderNumber) {
      this.logger.warn('Cash reconciliation: missing order number on transaction');
      return;
    }
    const snapshot = await this.getOrderDetailsByNumber(orderNumber);
    if (!snapshot) {
      this.logger.error(`Cash reconciliation: order not found ${orderNumber}`);
      return;
    }
    const recStatus = (snapshot as any).reconciliation_status as string | undefined;
    if (recStatus === 'reconciled') {
      return;
    }
    if (recStatus !== 'pending_manual_reconciliation') {
      this.logger.warn(
        `Cash reconciliation: unexpected status ${recStatus} for ${orderNumber}`
      );
      return;
    }
    const paymentTiming = (snapshot as any).payment_timing as string | undefined;
    if (paymentTiming !== 'pay_at_delivery') {
      this.logger.warn(
        `Cash reconciliation: order ${orderNumber} is not pay_at_delivery`
      );
      return;
    }
    const orderId = snapshot.id;
    const subtotal = Number((snapshot as any).subtotal || 0);
    const feesTotal = this.orderDeliveryFeesTotal(snapshot as any);
    const orderHold = await this.getOrCreateOrderHold(orderId);
    await this.updateOrderHold(orderHold.id, {
      client_hold_amount: subtotal,
      delivery_fees: feesTotal,
    });
    await this.updateOrderPaymentStatusOnly(orderId, 'paid');
    const ledgerOpts = { skipClientLedgerMovements: true };
    await this.processOrderPayment(orderId, ledgerOpts);
    await this.processOrderDeliveryPayment(orderId, ledgerOpts);
    const at = new Date().toISOString();
    const businessId = (snapshot as any).business_id as string;
    await this.hasuraSystemService.executeMutation(
      `
      mutation FinalizeCashReconciliation($orderId: uuid!, $businessId: uuid!, $at: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            reconciliation_status: reconciled
            reconciled_by_business_id: $businessId
            reconciled_at: $at
            updated_at: $at
          }
        ) {
          id
        }
      }
    `,
      { orderId, businessId, at }
    );
    this.emitOrderPaid(orderId);
    const actor = (snapshot as any).business_location?.business?.user?.id as
      | string
      | undefined;
    if (actor) {
      try {
        await this.createStatusHistoryEntry(
          orderId,
          'complete',
          'Cash exception reconciled via mobile payment (external payer)',
          'business',
          actor
        );
      } catch (error: any) {
        this.logger.error(
          `Cash reconciliation status history failed: ${error.message}`
        );
      }
    }
  }

  private async cashDeliveryMobileMoneyAvailable(order: any): Promise<boolean> {
    if (!isCashAtDeliveryOrder(order) || !this.paymentRoutingService?.hasActiveMobileMoney) {
      return false;
    }
    const location = order.business_location;
    const country = resolveItemCountry(
      location?.address?.country,
      location?.business?.user?.country || order.fulfillment_country
    );
    return this.paymentRoutingService.hasActiveMobileMoney(country);
  }

  private async cashDeliveryPaymentAvailability(order: any): Promise<{
    cash_delivery_mobile_money_available?: boolean;
  }> {
    if (
      !isCashAtDeliveryOrder(order) ||
      order.current_status !== 'out_for_delivery' ||
      order.payment_status === 'paid' ||
      !order.merchant_cash_paid_at ||
      this.depositCalculationService.isDepositCollected(order)
    ) {
      return {};
    }
    return {
      cash_delivery_mobile_money_available:
        await this.cashDeliveryMobileMoneyAvailable(order),
    };
  }

  /** Pending doorstep Mobile Money request, for the order's client and assigned agent. */
  private async cashDeliveryPendingPayment(order: any): Promise<{
    cash_delivery_pending_mobile_payment?: {
      initiated_by: 'client' | 'agent';
      status: string;
      created_at: string | null;
    } | null;
  }> {
    if (
      !isCashAtDeliveryOrder(order) ||
      order.payment_status === 'paid' ||
      order.cash_collected_at ||
      ![...CASH_DELIVERY_CLIENT_PAYMENT_STATUSES, 'awaiting_client_confirmation'].includes(
        order.current_status
      )
    ) {
      return {};
    }
    try {
      const data: any = await this.hasuraSystemService.executeQuery(
        `query CashDeliveryPendingMobilePayment($orderNumber: String!, $description: String!) {
          mobile_payment_transactions(
            where: {
              payment_entity: { _eq: order }
              entity_id: { _eq: $orderNumber }
              description: { _eq: $description }
              status: { _in: ["pending", "processing"] }
            }
            order_by: { created_at: desc }
            limit: 1
          ) { status created_at idempotency_key }
        }`,
        {
          orderNumber: String(order.order_number),
          description: 'order ' + order.order_number + ' (pay at delivery)',
        }
      );
      if (!Array.isArray(data?.mobile_payment_transactions)) return {};
      const tx = data.mobile_payment_transactions[0];
      return {
        cash_delivery_pending_mobile_payment: tx
          ? {
              initiated_by: String(tx.idempotency_key ?? '').startsWith(DOORSTEP_CLIENT_KEY_PREFIX)
                ? 'client'
                : 'agent',
              status: tx.status,
              created_at: tx.created_at ?? null,
            }
          : null,
      };
    } catch (error: any) {
      this.logger.warn(
        'Could not load pending cash delivery payment for ' + order.id + ': ' + (error?.message ?? error)
      );
      return {};
    }
  }

  /** Buyer-only details for paying a Cash at Delivery order by Mobile Money. */
  private async clientCashDeliveryPaymentDetails(order: Orders): Promise<Record<string, any>> {
    const o = order as any;
    if (
      !isCashAtDeliveryOrder(order) ||
      !CASH_DELIVERY_CLIENT_PAYMENT_STATUSES.includes(order.current_status) ||
      ['paid', 'cancelled', 'refunded'].includes(String(o.payment_status ?? '')) ||
      o.cash_collected_at
    ) {
      return {};
    }
    try {
      let available = false;
      if (
        order.assigned_agent_id &&
        o.merchant_cash_paid_at &&
        o.payment_timing === 'pay_at_delivery' &&
        Number(order.total_amount) > 0 &&
        !this.depositCalculationService.isDepositCollected(o)
      ) {
        available = await this.cashDeliveryMobileMoneyAvailable(order);
        if (available) {
          const data: any = await this.hasuraSystemService.executeQuery(
            `query CashDeliveryClientAgent($agentId: uuid!) {
              agents_by_pk(id: $agentId) { user_id is_internal }
            }`,
            { agentId: order.assigned_agent_id }
          );
          const agent = data?.agents_by_pk;
          available =
            agent?.is_internal === true &&
            (!o.merchant_cash_paid_by_user_id ||
              o.merchant_cash_paid_by_user_id === agent.user_id);
        }
      }
      return {
        client_doorstep_mobile_money_available: available,
        ...(available
          ? {
              client_payment_phone: this.resolveOrderMobileMoneyPhone(o) || null,
              ...(await this.cashDeliveryPendingPayment(order)),
            }
          : {}),
      };
    } catch (error: any) {
      this.logger.warn(
        'Could not load client doorstep payment options for ' + order.id + ': ' + (error?.message ?? error)
      );
      return { client_doorstep_mobile_money_available: false };
    }
  }

  /**
   * Successful Mobile Money callback for a Cash at Delivery order.
   * The database function completes the order and moves all money atomically.
   * The merchant is not paid again: the agent already paid the merchant at pickup.
   */
  private async finalizeCashDeliveryMobilePayment(
    snapshot: Orders,
    transaction: any
  ): Promise<'completed' | 'replay' | 'duplicate'> {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!transaction?.id || !uuid.test(String(transaction.id))) {
      reportMoneyAnomaly(
        this.logger,
        'payment_finalize_failed',
        `cash_delivery_non_momo_payment order=${snapshot.order_number}`,
        { orderId: snapshot.id }
      );
      throw cashAtDeliveryConfirmationRequiredError();
    }
    const order = await this.getOrderDetails(snapshot.id);
    if (!order || !isCashAtDeliveryOrder(order)) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }

    // Replays and late payments still go through the locked database function,
    // which decides whether this transaction already settled the order.
    let breakdown: ReturnType<typeof computeCashAtDeliveryBreakdown> | null = null;
    const closed =
      ['complete', 'cancelled', 'failed', 'refunded'].includes(order.current_status) ||
      (order as any).payment_status === 'paid';
    if (!closed) {
      const commissions = await this.commissionsService.calculateCommissions(order);
      breakdown = computeCashAtDeliveryBreakdown({
        currency: order.currency || 'XAF',
        totalAmount: Number(order.total_amount) || 0,
        businessNetTotal: resolveOrderMerchantCashAmount(order as any),
        commissionAmount: Number((order as any).commission_amount) || 0,
        serviceFee: Number((order as any).service_fee) || 0,
        baseDeliveryFee: Number(order.base_delivery_fee) || 0,
        perKmDeliveryFee: Number(order.per_km_delivery_fee) || 0,
        agentDeliveryPay:
          (Number(commissions.baseDeliveryFee?.agent) || 0) +
          (Number(commissions.perKmDeliveryFee?.agent) || 0),
        taxAmount: Number(order.tax_amount) || 0,
        itemTaxAmount: Number((order as any).item_tax_amount) || 0,
      });
    }

    let hqAccount: any = null;
    if (!closed) {
      const hq = await this.commissionsService.getRendasuaHQUser();
      if (!hq?.id) throw new Error('Rendasua HQ user not found');
      hqAccount = await this.hasuraSystemService.getAccount(hq.id, order.currency);
      if (!hqAccount?.id) throw new Error('Rendasua HQ account not found');
    }

    const result = await this.hasuraSystemService.executeMutation(
      `mutation CompleteCashDeliveryWithMomo($args: jsonb!) {
        complete_cash_delivery_with_momo(args: { p_args: $args }) {
          id
          reference_id
          memo
        }
      }`,
      {
        args: {
          order_id: order.id,
          transaction_id: transaction.id,
          agent_id: order.assigned_agent_id ?? null,
          hq_account_id: hqAccount?.id ?? null,
          merchant_cash_paid: breakdown?.merchantCashPaid ?? null,
          agent_delivery_pay: breakdown?.agentDeliveryPay ?? null,
          rendasua_commission: breakdown?.rendasuaCommission ?? null,
          rendasua_service_fee: breakdown?.rendasuaServiceFee ?? null,
          rendasua_delivery_share: breakdown?.rendasuaDeliveryShare ?? null,
          platform_tax_amount: breakdown?.platformTaxAmount ?? null,
        },
      }
    );
    const outcome = result?.complete_cash_delivery_with_momo?.[0]?.memo;
    if (outcome === 'duplicate') {
      await this.recordDuplicateOrderPayment(
        order,
        transaction,
        (order as any).payment_status === 'paid' ? 'duplicate' : 'order_cancelled',
        true
      );
      return 'duplicate';
    }
    if (outcome === 'replay') return 'replay';
    if (outcome !== 'completed') {
      throw new Error('Mobile Money Cash at Delivery settlement returned no result');
    }

    // The settlement is committed. Side effects must not make the provider retry it.
    await this.runCashDeliverySettlementSideEffects(order);
    try {
      this.emitOrderPaid(order.id);
    } catch (error: any) {
      this.logger.error(`Failed to emit paid event for ${order.order_number}: ${error?.message}`);
    }
    try {
      await this.createStatusHistoryEntry(
        order.id,
        'complete',
        `Order completed — client paid ${breakdown?.clientCashCollected} ${order.currency} by Mobile Money`,
        'system',
        order.assigned_agent?.user_id ?? null
      );
    } catch (error: any) {
      this.logger.error(`Failed to record Mobile Money completion history: ${error?.message}`);
    }
    try {
      await this.updateInventoryOnCompletion(order.order_items || []);
    } catch (error: any) {
      this.logger.error(`Failed to update inventory after Mobile Money completion: ${error?.message}`);
    }
    try {
      if (order.client?.user_id) {
        await this.pdfService.generateReceipt(order.id, order.client.user_id);
      }
    } catch (error: any) {
      this.logger.error(`Failed to generate receipt after Mobile Money completion: ${error?.message}`);
    }
    return 'completed';
  }

  /**
   * Pay-at-delivery: once mobile payment succeeds, mark paid.
   * New-flow delivery then awaits client confirmation (settle on confirm).
   * Mid-flight PIN orders still settle and complete here.
   *
   * Incoming funds are credited to the client wallet in the callback; this path only records
   * settlement amounts on order_holds and runs payment + commission distribution (no client holds).
   *
   * This runs in system context (callback), so it performs direct mutations and status history writes.
   */
  private async finalizePayAtDeliveryPaymentAndComplete(
    order: Orders
  ): Promise<void> {
    const fresh = (await this.getOrderDetails(order.id)) ?? order;
    assertNotCashAtDeliveryCompletion(fresh);
    // Pay-after-confirm stores payment_timing as pay_at_pickup / pay_at_delivery.
    // Those callbacks must hold, not settle — settlement waits for pickup/delivery.
    if ((fresh as any).pay_after_merchant_confirm === true) {
      await this.finalizeCookedFoodPayAfterConfirm(fresh);
      return;
    }
    await this.settleAndCompletePadPayment(fresh);
  }

  private async settleAndCompletePadPayment(order: Orders): Promise<void> {
    assertNotCashAtDeliveryCompletion(order);
    const { itemAmount, deliveryAmount } = this.clientLedgerPortions(order);

    const orderHold = await this.getOrCreateOrderHold(order.id);
    await this.updateOrderHold(orderHold.id, {
      client_hold_amount: itemAmount,
      delivery_fees: deliveryAmount,
    });

    // Mark order as paid and complete it (settlement is idempotent)
    const alreadyPaid = (order as any).payment_status === 'paid';
    await this.updateOrderPaymentStatusOnly(order.id, 'paid');
    if (!alreadyPaid) {
      this.emitOrderPaid(order.id);
    }

    if (isClientConfirmDeliveryOrder(order as { delivery_pin_hash?: string; fulfillment_method?: string })) {
      await this.enterAwaitingAfterPad(order);
      return;
    }

    await this.processOrderPayment(order.id);
    await this.processOrderDeliveryPayment(order.id);

    await this.completeOrderWithSideEffects(
      order,
      `Order completed after ${remainderTimingLabel(order, 'hyphen')} payment confirmation`
    );
  }

  /** Pay-at-delivery success: client confirm next, never direct complete. */
  private async enterAwaitingAfterPad(order: Orders): Promise<void> {
    if (order.current_status === AWAITING_CLIENT_CONFIRMATION) return;
    if (order.current_status === 'complete') return;
    await this.updateOrderStatusWithSingleRetry(
      order.id,
      AWAITING_CLIENT_CONFIRMATION,
      { viaSystem: true }
    );
    await this.hasuraSystemService.executeMutation(
      `mutation StampPadAwaiting($id: uuid!, $at: timestamptz!) {
        update_orders_by_pk(pk_columns: { id: $id }, _set: {
          client_confirmation_requested_at: $at, updated_at: $at
        }) { id }
      }`,
      { id: order.id, at: new Date().toISOString() }
    );
    await this.createStatusHistoryEntry(
      order.id,
      AWAITING_CLIENT_CONFIRMATION,
      `Payment received. ${CLIENT_CONFIRM_COPY.payReceivedNext.en}`,
      'system'
    );
  }

  /**
   * Mark the order complete in system context and run the best-effort
   * completion side effects (inventory, receipt, completion message, rewards).
   */
  private async completeOrderWithSideEffects(
    order: Orders,
    historyMessage: string
  ): Promise<void> {
    // Idempotency guard: repeated payment callbacks must not re-run completion.
    // Re-running would overwrite completed_at (delaying the item-rating unlock)
    // and re-send the rate-agent push to the client.
    const freshOrder = await this.getOrderDetails(order.id);
    if (freshOrder?.current_status === 'complete') {
      this.logger.log(
        `Order ${order.order_number} is already complete; skipping completion side effects`
      );
      await this.creditAgentReferralIfDelivered(freshOrder);
      void this.representativeCompensationService?.evaluateForOrderSafe(
        freshOrder.id,
        freshOrder.business_id
      );
      return;
    }

    await this.setOrderCompleteSystemWithRetry(order.id, historyMessage);
    await this.runCompletionSideEffects(freshOrder ?? order);
  }

  private async runCompletionSideEffects(order: Orders): Promise<void> {
    await this.creditAgentReferralIfDelivered(order);
    void this.representativeCompensationService?.evaluateForOrderSafe(
      order.id,
      order.business_id
    );
    try {
      const orderWithDetails = await this.getOrderDetails(order.id);
      await this.updateInventoryOnCompletion(orderWithDetails?.order_items || []);
    } catch (error: any) {
      this.logger.error(`Failed to update inventory after completion: ${error.message}`);
    }
    try {
      await this.pdfService.generateReceipt(order.id, order.client.user_id);
    } catch (error: any) {
      this.logger.error(`Failed to generate receipt after completion: ${error.message}`);
    }
    try {
      await this.orderQueueService.sendOrderCompletedMessage(order.id);
    } catch (error: any) {
      this.logger.error(`Failed to send order.completed after completion for order ${order.id}: ${error.message}`);
    }
    try {
      await this.handleOrderCompletionRewards(order.id);
    } catch (error: any) {
      this.logger.error(
        `Failed to handle loyalty rewards after completion: ${error.message}`
      );
    }
    await this.sendRateAgentPromptToClient(order.id);
  }

  /**
   * Client-confirm / auto-complete / PAD-after-confirm completion.
   * Win the status CAS first; only the winner settles. Ledger moves stay
   * idempotent (`settle:*` keys + settlement lease) if a retry runs after complete.
   */
  async completeAfterClientConfirmation(
    orderId: string,
    historyMessage: string,
    changedByType = 'system',
    opts: { fromDisputed?: boolean; changedByUserId?: string | null } = {}
  ): Promise<{ alreadyComplete: boolean; order: Orders | null }> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.current_status === 'complete') {
      return { alreadyComplete: true, order };
    }
    assertNotCashAtDeliveryCompletion(order);
    await this.assertCollectedDoorstepPayment(order);
    const updated = await this.winClientConfirmComplete(orderId, !!opts.fromDisputed);
    if (!updated) {
      return { alreadyComplete: true, order: await this.getOrderDetails(orderId) };
    }
    await this.settleAfterClientConfirmWin(order, orderId);
    await this.createStatusHistoryEntry(
      orderId,
      'complete',
      historyMessage,
      changedByType,
      opts.changedByUserId ?? order.client?.user_id
    );
    await this.runCompletionSideEffects(order);
    return { alreadyComplete: false, order: updated };
  }

  private unpaidDoorstepConflict(): never {
    throw new HttpException(
      {
        success: false,
        error: 'PAY_AT_DELIVERY_UNPAID',
        message: 'Collect pay-at-delivery payment before completing this order.',
      },
      HttpStatus.CONFLICT
    );
  }

  private async assertCollectedDoorstepPayment(
    order: DoorstepPaymentOrder & { id: string; order_number?: string | null }
  ): Promise<void> {
    if (isUnpaidPayAtDelivery(order)) this.unpaidDoorstepConflict();
    if (!needsMobilePadCollectionProof(order)) return;
    const collected = await this.hasSuccessfulMobilePadPayment(order);
    if (!collected) this.unpaidDoorstepConflict();
  }

  private async hasSuccessfulMobilePadPayment(order: {
    id: string;
    order_number?: string | null;
  }): Promise<boolean> {
    try {
      return await this.mobilePaymentsDatabaseService.hasSuccessfulOrderPayment(
        order.order_number ?? '',
        order.id
      );
    } catch {
      return false;
    }
  }

  private async winClientConfirmComplete(
    orderId: string,
    fromDisputed = false
  ): Promise<Orders | null> {
    let lostRace = false;
    const updated = await this.updateOrderStatusWithSingleRetry(orderId, 'complete', {
      viaSystem: true,
      ...(fromDisputed ? { viaDisputeResolution: true } : {}),
      onSameStatusReplay: () => {
        lostRace = true;
      },
    });
    return lostRace ? null : updated;
  }

  /** Cash exception stays unpaid until reconcile; other rails settle after CAS. */
  private async settleAfterClientConfirmWin(
    order: Orders,
    orderId: string
  ): Promise<void> {
    const cashPending =
      (order as { reconciliation_status?: string }).reconciliation_status ===
      'pending_manual_reconciliation';
    if (cashPending) return;
    await this.processOrderPayment(orderId);
    await this.processOrderDeliveryPayment(orderId);
  }

  /**
   * Admin dispute resolution "delivery failed": disputed → failed (CAS) and a
   * pending failed_deliveries row so the existing fault resolution moves money.
   * Returns false when another admin already moved the order.
   */
  async failDisputedDelivery(
    orderId: string,
    failureReasonId: string,
    notes: string,
    adminUserId: string
  ): Promise<boolean> {
    let replay = false;
    await this.orderStatusService.updateOrderStatus(orderId, 'failed', {
      viaSystem: true,
      viaDisputeResolution: true,
      onSameStatusReplay: () => {
        replay = true;
      },
    });
    if (replay) return false;
    await this.hasuraSystemService.executeMutation(
      `mutation CreateDisputeFailedDelivery($row: failed_deliveries_insert_input!) {
        insert_failed_deliveries_one(object: $row) { id }
      }`,
      {
        row: {
          order_id: orderId,
          failure_reason_id: failureReasonId,
          notes,
          status: 'pending',
        },
      }
    );
    await this.createStatusHistoryEntry(orderId, 'failed', notes, 'admin', adminUserId);
    return true;
  }

  async recordClientConfirmHistory(
    orderId: string,
    status: string,
    notes: string,
    changedByUserId?: string | null,
    changedByType = 'system'
  ): Promise<void> {
    await this.createStatusHistoryEntry(
      orderId,
      status,
      notes,
      changedByType,
      changedByUserId
    );
  }

  private async creditAgentReferralIfDelivered(order: {
    assigned_agent_id?: string | null;
    assigned_agent?: { user_id?: string | null } | null;
  }): Promise<void> {
    await this.orderStatusService.creditReferralAfterCompletedDelivery(
      order.assigned_agent_id,
      order.assigned_agent?.user_id
    );
  }

  /** Best-effort push prompting the client to rate their delivery agent. */
  private async sendRateAgentPromptToClient(orderId: string): Promise<void> {
    try {
      const query = `
        query OrderForRateAgentPrompt($orderId: uuid!) {
          orders_by_pk(id: $orderId) {
            order_number
            assigned_agent_id
            client {
              user_id
              user { preferred_language }
            }
            ratings(
              where: { rating_type: { _eq: client_to_agent } }
              limit: 1
            ) {
              id
            }
          }
        }
      `;
      const response = await this.hasuraSystemService.executeQuery(query, {
        orderId,
      });
      const order = response.orders_by_pk;
      if (!order?.assigned_agent_id || !order?.client?.user_id) return;
      // Client already rated the agent; no need to prompt again.
      if ((order.ratings?.length ?? 0) > 0) return;

      await this.notificationsService.sendRatePromptPush({
        clientUserId: order.client.user_id,
        orderId,
        orderNumber: order.order_number,
        kind: 'rate_agent',
        preferredLanguage: order.client.user?.preferred_language ?? null,
      });
    } catch (error: any) {
      this.logger.warn(
        `Failed to send rate-agent prompt for order ${orderId}: ${error.message}`
      );
    }
  }

  /**
   * Set payment_status. With `liveOnly`, the update is a CAS that only applies while the
   * order is not cancelled/failed/refunded (a cancel that lands after our pre-read must
   * not be overwritten with `paid`). Returns false when the CAS lost.
   */
  private async updateOrderPaymentStatusOnly(
    orderId: string,
    paymentStatus: string,
    options?: { liveOnly?: boolean }
  ): Promise<boolean> {
    const at = new Date().toISOString();
    if (options?.liveOnly) {
      const res = await this.hasuraSystemService.executeMutation<{
        update_orders: { affected_rows: number } | null;
      }>(
        `
        mutation UpdateOrderPaymentStatusLive($orderId: uuid!, $paymentStatus: String!, $at: timestamptz!) {
          update_orders(
            where: {
              id: { _eq: $orderId }
              current_status: { _nin: [cancelled, failed, refunded] }
            }
            _set: { payment_status: $paymentStatus, updated_at: $at }
          ) { affected_rows }
        }
      `,
        { orderId, paymentStatus, at }
      );
      return (res?.update_orders?.affected_rows ?? 0) > 0;
    }
    const mutation = `
      mutation UpdateOrderPaymentStatus($orderId: uuid!, $paymentStatus: String!, $at: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { payment_status: $paymentStatus, updated_at: $at }
        ) {
          id
        }
      }
    `;
    await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      paymentStatus,
      at,
    });
    return true;
  }

  private async updateOrderStatusWithSingleRetry(
    orderId: string,
    newStatus: string,
    options?: OrderStatusUpdateOptions
  ): Promise<any> {
    try {
      return await this.orderStatusService.updateOrderStatus(
        orderId,
        newStatus,
        options
      );
    } catch (error: any) {
      this.logger.warn(
        `Retrying status update for ${orderId} to ${newStatus}: ${error?.message}`
      );
      return this.orderStatusService.updateOrderStatus(
        orderId,
        newStatus,
        options
      );
    }
  }

  private async setOrderCompleteSystemWithRetry(
    orderId: string,
    historyMessage: string
  ): Promise<void> {
    try {
      await this.setOrderCompleteSystem(orderId, historyMessage);
    } catch (error: any) {
      this.logger.warn(
        `Retrying complete status for ${orderId}: ${error?.message}`
      );
      await this.setOrderCompleteSystem(orderId, historyMessage);
    }
  }

  private async setOrderCompleteSystem(
    orderId: string,
    historyMessage = 'Order completed after pay-at-delivery payment confirmation'
  ): Promise<void> {
    const at = new Date().toISOString();
    const mutation = `
      mutation CompleteOrderSystem($orderId: uuid!, $at: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { current_status: complete, completed_at: $at, updated_at: $at }
        ) {
          id
          order_number
          current_status
        }
      }
    `;
    await this.hasuraSystemService.executeMutation(mutation, { orderId, at });
    // Record status history in system context (use client user as actor for traceability)
    try {
      const order = await this.getOrderDetails(orderId);
      const changedBy = order?.client?.user_id;
      if (order && changedBy) {
        await this.createStatusHistoryEntry(
          orderId,
          'complete',
          historyMessage,
          'system',
          changedBy
        );
      }
    } catch (error: any) {
      this.logger.error(
        `Failed to write PoD completion status history: ${error.message}`
      );
    }
  }

  /**
   * Finalize client order payment using internal account funds.
   */
  private async finalizeClientOrderPayment(
    order: Orders,
    accountId: string,
    options?: { skipOrderPlacedNotifications?: boolean }
  ): Promise<void> {
    const wasAuthorized = (order as any).payment_status === 'authorized';
    const { itemAmount, deliveryAmount } = this.clientLedgerPortions(order);

    await this.placeMissingClientHolds(
      order,
      accountId,
      itemAmount,
      deliveryAmount
    );

    const orderHold = await this.getOrCreateOrderHold(order.id);
    await this.updateOrderHold(orderHold.id, {
      client_hold_amount: itemAmount,
      delivery_fees: deliveryAmount,
    });

    const markedPaid = await this.markOrderPaidAfterPaymentFinalize(
      order.id,
      order.current_status
    );
    if (markedPaid === false) {
      // A cancel/fail/refund won the race after our pre-read: never leave a cancelled
      // order `paid` with an active hold. Give the client's money back (wallet release).
      await this.releaseNetOrderHoldAfterLostPaidCas(order, accountId);
      return;
    }
    this.emitOrderPaid(order.id);

    const capturedAt = new Date().toISOString();
    await this.hasuraSystemService.executeMutation(
      `
      mutation SetPaymentCapturedAt($orderId: uuid!, $at: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { payment_captured_at: $at, updated_at: $at }
        ) { id }
      }
    `,
      { orderId: order.id, at: capturedAt }
    );

    if (wasAuthorized) {
      return;
    }

    // Store pickup completes via client Complete (no PIN).
    // New delivery orders use client confirm — do not mint a doorstep PIN.
    if (shouldMintDeliveryPin(order as { fulfillment_method?: string })) {
      const deliveryPin = this.deliveryPinService.generatePin();
      const deliveryPinHash =
        this.deliveryPinService.hashPin(order.id, deliveryPin);
      await this.setOrderDeliveryPinHash(order.id, deliveryPinHash);
      await this.deliveryPinService.setPinForClient(order.id, deliveryPin);
      await this.shareDeliveryPinWithRecipient(order.id, deliveryPin);
    }

    if (!options?.skipOrderPlacedNotifications) {
      await this.sendOrderPlacedNotifications(order, 'pending');
    }
  }

  private async requireSuccessfulHold(request: {
    accountId: string;
    amount: number;
    memo: string;
    referenceId: string;
    idempotencyKey?: string;
  }): Promise<void> {
    if (request.amount <= 0) return;
    const result = await this.accountsService.registerTransaction({
      ...request,
      transactionType: 'hold',
    });
    if (result.success) return;
    throw new HttpException(
      result.error || 'Failed to hold funds for order payment',
      HttpStatus.PAYMENT_REQUIRED
    );
  }

  private async sendOrderPlacedNotifications(
    order: Orders,
    orderStatus: string
  ): Promise<void> {
    try {
      const notificationsEnabled =
        this.configService.get('notification').orderStatusChangeEnabled;

      if (!notificationsEnabled) {
        return;
      }

      if (!order.business_location?.business?.name) {
        throw new Error('Business name is undefined');
      }
      const notifyAddress = resolveOrderNotificationAddress(order);
      if (!notifyAddress) {
        throw new Error('Notification address is undefined');
      }

      const businessId =
        order.business_id ||
        order.business_location?.business?.id ||
        order.business?.id;
      const freshAcceptance = await this.fetchFreshAcceptanceFields(order.id);
      const acceptanceNotify = await this.resolveAcceptanceNotifyFields(
        businessId,
        freshAcceptance.acceptance_state,
        freshAcceptance.acceptance_activates_at
      );

      const notificationData: NotificationData = {
        orderId: order.id,
        clientId: order.client?.id,
        clientUserId: order.client?.user?.id ?? undefined,
        businessUserId:
          order.business_location?.business?.user?.id ??
          order.business?.user_id ??
          undefined,
        orderNumber: order.order_number,
        clientName: `${order.client?.user?.first_name || ''} ${
          order.client?.user?.last_name || ''
        }`.trim(),
        clientEmail: order.client?.user?.email,
        clientPreferredLanguage: (order.client?.user as { preferred_language?: string })
          ?.preferred_language,
        businessName: order.business_location.business.name,
        businessLocationName: order.business_location?.name || undefined,
        businessLocationId: order.business_location_id || order.business_location?.id,
        businessEmail: order.business_location.business.user.email,
        businessPreferredLanguage: (
          order.business_location.business.user as { preferred_language?: string }
        )?.preferred_language,
        businessVerified:
          order.business_location.business.is_verified || false,
        agentPreferredLanguage: (
          order.assigned_agent?.user as { preferred_language?: string }
        )?.preferred_language,
        orderStatus,
        orderItems:
          order.order_items?.map((item: any) => ({
            name: item.item_name || 'Unknown Item',
            quantity: item.quantity || 0,
            unitPrice: item.unit_price || 0,
            totalPrice: item.total_price || 0,
            merchantUnitPrice: item.merchant_unit_price != null ? Number(item.merchant_unit_price) : null,
          })) || [],
        subtotal: order.subtotal || 0,
        deliveryFee:
          (order.base_delivery_fee || 0) + (order.per_km_delivery_fee || 0),
        fastDeliveryFee: order.per_km_delivery_fee || 0,
        taxAmount: order.tax_amount || 0,
        serviceFee: Number(order.service_fee) || 0,
        pricingVersion: Number((order as any).pricing_version) || 1,
        merchantItemsSubtotal: (order as any).merchant_items_subtotal != null ? Number((order as any).merchant_items_subtotal) : null,
        itemTaxAmount: (order as any).item_tax_amount != null ? Number((order as any).item_tax_amount) : null,
        totalAmount: order.total_amount || 0,
        currency: order.currency || 'USD',
        clientTotals: clientOrderTotals(order as any),
        deliveryAddress: this.formatAddress(notifyAddress),
        estimatedDeliveryTime: order.estimated_delivery_time || undefined,
        specialInstructions: order.special_instructions || undefined,
        fulfillmentMethod: (order as any).fulfillment_method || undefined,
        fulfillmentTiming: (order as any).fulfillment_timing || undefined,
        ...acceptanceNotify,
      };

      await this.notificationsService.sendOrderCreatedNotifications(
        notificationData
      );
      await this.orderRecipientNotifications.notifyStatusChange(
        order.id,
        orderStatus
      );
    } catch (error) {
      this.logger.error(
        `Failed to send order creation notifications: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /**
   * Capture an authorized Stripe manual-capture order (delivery: on agent pickup;
   * store pickup: when business confirms client pickup with PIN).
   * No-op when already paid (wallet / prior capture) or not a card authorization.
   */
  private async captureStripeAuthorizedOrderIfNeeded(
    order: Orders
  ): Promise<void> {
    if (!this.shouldCaptureAuthorizedStripeOrder(order)) return;

    const result = await this.stripeCaptureService.captureOrderPaymentIntent({
      orderId: order.id,
      orderNumber: order.order_number,
      ...this.pickupStripeCaptureAmountFields(order),
    });
    if (!result.success) {
      throw new HttpException(
        result.message || 'Failed to capture payment for this order',
        HttpStatus.PAYMENT_REQUIRED
      );
    }
    if (result.captured) {
      await this.finalizeStripeCapturedOrderPayment(order.order_number);
    }
  }

  private shouldCaptureAuthorizedStripeOrder(order: Orders): boolean {
    const paymentSource = (order as any).payment_source as string | undefined;
    const paymentTiming = (order as any).payment_timing as string | undefined;
    const paymentStatus = (order as any).payment_status as string | undefined;
    if (paymentStatus === 'paid') return false;
    if (paymentSource === 'wallet' || paymentSource === 'mobile_payment') {
      return false;
    }
    return (
      paymentSource === 'credit_card' &&
      paymentTiming === 'pay_now' &&
      paymentStatus === 'authorized'
    );
  }

  /**
   * Partial capture only after switch-to-pickup waived the delivery fee.
   * Native pickup must omit captureAmount so Stripe collects authorized tax.
   */
  private pickupStripeCaptureAmountFields(
    order: Orders
  ): { captureAmount?: number } {
    const captureAmount = this.resolvePickupStripeCaptureAmount(order);
    return captureAmount == null ? {} : { captureAmount };
  }

  private resolvePickupStripeCaptureAmount(order: Orders): number | undefined {
    if ((order as any).fulfillment_method !== 'pickup') return undefined;
    const currentTotal = Number(order.total_amount);
    const originalPreTax = Number((order as any).pre_tax_total ?? currentTotal);
    if (!(currentTotal + 0.0001 < originalPreTax)) return undefined;
    return currentTotal;
  }

  private async finalizeStripeCapturedOrderPayment(
    orderNumber: string
  ): Promise<void> {
    const accountId =
      await this.stripeCaptureService.creditWalletForCapturedOrder(orderNumber);
    if (!accountId) {
      this.logger.error(
        `Stripe capture succeeded but no wallet account for order ${orderNumber}`
      );
      return;
    }
    await this.finalizeOrderAfterIncomingPayment({
      entity_id: orderNumber,
      account_id: accountId,
    });
  }

  /** System-initiated cancel for stale authorized orders (reconciler). */
  async cancelStaleAuthorizedOrderAsSystem(orderId: string): Promise<void> {
    return this.orderSystemJobsService.cancelStaleAuthorizedOrderAsSystem(
      orderId
    );
  }

  private async runOrderCancellationSideEffects(
    order: Orders,
    orderId: string,
    previousStatus: string,
    cancelledBy: 'client' | 'business' | 'system',
    notes?: string,
    sqsReason?: string,
    actorUserId?: string
  ): Promise<DepositCancelOutcome> {
    try {
      await this.purchaseCreditsService?.restore(orderId);
    } catch (error: any) {
      this.logger.warn(`Purchase credit restore failed for ${orderId}: ${error?.message}`);
    }
    try {
      const orderItems = order.order_items || [];
      await this.updateReservedQuantities(orderItems, 'decrement');
    } catch (error: any) {
      this.logger.error(
        `Failed to update reserved quantities after cancellation: ${error?.message}`
      );
    }

    const committedStatuses = new Set([
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'assigned_to_agent',
      'picked_up',
      'in_transit',
      'out_for_delivery',
      'delivered',
    ]);
    if (
      this.commerceOrderInventoryHook &&
      committedStatuses.has(previousStatus)
    ) {
      try {
        const items = (order.order_items || []).map((oi: any) => ({
          id: oi.id,
          business_inventory_id: oi.business_inventory_id,
          quantity: oi.quantity,
        }));
        await this.commerceOrderInventoryHook.onOrderCancelledAfterCommit({
          orderId,
          items,
        });
      } catch (error: any) {
        this.logger.warn(
          `Commerce inventory release hook failed for ${orderId}: ${error?.message}`
        );
      }
    }

    // MUST-FIX 3: Handle deposit refund/forfeit on cancellation
    const deposit = await this.handleDepositOnCancellation(
      order,
      orderId,
      previousStatus,
      cancelledBy,
      notes,
      sqsReason,
      actorUserId
    );

    await this.enqueueOrderCancelled(
      orderId,
      cancelledBy,
      previousStatus,
      sqsReason ?? notes
    );
    return deposit;
  }

  /**
   * Claimed forfeit whose ledger did not finish. The order is already
   * cancelled, so the normal transition cannot run again. Finish the keyed
   * moves and enqueue order.cancelled (also keyed). Do not touch inventory.
   */
  private async resumeNoshowDepositForfeit(order: Orders) {
    if (this.forfeitResumeReason(order) !== 'customer_no_show_pickup') {
      return null;
    }
    await this.finishForfeitResume(
      order.id,
      'customer_no_show_pickup',
      'business',
      CLIENT_NO_SHOW_REASON
    );
    return this.noshowForfeitResumeResponse(order);
  }

  private async resumeClientDepositForfeit(order: Orders) {
    if (this.forfeitResumeReason(order) !== 'customer_cancel_after_lock') {
      return null;
    }
    await this.finishForfeitResume(
      order.id,
      'customer_cancel_after_lock',
      'client'
    );
    return {
      success: true as const,
      order,
      message: 'Order cancelled successfully',
    };
  }

  private forfeitResumeReason(order: Orders): string | null {
    if (order.current_status !== 'cancelled') return null;
    if ((order as any).deposit_status !== 'forfeited') return null;
    const reason = (order as any).deposit_forfeit_reason;
    return typeof reason === 'string' && reason.length > 0 ? reason : null;
  }

  private async finishForfeitResume(
    orderId: string,
    reason: DepositForfeitReason,
    cancelledBy: 'client' | 'business',
    sqsReason?: string
  ): Promise<void> {
    await this.applyDepositForfeit(orderId, reason);
    // Fetch the actual previous status from status history instead of hardcoding
    const previousStatus = await this.getPreviousStatusBeforeCancelled(orderId);
    await this.enqueueOrderCancelled(
      orderId,
      cancelledBy,
      previousStatus ?? 'ready_for_pickup',
      sqsReason
    );
  }

  /**
   * Query the status immediately before 'cancelled' from order_status_history.
   * Returns null if not found (fallback to a reasonable default in the caller).
   */
  private async getPreviousStatusBeforeCancelled(
    orderId: string
  ): Promise<string | null> {
    try {
      const result = await this.hasuraSystemService.executeQuery<{
        order_status_history: Array<{ status: string }>;
      }>(
        `
        query GetPreviousStatus($orderId: uuid!) {
          order_status_history(
            where: {
              order_id: { _eq: $orderId }
              status: { _neq: cancelled }
            }
            order_by: { created_at: desc }
            limit: 1
          ) {
            status
          }
        }
        `,
        { orderId }
      );
      return result.order_status_history?.[0]?.status ?? null;
    } catch (error: any) {
      this.logger.warn(
        `Failed to get previous status for order ${orderId}: ${error?.message}`
      );
      return null;
    }
  }

  private noshowForfeitResumeResponse(order: Orders) {
    return {
      success: true as const,
      order,
      refund_amount: 0,
      fee_retained: 0,
      merchant_share: 0,
      deposit_forfeit_amount: Number((order as any).deposit_amount) || 0,
      message: 'Pickup cancelled because the client did not collect it',
    };
  }

  private async enqueueOrderCancelled(
    orderId: string,
    cancelledBy: 'client' | 'business' | 'system',
    previousStatus: string,
    sqsReason?: string
  ): Promise<void> {
    try {
      // Use dedup ID to prevent duplicate event emissions on retries
      const dedupId = `order.cancelled:${orderId}`;
      await this.orderQueueService.sendOrderCancelledMessage(
        orderId,
        cancelledBy,
        sqsReason,
        previousStatus,
        dedupId
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to send order.cancelled message to SQS: ${error?.message}`
      );
    }
  }

  /**
   * Handle deposit refund/forfeit when order is cancelled.
   * 
   * Product rules:
   * - Business cancel / platform / delivery failure → refund (even after lock)
   * - Customer cancel / refuse / no-show:
   *   - Before lock point → refund
   *   - After lock point → forfeit with reason code
   * - Merchant pickup no-show (`client_no_show`) on an UNPAID pay-at-pickup
   *   order that was ready: forfeit the held deposit (customer_no_show_pickup).
   *   Any other no-show (paid order, cooked fail-pickup, delivery) never
   *   forfeits and uses the business-cancel rule. Cooked orders carry no
   *   deposit, and a paid classic order's deposit was applied by settlement
   *   (deposit_status 'applied', so the refund below is refused as well).
   * - Lock point: delivery = out_for_delivery, pickup = ready_for_pickup
   */
  private async handleDepositOnCancellation(
    order: Orders,
    orderId: string,
    previousStatus: string,
    cancelledBy: 'client' | 'business' | 'system',
    notes?: string,
    reason?: string,
    actorUserId?: string
  ): Promise<DepositCancelOutcome> {
    const depositStatus = (order as any).deposit_status;
    const depositAmount = (order as any).deposit_amount;
    
    // Only process if deposit was captured
    if (depositStatus !== 'paid' || !depositAmount || depositAmount <= 0) {
      return { status: 'none' };
    }

    const fulfillmentMethod = (order as any).fulfillment_method as
      | 'delivery'
      | 'pickup'
      | 'shipping';

    // Determine if after lock point
    const afterLock = this.depositCalculationService.isAfterRefundLockPoint(
      fulfillmentMethod,
      previousStatus
    );

    if (
      reason === CLIENT_NO_SHOW_REASON &&
      this.isUnpaidPickupNoshow(order, previousStatus)
    ) {
      await this.applyDepositForfeit(
        orderId,
        'customer_no_show_pickup',
        actorUserId
      );
      return { status: 'forfeited' };
    }

    // Business/system cancel → always refund (even after lock)
    if (cancelledBy === 'business' || cancelledBy === 'system') {
      try {
        const refundResult = await this.depositRefundService.refundDeposit(
          orderId,
          { allowAfterLock: true }
        );
        if (!refundResult.success) {
          this.logger.error(
            `Deposit refund failed for ${cancelledBy} cancel of order ${orderId}: ${refundResult.message}`
          );
          return {
            status: 'failed',
            message: refundResult.message || 'Deposit refund refused',
            errorCode: refundResult.errorCode,
          };
        }
        this.logger.log(
          `Deposit refund initiated for ${cancelledBy} cancel of order ${orderId}`
        );
        return { status: 'refunded' };
      } catch (error: any) {
        this.logger.error(
          `Failed to process deposit refund for ${cancelledBy} cancel: ${error.message}`
        );
        return { status: 'failed', message: error?.message || 'Deposit refund threw' };
      }
    }

    // Customer cancel
    if (cancelledBy === 'client') {
      if (!afterLock) {
        // Before lock → refund (release hold to available)
        try {
          const refundResult = await this.depositRefundService.refundDeposit(
            orderId
          );
          if (!refundResult.success) {
            this.logger.error(
              `Deposit refund failed for client cancel (before lock) of order ${orderId}: ${refundResult.message}`
            );
            return {
              status: 'failed',
              message: refundResult.message || 'Deposit refund refused',
              errorCode: refundResult.errorCode,
            };
          }
          this.logger.log(
            `Deposit refunded for client cancel (before lock) of order ${orderId}`
          );
          return { status: 'refunded' };
        } catch (error: any) {
          this.logger.error(
            `Failed to process deposit refund for client cancel (before lock): ${error.message}`
          );
          return { status: 'failed', message: error?.message || 'Deposit refund threw' };
        }
      } else {
        await this.applyDepositForfeit(orderId, 'customer_cancel_after_lock');
        return { status: 'forfeited' };
      }
    }
    return { status: 'none' };
  }

  private async handleNoshowDeposit(
    order: Orders,
    orderId: string,
    previousStatus: string,
    notes?: string
  ): Promise<void> {
    try {
      await this.handleDepositOnCancellation(
        order,
        orderId,
        previousStatus,
        'business',
        notes,
        CLIENT_NO_SHOW_REASON
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to handle deposit on pickup no-show for ${orderId}: ${error?.message}`
      );
    }
  }

  /** Snapshot taken before the cancel: unpaid pay-at-pickup that was ready. */
  private isUnpaidPickupNoshow(order: Orders, previousStatus: string): boolean {
    if ((order as any).fulfillment_method !== 'pickup') return false;
    if (previousStatus !== 'ready_for_pickup') return false;
    if ((order as any).payment_timing !== 'pay_at_pickup') return false;
    if ((order as any).pay_after_merchant_confirm === true) return false;
    const payment = ((order as any).payment_status || '').toLowerCase();
    return payment === 'pending' || payment === 'pending_payment';
  }

  private async applyDepositForfeit(
    orderId: string,
    forfeitReason: DepositForfeitReason,
    actorUserId?: string
  ): Promise<void> {
    const forfeitResult = await this.depositRefundService.forfeitDeposit(
      orderId,
      forfeitReason,
      { forfeitedByUserId: actorUserId ?? null }
    );
    if (!forfeitResult.success) {
      const errorCode = forfeitResult.errorCode || 'FORFEIT_ERROR';
      const message = forfeitResult.message || 'Deposit forfeit failed';
      
      if (errorCode === 'FORFEIT_LEDGER_INCOMPLETE') {
        this.logger.error(
          `deposit_forfeit_ledger_incomplete orderId=${orderId} reason=${forfeitReason}: ${message}`,
          { orderId, forfeitReason, errorCode, message }
        );
        throw new HttpException(
          {
            message: 'Deposit forfeit incomplete. The deposit claim succeeded but ledger entries are incomplete. Contact support to resume.',
            errorCode: 'FORFEIT_LEDGER_INCOMPLETE',
            orderId,
            forfeitReason,
            details: message,
          },
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
      
      this.logger.error(
        `Deposit forfeit failed for ${forfeitReason} on order ${orderId}: ${message}`,
        { orderId, forfeitReason, errorCode, message }
      );
      throw new HttpException(
        {
          message,
          errorCode,
          orderId,
          forfeitReason,
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    this.logger.log(
      `Deposit forfeited (${forfeitReason}) for order ${orderId}`
    );
  }

  private async releaseStripeAuthorizationIfNeeded(
    order: Orders
  ): Promise<{ ok: boolean; message?: string } | void> {
    if ((order as any).payment_source !== 'credit_card') return;
    const ps = (order as any).payment_status;
    if (ps !== 'authorized' && ps !== 'pending') return;

    const cancelResult = await this.stripeCaptureService.cancelOrderPaymentIntent(
      {
        orderNumber: order.order_number,
        orderId: order.id,
      }
    );
    if (!cancelResult.success && !cancelResult.skipped) {
      this.logger.warn(
        `Stripe authorization cancel failed for order ${order.order_number}: ${cancelResult.message}`
      );
      return { ok: false, message: cancelResult.message };
    }
    return { ok: true };
  }

  private isTerminalOrderStatus(status: string): boolean {
    return (TERMINAL_ORDER_STATUSES as readonly string[]).includes(status);
  }

  /**
   * Late payment callback on a terminal order: do not place holds or mark paid.
   * MoMo wallet credit already happened in the callback processor — skipping finalize is the refund.
   */
  private isPayAfterMomoTx(order: Orders, transaction: any): boolean {
    return (
      ((order as any).pay_after_merchant_confirm === true ||
        isPayAfterAgentAssignedOrder(order as any)) &&
      transaction?.payment_method === 'mobile_money' &&
      !!transaction?.id
    );
  }

  private async abortFinalizeOnTerminalOrder(
    order: Orders,
    context: 'payment' | 'authorization'
  ): Promise<boolean> {
    const status = order.current_status;
    if (!this.isTerminalOrderStatus(status)) {
      return false;
    }
    this.logger.warn(
      `Skipping order ${context} finalize for ${order.order_number}: terminal status ${status}`
    );
    await this.reverseStripePaymentOnTerminalOrder(order);
    return true;
  }

  private async reverseStripePaymentOnTerminalOrder(
    order: Orders
  ): Promise<void> {
    if ((order as any).payment_source !== 'credit_card') {
      return;
    }
    const ps = (order as any).payment_status as string | undefined;
    if (ps === 'authorized' || ps === 'pending') {
      await this.releaseStripeAuthorizationIfNeeded(order);
      return;
    }
    if (ps === 'paid') {
      const refund = await this.stripeRefundService.initiateOrderRefund({
        orderId: order.id,
        orderNumber: order.order_number,
        cancellationFee: 0,
        cancelledBy: 'system',
      });
      if (!refund.success) {
        this.logger.warn(
          `Stripe refund on terminal order ${order.order_number} failed: ${refund.message}`
        );
      }
    }
  }

  /**
   * Wallet credit already happened. Assign first, then hold once.
   * A lost race must not withhold the payer's top-up.
   */
  async processClaimOrderPayment(transaction: any): Promise<void> {
    try {
      await this.finishClaimOrderPayment(transaction);
    } catch (error) {
      this.logger.error(this.claimPaymentError(error));
      throw error;
    }
  }

  private claimPaymentError(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return `Failed to process claim order payment: ${message}`;
  }

  private async finishClaimOrderPayment(transaction: any): Promise<void> {
    const ctx = await this.loadClaimPaymentContext(transaction);
    const slot = await this.assignClaimIfOpen(ctx.order, ctx.agentId);
    if (slot === 'at_capacity') {
      // QA #607 R1: the capped dedicated claim refused (active-order cap). Same as a
      // lost race: no assignment, no hold, the top-up stays in the wallet; never retry
      // as an uncapped plain claim.
      await this.markClaimAtCapacity(transaction.id);
      this.logger.warn(
        `Claim top-up for ${ctx.order.order_number} stayed in the wallet; agent ${ctx.agentId} is at the dedicated active-order cap`
      );
      emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_failed', {
        orderId: ctx.order.id,
        orderNumber: ctx.order.order_number,
        agentId: ctx.agentId,
        holdAmount: transaction.amount,
        transactionId: transaction.transaction_id,
        provider: transaction.provider,
        currency: transaction.currency,
        reason: 'dedicated_at_capacity',
      });
      await this.notifyClaimAtCapacity(ctx);
      return;
    }
    if (slot === 'lost') {
      await this.markClaimOrderTaken(transaction.id);
      this.logger.warn(
        `Claim top-up for ${ctx.order.order_number} stayed in the wallet; order was not assigned`
      );
      // Emit order_taken outcome when lost (Phase 0 #453)
      emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_failed', {
        orderId: ctx.order.id,
        orderNumber: ctx.order.order_number,
        agentId: ctx.agentId,
        holdAmount: transaction.amount,
        transactionId: transaction.transaction_id,
        provider: transaction.provider,
        currency: transaction.currency,
        reason: 'order_taken',
      });
      return;
    }
    await this.placeClaimHoldOrRevert({
      accountId: ctx.accountId,
      amount: transaction.amount,
      order: ctx.order,
      agentId: ctx.agentId,
      transactionId: String(transaction.id ?? ''),
      freshAssignment: slot === 'assigned',
    });
    if (slot === 'assigned') {
      await this.recordNewClaimAssignment(ctx);
      // Emit topup succeeded only when slot assigned (Phase 0 #453)
      const durationMs = Date.now() - new Date(transaction.created_at).getTime();
      emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_succeeded', {
        orderId: ctx.order.id,
        orderNumber: ctx.order.order_number,
        agentId: ctx.agentId,
        holdAmount: transaction.amount,
        transactionId: transaction.transaction_id,
        provider: transaction.provider,
        currency: transaction.currency,
        durationMs,
      });
    }

    this.logger.log(this.claimPaymentDoneMessage(ctx.order.order_number, transaction));
  }

  private claimPaymentDoneMessage(orderNumber: string, transaction: any): string {
    return (
      `Successfully processed claim order payment for order ${orderNumber}, ` +
      `amount: ${transaction.amount} ${transaction.currency}`
    );
  }

  private async loadClaimPaymentContext(transaction: any): Promise<{
    order: Orders;
    accountId: string;
    agentId: string;
    userId: string;
    firstName: string;
    lastName: string;
  }> {
    const order = await this.requireOrderDetailsByNumber(transaction.entity_id);
    const account = await this.hasuraSystemService.getAccountById(transaction.account_id);
    if (!account) throw new HttpException('Account not found', HttpStatus.NOT_FOUND);
    const user = await this.hasuraSystemService.getUserById(account.user_id);
    if (!user || !userHasPersona(user, 'agent') || !user.agent) {
      throw new HttpException('User or agent not found', HttpStatus.NOT_FOUND);
    }
    return {
      order,
      accountId: account.id,
      agentId: user.agent.id,
      userId: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
    };
  }

  private async markClaimAtCapacity(transactionId?: string): Promise<void> {
    if (!transactionId) return;
    try {
      await this.mobilePaymentsDatabaseService.updateTransaction(transactionId, {
        error_code: 'DEDICATED_AT_CAPACITY',
        error_message: 'You already have the maximum number of active deliveries; the top-up stays in your wallet',
      });
    } catch (error: any) {
      this.logger.warn(`Could not mark claim ${transactionId} as at capacity: ${error?.message}`);
    }
  }

  private async notifyClaimAtCapacity(ctx: { order: Orders; userId: string }): Promise<void> {
    try {
      const user = await this.hasuraSystemService.getUserById(ctx.userId);
      const msg = buildDedicatedClaimAtCapacityMessage({
        orderNumber: ctx.order.order_number,
        preferredLanguage: (user as { preferred_language?: string | null } | null)?.preferred_language,
      });
      await this.notificationsService.sendDedicatedOrderNotice({
        userId: ctx.userId,
        title: msg.title,
        body: msg.body,
        messageType: DEDICATED_ORDER_MESSAGE_TYPES.claimAtCapacity,
        orderId: ctx.order.id,
        event: 'dedicated.claim_at_capacity',
        persona: 'agent',
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Claim at-capacity notice failed for ${ctx.order.id}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private async assignClaimIfOpen(
    order: Orders,
    agentId: string
  ): Promise<'assigned' | 'already-mine' | 'lost' | 'at_capacity'> {
    if (order.assigned_agent_id && order.assigned_agent_id !== agentId) return 'lost';
    if (order.assigned_agent_id === agentId) return 'already-mine';
    // QA #607 N2: a top-up claim on a dedicated offer is stamped (and re-checked)
    // when the payment completes. A refusal now (offer gone, no longer eligible)
    // assigns as a plain claim: the agent has paid, and the offer is then not
    // marked accepted (handleOrderAssigned only accepts stamped dedicated claims).
    // QA #607 R1: a refusal at the cap is final (like a lost race): the agent must not
    // get the order through an uncapped plain claim.
    // QA #607 R4: the cap is only enforced when the refusal IS a cap refusal. Any other
    // refusal (off today, assignment not active, slot unavailable, flag off, offer no
    // longer live) falls through to the plain claim below, which has no cap check, even
    // if the agent is also at the cap (dedicatedProfileIneligibleReason checks capacity
    // last). This is deliberate: plain claims were never capped (R2) and the agent has
    // already paid. To cap every claim that started as dedicated, check capacity first
    // or carry maxActiveOrders into the plain path.
    let atCapacity = false;
    const assignment = await this.dedicatedClaimAssignment(order.id, agentId).catch((error) => {
      atCapacity = this.isClaimAtCapacity(error);
      this.logger.warn(
        `dedicated re-check at top-up completion refused for order ${order.id} agent ${agentId}: ${error?.message ?? error}`
      );
      return undefined;
    });
    if (atCapacity) return 'at_capacity';
    try {
      await this.assignOrderToAgent(order.id, agentId, 'assigned_to_agent', assignment);
      return 'assigned';
    } catch (error) {
      if (this.isClaimAtCapacity(error)) return 'at_capacity';
      if (!this.isClaimAssignConflict(error)) throw error;
      return (await this.claimStillMine(order.order_number, agentId))
        ? 'already-mine'
        : 'lost';
    }
  }

  /** QA #607 R1: dedicated_claim_order refused at the cap (409 DEDICATED_AT_CAPACITY). */
  private isClaimAtCapacity(error: unknown): boolean {
    if (!(error instanceof HttpException)) return false;
    const body = error.getResponse();
    if (typeof body !== 'object' || body === null) return false;
    const b = body as { error?: string; reason?: string };
    // dedicated_claim_order over the cap, or the accept re-check refusing at the cap.
    return b.error === 'DEDICATED_AT_CAPACITY' || (b.error === 'DEDICATED_OFFER_INELIGIBLE' && b.reason === 'at_capacity');
  }

  private isClaimAssignConflict(error: unknown): boolean {
    if (!(error instanceof HttpException)) return false;
    const body = error.getResponse();
    if (typeof body !== 'object' || body === null) return false;
    return (body as { error?: string }).error === 'ALREADY_ASSIGNED';
  }

  private async claimStillMine(orderNumber: string, agentId: string): Promise<boolean> {
    const fresh = await this.requireOrderDetailsByNumber(orderNumber);
    return fresh.assigned_agent_id === agentId;
  }

  private async markClaimOrderTaken(transactionId?: string): Promise<void> {
    if (!transactionId) return;
    try {
      await this.mobilePaymentsDatabaseService.updateTransaction(transactionId, {
        error_code: 'CLAIM_ORDER_TAKEN',
        error_message: 'This order was assigned to another agent',
      });
    } catch (error: any) {
      this.logger.warn(
        `Could not mark claim ${transactionId} as taken: ${error?.message}`
      );
    }
  }

  private async placeClaimHoldOrRevert(params: {
    accountId: string;
    amount: number;
    order: Orders;
    agentId: string;
    transactionId: string;
    freshAssignment: boolean;
  }): Promise<void> {
    const orderHold = await this.getOrCreateOrderHold(params.order.id);
    let held = false;
    try {
      await this.holdClaimFunds(params);
      held = true;
      await this.updateOrderHold(orderHold.id, {
        agent_hold_amount: params.amount,
        agent_id: params.agentId,
      });
    } catch (error) {
      if (params.freshAssignment && !held) {
        await this.revertOrderAssignment(params.order.id);
      }
      throw error;
    }
  }

  /**
   * A fresh assignment always holds: an earlier hold row for this order (claim,
   * drop, re-claim) was already released. Only a callback retry for an order
   * this agent already owns is deduplicated against the existing hold.
   */
  private async holdClaimFunds(params: {
    accountId: string;
    amount: number;
    order: Orders;
    agentId: string;
    transactionId: string;
    freshAssignment: boolean;
  }): Promise<void> {
    if (!params.freshAssignment) {
      const alreadyHeld = await this.accountsService.hasTransactionForReference({
        accountId: params.accountId,
        transactionType: 'hold',
        referenceId: params.order.id,
      });
      if (alreadyHeld) return;
    }
    await this.requireSuccessfulHold({
      accountId: params.accountId,
      amount: params.amount,
      memo: `Hold for order ${params.order.order_number}`,
      referenceId: params.order.id,
      idempotencyKey: this.claimHoldKey(
        params.order.id,
        params.agentId,
        params.transactionId
      ),
    });
  }

  /** Releases already posted for this account and order. A re-claim after a drop uses the next cycle. */
  private async claimHoldCycle(accountId: string, orderId: string): Promise<number> {
    const result = await this.hasuraSystemService.executeQuery(
      `query ClaimHoldReleases($accountId: uuid!, $orderId: uuid!) {
        account_transactions_aggregate(
          where: {
            account_id: { _eq: $accountId }
            reference_id: { _eq: $orderId }
            transaction_type: { _eq: release }
          }
        ) { aggregate { count } }
      }`,
      { accountId, orderId }
    );
    const count = result?.account_transactions_aggregate?.aggregate?.count;
    return Number(count) || 0;
  }

  private claimHoldKey(orderId: string, agentId: string, cycle: string): string {
    return `claim:hold:${orderId}:${agentId}:${cycle}`;
  }

  private async recordNewClaimAssignment(ctx: {
    order: Orders;
    agentId: string;
    userId: string;
    firstName: string;
    lastName: string;
  }): Promise<void> {
    await this.createStatusHistoryEntry(
      ctx.order.id,
      'assigned_to_agent',
      `Order assigned to agent ${ctx.firstName} ${ctx.lastName} with topup payment`,
      'agent',
      ctx.userId
    );
    await this.onOrderAssignedToAgent(ctx.order.id, ctx.agentId);
  }

  /**
   * Handle order payment failure.
   *
   * New behavior:
   * - Do NOT cancel the order immediately.
   * - Keep current fulfillment status as-is.
   * - Mark payment_status as failed and persist payment_failed_at + failure message.
   */
  async onOrderPaymentFailed(
    orderId: string,
    failureMessage?: string | null
  ): Promise<void> {
    return this.orderSystemJobsService.onOrderPaymentFailed(
      orderId,
      failureMessage
    );
  }

  /**
   * Handle deposit payment failure — mark deposit_status = failed and schedule
   * payment-timeout cleanup. Order stays pending_payment so the client can retry.
   */
  async onDepositPaymentFailed(
    orderId: string,
    failureMessage?: string | null
  ): Promise<void> {
    try {
      const mutation = `
        mutation MarkDepositFailed($orderId: uuid!, $now: timestamptz!) {
          update_orders_by_pk(
            pk_columns: { id: $orderId }
            _set: {
              deposit_status: "failed"
              updated_at: $now
            }
          ) {
            id
          }
        }
      `;
      await this.hasuraSystemService.executeMutation(mutation, {
        orderId,
        now: new Date().toISOString(),
      });
      this.logger.log(`Marked deposit_status=failed for order ${orderId}`);
    } catch (error: any) {
      this.logger.error(
        `Failed to mark deposit_status=failed for order ${orderId}:`,
        safeErrorMessage(error)
      );
    }
    await this.orderSystemJobsService.onOrderPaymentFailed(
      orderId,
      failureMessage
    );
  }

  private async getAgentStatus(agentId: string): Promise<string> {
    const query = `
      query GetAgentStatus($agentId: uuid!) {
        agents_by_pk(id: $agentId) {
          status
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      agentId,
    });
    return (result as any).agents_by_pk?.status ?? 'active';
  }

  /**
   * Check if a market-level application_configurations flag is enabled
   * @param configKey - The config key to check
   * @param countryCode - Optional country code for country-specific config
   * @returns true if enabled, false otherwise (default false)
   */
  /**
   * Kill switch for business_locations.pay_at_confirm (global row, default false).
   * Fail closed: any read error means the location flag is ignored for new orders.
   */
  private async isPayAfterLocationFlagEnabled(): Promise<boolean> {
    return this.isMarketFlagEnabled(PAY_AFTER_CONFIRM_LOCATION_FLAG_KEY, null);
  }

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
        return false; // Default to false if config not found
      }
      return configs[0].boolean_value === true;
    } catch (error: any) {
      this.logger.error(
        `Failed to read market flag ${configKey} for ${countryCode}:`,
        safeErrorMessage(error)
      );
      return false; // Default to false on error
    }
  }

  private async upgradeLegacyDeliveryPinHash(
    orderId: string,
    pin: string,
    hash?: string | null
  ): Promise<void> {
    if (!hash || !this.deliveryPinService.isLegacyHash(hash)) return;
    try {
      await this.setOrderDeliveryPinHash(
        orderId,
        this.deliveryPinService.hashPin(orderId, pin)
      );
    } catch (error: any) {
      this.logger.warn(
        `Could not upgrade delivery PIN hash for ${orderId}: ${error?.message}`
      );
    }
  }

  private async upgradeLegacyOverwriteHash(
    orderId: string,
    code: string,
    hash?: string | null
  ): Promise<void> {
    if (!hash || !this.deliveryPinService.isLegacyHash(hash)) return;
    try {
      await this.persistOverwriteHash(
        orderId,
        this.deliveryPinService.hashOverwriteCode(orderId, code)
      );
    } catch (error: any) {
      this.logger.warn(
        `Could not upgrade overwrite hash for ${orderId}: ${error?.message}`
      );
    }
  }

  /**
   * Set delivery PIN hash on order (after payment). Used by PIN-based completion flow.
   */
  private async setOrderDeliveryPinHash(
    orderId: string,
    deliveryPinHash: string
  ): Promise<void> {
    const mutation = `
      mutation SetOrderDeliveryPinHash($orderId: uuid!, $deliveryPinHash: String!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { delivery_pin_hash: $deliveryPinHash }
        ) {
          id
        }
      }
    `;
    await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      deliveryPinHash,
    });
  }

  /**
   * After payment is captured or confirmed: set payment_status to paid.
   * Only moves pending_payment → pending; never regresses later statuses.
   * Conditional on the order still being live: returns false (nothing written) when a
   * cancel/fail/refund won the race, so the caller must undo the hold it placed.
   */
  private async markOrderPaidAfterPaymentFinalize(
    orderId: string,
    currentStatus: string
  ): Promise<boolean> {
    if (currentStatus === 'pending_payment') {
      const moved = await this.updateOrderStatusAndPaymentStatus(
        orderId,
        'pending',
        'paid'
      );
      if (moved === false) return false;
      await this.triggerCommerceInventoryCommit(orderId);
      try {
        await this.orderAcceptanceService.startAcceptanceSla(orderId);
      } catch (error: any) {
        this.logger.warn(
          `Failed to start acceptance SLA for ${orderId}: ${error?.message}`
        );
      }
      void this.remindBusinessToConfirmCoveredOrder(orderId);
      return true;
    }
    const updated = await this.updateOrderPaymentStatusOnly(orderId, 'paid', {
      liveOnly: true,
    });
    return updated !== false;
  }

  private async triggerCommerceInventoryCommit(orderId: string): Promise<void> {
    if (!this.commerceOrderInventoryHook) return;
    try {
      const order = await this.getOrderByIdInternal(orderId);
      const items = (order?.order_items || []).map((oi: any) => ({
        id: oi.id,
        business_inventory_id: oi.business_inventory_id,
        quantity: oi.quantity,
      }));
      await this.commerceOrderInventoryHook.onOrderPaymentCommitted({
        orderId,
        items,
      });
    } catch (error: any) {
      this.logger.warn(
        `Commerce inventory commit hook failed for ${orderId}: ${error?.message}`
      );
    }
  }

  private async getOrderByIdInternal(orderId: string): Promise<any> {
    const q = `
      query ($id: uuid!) {
        orders_by_pk(id: $id) {
          id
          current_status
          order_items {
            id
            business_inventory_id
            quantity
          }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: any;
    }>(q, { id: orderId });
    return res.orders_by_pk;
  }

  /**
   * Update order status and payment status
   */
  private async updateOrderStatusAndPaymentStatus(
    orderId: string,
    newStatus: string,
    paymentStatus: string
  ): Promise<boolean> {
    // CAS: only moves an order that is still pending_payment (a cancel that landed after
    // the caller's pre-read must win; returns false so the caller undoes the hold).
    const mutation = `
      mutation UpdateOrderStatusAndPaymentStatus($orderId: uuid!, $newStatus: order_status!, $paymentStatus: String!) {
        update_orders(
          where: {
            id: { _eq: $orderId }
            current_status: { _eq: pending_payment }
          }
          _set: { 
            current_status: $newStatus,
            payment_status: $paymentStatus,
            updated_at: "now()"
          }
        ) {
          affected_rows
        }
      }
    `;

    try {
      const casResult = await this.hasuraSystemService.executeMutation<{
        update_orders?: { affected_rows: number } | null;
      }>(mutation, {
        orderId,
        newStatus,
        paymentStatus,
      });
      if (
        casResult?.update_orders &&
        (casResult.update_orders.affected_rows ?? 0) === 0
      ) {
        this.logger.warn(
          `Order ${orderId} was no longer pending_payment when marking paid; not moving to ${newStatus}`
        );
        return false;
      }

      this.logger.log(
        `Updated order ${orderId} status to ${newStatus} and payment status to ${paymentStatus}`
      );

      const order = await this.getOrderDetails(orderId);

      if (!order) {
        throw new Error(`Order with ID ${orderId} not found`);
      }

      // Create status history entry for the status change
      await this.createStatusHistoryEntry(
        orderId,
        newStatus,
        `Order status updated to ${newStatus} after payment confirmation`,
        'client',
        order.client.user_id
      );

      try {
        await this.orderQueueService.sendOrderStatusUpdatedMessage(
          orderId,
          'pending_payment',
          newStatus,
          order.client.user_id
        );
      } catch (notifError) {
        this.logger.error(
          `Failed to enqueue order status notifications for order ${orderId}: ${
            notifError instanceof Error ? notifError.message : String(notifError)
          }`
        );
      }
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to update order status and payment status for order ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw error;
    }
  }

  private async getOrderWithItems(orderId: string): Promise<Orders | null> {
    const query = `
      query GetOrderWithItems($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          current_status
          subtotal
          total_amount
          currency
          business_id
          verified_agent_delivery
          fulfillment_method
          payment_source
          cash_collected_at
          cash_collected_by_user_id
          payment_timing
          payment_status
          deposit_amount
          deposit_mobile_payment_transaction_id
          deposit_status
          deposit_refund_status
          deposit_forfeit_reason
          deposit_forfeited_at
          deposit_forfeited_by_user_id
          deposit_refunded_at
          business {
            user_id
          }
          client {
            user_id
          }
          assigned_agent_id
          assigned_agent {
            user_id
          }
          business_location {
            address { country city state }
            business { user { country } }
          }
          order_items {
            id
            total_price
            quantity
            item {
              name
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
    });
    return result.orders_by_pk;
  }

  /**
   * Compute the agent hold (caution) amount for an order. Orders for items
   * from a Stripe-enabled country are settled via Stripe, so no caution/hold
   * is applicable and the hold amount is always 0.
   * 
   * Returns rail, holdPercentage, and holdAmount for reuse in emit logic.
   */
  private async resolveOrderHoldAmount(
    order: Orders | null,
    agentId?: string
  ): Promise<{
    rail: 'mobile_money' | 'stripe';
    holdPercentage: number;
    rawHoldAmount: number;
    holdAmount: number;
    ceilingApplied: boolean;
    ceilingXaf: number | null;
  }> {
    if (!order) {
      return {
        rail: 'mobile_money',
        holdPercentage: 0,
        rawHoldAmount: 0,
        holdAmount: 0,
        ceilingApplied: false,
        ceilingXaf: null,
      };
    }

    const rail = order.business_id
      ? await this.paymentRoutingService.resolveRailForBusiness(
          order.business_id
        )
      : 'mobile_money';

    const resolvedAgentId = agentId || order.assigned_agent_id || null;

    const holdResult = await this.agentHoldService.resolveOrderHoldWithCeiling(
      order.subtotal,
      resolvedAgentId,
      rail
    );

    return holdResult;
  }

  /**
   * Emit agent.claim_funds_check event (Phase 0 #453).
   * Fire-and-forget; failures are caught and logged.
   */
  private emitClaimFundsCheck(params: {
    orderId: string;
    orderNumber: string;
    agentId: string;
    city: string | null;
    state: string | null;
    subtotal: number;
    currency: string;
    holdPercentage: number;
    holdAmount: number;
    availableBalance: number;
    needsTopUp: boolean;
    hasEnoughFunds: boolean;
    rail: 'mobile_money' | 'stripe';
    source: 'availability' | 'claim' | 'claim_topup' | 'offer_accept';
  }): void {
    const shortfall = Math.max(0, params.holdAmount - params.availableBalance);
    emitServerSiteEvent(this.siteEventsService, 'agent.claim_funds_check', {
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      agentId: params.agentId,
      city: params.city,
      state: params.state,
      subtotal: params.subtotal,
      currency: params.currency,
      holdPercentage: params.holdPercentage,
      holdAmount: params.holdAmount,
      availableBalance: params.availableBalance,
      needsTopUp: params.needsTopUp,
      hasEnoughFunds: params.hasEnoughFunds,
      shortfall,
      rail: params.rail,
      source: params.source,
    });
  }

  /**
   * Emit agent.claim_topup_failed event (Phase 0 #453).
   * Public so payment callback handler can call it.
   */
  async emitClaimTopupFailed(
    transaction: MobilePaymentTransaction,
    reason: string
  ): Promise<void> {
    try {
      const order = await this.getOrderForProcessingByNumber(
        transaction.entity_id || transaction.reference
      );
      if (!transaction.account_id) {
        this.logger.warn(`Cannot emit claim_topup_failed: missing account_id for transaction ${transaction.id}`);
        return;
      }
      const account = await this.hasuraSystemService.getAccountById(
        transaction.account_id
      );
      if (!account) return;
      const user = await this.hasuraSystemService.getUserById(account.user_id);
      if (!user || !userHasPersona(user, 'agent') || !user.agent) return;

      emitServerSiteEvent(this.siteEventsService, 'agent.claim_topup_failed', {
        orderId: order.id,
        orderNumber: order.order_number,
        agentId: user.agent.id,
        holdAmount: transaction.amount,
        transactionId: transaction.transaction_id,
        provider: transaction.provider,
        currency: transaction.currency,
        reason,
      });
    } catch (error: any) {
      this.logger.warn(
        `Could not emit claim_topup_failed for transaction ${transaction.id}: ${error?.message}`
      );
    }
  }

  private createClaimAvailabilityFailure(
    holdAmount: number,
    message: string,
    holdPercentage = 0,
    rawHoldAmount = 0,
    ceilingApplied = false,
    ceilingXaf: number | null = null,
    availableBalance = 0
  ): ClaimAvailabilityResponse {
    return {
      success: true,
      orderOpenStatus: false,
      hasEnoughFundsForHold: false,
      needsTopUpToClaim: false,
      holdAmount,
      message,
      holdPercentage,
      rawHoldAmount,
      ceilingApplied,
      ceilingXaf,
      availableBalance,
      shortfallXaf: Math.max(0, holdAmount - availableBalance),
    };
  }

  private assertAgentVerifiedForClaim(agent: {
    is_verified?: boolean | null;
  }): void {
    if (!agent.is_verified) {
      throw new HttpException(
        {
          error: 'AGENT_NOT_VERIFIED',
          message: 'Complete account verification before claiming orders.',
        },
        HttpStatus.FORBIDDEN
      );
    }
  }

  private async fetchFreshAcceptanceFields(
    orderId: string
  ): Promise<{ acceptance_state: string | null; acceptance_activates_at: string | null }> {
    try {
      const result = await this.hasuraSystemService.executeQuery<{
        orders_by_pk: { acceptance_state: string | null; acceptance_activates_at: string | null } | null;
      }>(
        `query GetAcceptanceState($id: uuid!) {
          orders_by_pk(id: $id) { acceptance_state acceptance_activates_at }
        }`,
        { id: orderId }
      );
      return result?.orders_by_pk ?? { acceptance_state: null, acceptance_activates_at: null };
    } catch {
      return { acceptance_state: null, acceptance_activates_at: null };
    }
  }

  private async resolveAcceptanceNotifyFields(
    businessId: string | undefined,
    acceptanceState?: string | null,
    acceptanceActivatesAt?: string | null
  ): Promise<{
    acceptanceTimeoutSeconds?: number;
    acceptanceMode?: 'asap' | 'scheduled';
    acceptanceActivatesAt?: string;
  }> {
    const acceptanceTimeoutSeconds = businessId
      ? await this.orderAcceptanceService.getAcceptanceTimeoutSeconds(businessId)
      : undefined;
    if (acceptanceState === 'scheduled') {
      return {
        acceptanceTimeoutSeconds,
        acceptanceMode: 'scheduled',
        acceptanceActivatesAt: acceptanceActivatesAt || undefined,
      };
    }
    return { acceptanceTimeoutSeconds, acceptanceMode: 'asap' };
  }

  /**
   * ASAP (no window): merchant must be open now.
   * Future slot: slot must fall fully within operating hours on that date.
   */
  private hasScheduledDeliveryWindow(
    deliveryWindow?: { slot_id?: string; preferred_date?: string } | null
  ): boolean {
    return !!(
      deliveryWindow?.slot_id?.trim() || deliveryWindow?.preferred_date?.trim()
    );
  }

  private assertCookedFoodAsapOnly(
    businessInventories: Array<{
      item?: {
        is_cooked_food?: boolean | null;
        item_sub_category?: {
          item_category?: { name?: string | null } | null;
        } | null;
      } | null;
    }>,
    deliveryWindow?: {
      slot_id?: string;
      preferred_date?: string;
    } | null
  ): void {
    // Any scheduled window (slot OR preferred date) is a scheduled order.
    if (!this.hasScheduledDeliveryWindow(deliveryWindow)) return;
    const hasCookedFood = anyLineIsCookedFood(
      businessInventories.map((inv) => inv.item)
    );
    if (!hasCookedFood) return;
    throw new HttpException(
      {
        success: false,
        error: 'COOKED_FOOD_ASAP_ONLY',
        message:
          'Cooked food orders are ASAP only. Please place the order when the store is open.',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  /**
   * ASAP (no window): merchant must be open now.
   * Future slot: slot must fall fully within operating hours on that date.
   */
  private async assertMerchantOpenForCheckout(
    locationHours: unknown,
    deliveryWindow?: {
      slot_id?: string;
      preferred_date?: string;
    } | null,
    asapContext?: {
      fulfillmentMethod: 'delivery' | 'pickup';
      country: string;
      prepMinutes: number;
      isFastDelivery: boolean;
      foodSlots?: import('../food/food-availability.util').FoodAvailabilitySlot[];
      servingSlotsRequired?: boolean;
    }
  ): Promise<void> {
    const foodSlots = asapContext?.foodSlots ?? [];
    if (
      !asapContext?.servingSlotsRequired &&
      !locationHours &&
      foodSlots.length === 0
    ) {
      return;
    }

    const slotId = deliveryWindow?.slot_id?.trim();
    const preferredDate = deliveryWindow?.preferred_date?.trim();
    if (slotId && preferredDate) {
      const slot = await this.orderAcceptanceService.fetchDeliverySlotTimes(
        slotId
      );
      if (!slot) {
        throw new HttpException(
          {
            success: false,
            error: 'INVALID_DELIVERY_SLOT',
            message: 'Selected delivery time slot is not available.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      if (
        !this.orderAcceptanceService.isSlotWithinOperatingHours(
          locationHours,
          preferredDate,
          slot.start_time,
          slot.end_time
        )
      ) {
        throw new HttpException(
          {
            success: false,
            error: 'MERCHANT_CLOSED',
            message: 'This merchant is closed at the selected date and time.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      if (
        asapContext?.servingSlotsRequired &&
        !scheduledSlotFitsServingWindow(
          foodSlots,
          preferredDate,
          slot.start_time,
          slot.end_time
        )
      ) {
        throw new HttpException(
          {
            success: false,
            error: 'MERCHANT_CLOSED',
            message: 'This merchant is closed at the selected date and time.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      return;
    }

    const timezone = await this.fulfillmentPromiseService.timezoneForCountry(
      asapContext?.country
    );
    const availability = this.fulfillmentPromiseService.evaluateAsap({
      operatingHours: locationHours,
      foodSlots: foodSlots.length > 0 ? foodSlots : undefined,
      servingSlotsRequired: asapContext?.servingSlotsRequired,
      prepMinutes: asapContext?.prepMinutes ?? 30,
      fulfillmentMethod: asapContext?.fulfillmentMethod ?? 'delivery',
      timezone,
      isFastDelivery: asapContext?.isFastDelivery,
    });
    if (availability.available) return;
    throw new HttpException(
      {
        success: false,
        error: 'MERCHANT_CLOSED',
        message: this.fulfillmentPromiseService.closedStoreMessage(
          availability.reason
        ),
      },
      HttpStatus.BAD_REQUEST
    );
  }

  /**
   * Creates a random 8-digit order number
   */
  private createOrderNumber(): string {
    return Math.floor(10000000 + Math.random() * 90000000).toString();
  }

  /**
   * MoMo integration from the order's item location country (not the payer phone).
   */
  /** Checkout override, then stored payer snapshot, then registry default, then profile phone. */
  private resolveOrderMobileMoneyPhone(order: {
    payer_phone?: string | null;
    client?: {
      user_id?: string | null;
      user?: { phone_number?: string | null } | null;
    } | null;
  }): string {
    const snap = String(order.payer_phone || '').trim();
    if (snap) return snap;
    return order.client?.user?.phone_number?.trim() || '';
  }

  private async resolveCheckoutChargePhone(params: {
    userId: string;
    mobilePaymentPhoneId?: string | null;
    phoneNumberOverride?: string | null;
    profilePhone?: string | null;
    profileCountry?: string | null;
  }): Promise<string> {
    const override = params.phoneNumberOverride?.trim();
    if (override && !params.mobilePaymentPhoneId) {
      return override;
    }
    const resolved =
      await this.mobilePaymentPhonesService.resolveCheckoutPaymentPhone({
        userId: params.userId,
        mobilePaymentPhoneId: params.mobilePaymentPhoneId,
        profilePhone: params.profilePhone,
        profileCountry: params.profileCountry,
        linkProfileIfNeeded: true,
      });
    return resolved.phoneE164?.trim() || override || '';
  }

  private applyCheckoutPaymentPhone<T extends { payer_phone: string | null }>(
    payer: T,
    checkoutPhone?: string | null
  ): T {
    const phone = checkoutPhone?.trim();
    if (!phone) return payer;
    return { ...payer, payer_phone: phone };
  }

  private async orderMomoContext(order: Orders): Promise<{
    provider: MobilePaymentIntegrationProvider;
    itemCountry: string | null;
    payerUserId?: string;
  }> {
    const location = order.business_location as {
      address?: { country?: string | null } | null;
      business?: { user?: { country?: string | null } | null } | null;
    } | null | undefined;
    const itemCountry = resolveItemCountry(
      location?.address?.country,
      location?.business?.user?.country
    );
    return {
      provider: await this.mobilePaymentsService.getProviderForCountry(itemCountry),
      itemCountry,
      payerUserId: order.client?.user_id,
    };
  }

  /**
   * Get fast delivery fee from country_delivery_configs table
   */
  private async getFastDeliveryFee(
    state: string,
    country: string
  ): Promise<{ fee: number; enabled: boolean }> {
    try {
      const [enabled, baseFee] = await Promise.all([
        this.deliveryConfigService.isFastDeliveryEnabled(country),
        this.deliveryConfigService.getFastDeliveryBaseFee(country),
      ]);

      return {
        fee: baseFee || 0,
        enabled: enabled || false,
      };
    } catch (error: any) {
      this.logger.error(
        `Failed to get fast delivery fee for country ${country}:`,
        safeErrorMessage(error)
      );
      return { fee: 0, enabled: false };
    }
  }

  /**
   * #594 AC-E1: the chosen window when this delivery order may use dedicated
   * coverage: scheduled (slot + date) and the flag on for the seller country.
   */
  private async dedicatedCoverageWindow(
    deliveryWindow: { slot_id?: string; preferred_date?: string } | null | undefined,
    sellerCountry: string | null | undefined
  ): Promise<Pick<DedicatedDeliveryRequest, 'slotId' | 'preferredDate'> | null> {
    const slotId = deliveryWindow?.slot_id?.trim();
    const preferredDate = deliveryWindow?.preferred_date?.trim();
    if (!slotId || !preferredDate || !this.dedicatedAgentsConfig) return null;
    const country = isoCountryCode(sellerCountry) ?? sellerCountry;
    if (!(await this.dedicatedAgentsConfig.isEnabled(country))) return null;
    return { slotId, preferredDate };
  }

  /** QA #605 N1: the window is one of the dedicated_covered_slots preflight lists for this cart. */
  private async isPreflightOfferedWindow(
    window: Pick<DedicatedDeliveryRequest, 'slotId' | 'preferredDate'>,
    params: {
      location: { id?: string; address?: { country?: string | null; state?: string | null } | null } | null | undefined;
      rail: DedicatedDeliveryRequest['rail'];
      subtotal: number;
      currency: string;
      verifiedAgentDelivery: boolean;
    }
  ): Promise<boolean> {
    const locationId = params.location?.id;
    if (!this.dedicatedCheckoutCoverage || !locationId) return false;
    const country = isoCountryCode(params.location?.address?.country) ?? params.location?.address?.country ?? '';
    const offered = await this.dedicatedCheckoutCoverage.coveredSlots({
      locationId,
      country,
      state: (params.location?.address?.state ?? '').trim(),
      rail: params.rail,
      subtotal: params.subtotal,
      currency: params.currency,
      verifiedAgentDelivery: params.verifiedAgentDelivery,
    });
    const ok = offered.some((s) => s.slot_id === window.slotId && s.date === window.preferredDate);
    if (!ok) {
      this.logger.warn(
        `dedicated window not offered at preflight location=${locationId} slot=${window.slotId} date=${window.preferredDate}`
      );
    }
    return ok;
  }

  /**
   * Rejects delivery orders when the availability rules fail (unless
   * DELIVERY_AVAILABILITY_ENFORCE=false). The public error message never
   * exposes the internal reason. `deferNoNearbyAgent` (#594 scheduled
   * windows) returns `deferred` instead of rejecting when the only failure is
   * "no agent nearby", so the caller can re-check with `dedicated` once the
   * rail and subtotal are known.
   */
  private async assertDeliveryAvailable(
    inventories: any[],
    deliveryAddress: any,
    clientId: string,
    requiresFastDelivery: boolean,
    verifiedAgentDelivery: boolean,
    options: { deferNoNearbyAgent?: boolean; dedicated?: DedicatedDeliveryRequest } = {}
  ): Promise<{ result: DeliveryAvailabilityResult; deferred: boolean }> {
    const inventory = inventories[0];
    const address = inventory?.business_location?.address;
    const result = await this.deliveryAvailabilityService.evaluate(
      buildDeliveryAvailabilityContext({
        businessId: inventory?.business_location?.business?.id ?? '',
        businessLocationId: inventory?.business_location?.id,
        sellerCountry: address?.country,
        sellerState: address?.state,
        sellerCity: address?.city,
        pickupLat: address?.latitude,
        pickupLon: address?.longitude,
        deliveryAddressId: deliveryAddress?.id,
        deliveryLat: deliveryAddress?.latitude,
        deliveryLon: deliveryAddress?.longitude,
        deliveryCountry: deliveryAddress?.country,
        deliveryState: deliveryAddress?.state,
        itemIds: inventories.map((inv) => inv?.item?.id),
        inventoryIds: inventories.map((inv) => inv?.id),
        requiresFastDelivery,
        verifiedAgentDelivery,
        clientId,
        stage: 'place_order',
        dedicated: options.dedicated,
      }),
      // A deferred NO_ELIGIBLE_AGENT is re-evaluated (and logged) by the dedicated re-check.
      options.deferNoNearbyAgent
        ? { deferLogFor: DeliveryUnavailableReason.NO_ELIGIBLE_AGENT }
        : {}
    );
    if (result.available) return { result, deferred: false };
    if (
      options.deferNoNearbyAgent &&
      result.reason === DeliveryUnavailableReason.NO_ELIGIBLE_AGENT
    ) {
      return { result, deferred: true };
    }

    const enforce =
      this.configService.get<Configuration['deliveryAvailability']>(
        'deliveryAvailability'
      )?.enforceEnabled !== false;
    if (!enforce) return { result, deferred: false };

    throw new HttpException(
      {
        success: false,
        error: 'DELIVERY_UNAVAILABLE',
        message: 'Delivery is currently unavailable.',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  private zeroPickupDeliveryFee(currency: string): OrderDeliveryFeeInfo {
    return {
      deliveryFee: 0,
      method: 'flat_fee',
      currency,
      country: '',
      baseDeliveryFee: 0,
      perKmDeliveryFee: 0,
      isFirstOrderClient: false,
      firstOrderDeliveryFeePromo: false,
      firstOrderBaseDeliveryDiscountAmount: 0,
      baseDeliveryFeeBeforeDiscount: 0,
      deliveryFeeWaived: false,
    };
  }

  /**
   * Snapshot the payer after refusing a client-supplied local-country spoof.
   */
  private async resolveTrustedOrderPayer(
    user: {
      id: string;
      first_name?: string | null;
      last_name?: string | null;
      email?: string | null;
      phone_number?: string | null;
    },
    requestedPayerCountry?: string | null
  ) {
    const profileCountry = await this.paymentRoutingService.getUserCountryCode(
      user.id
    );
    const payerCountry =
      await this.paymentRoutingService.resolveTrustedPayerCountry({
        profileCountry,
        requestedCountry: requestedPayerCountry,
      });
    return resolveOrderPayer({
      user: { ...user, country: profileCountry },
      requestedPayerCountry: payerCountry,
    });
  }

  private purchaseCreditLines(
    lineContexts: Array<{ inventory: any; variant: any | null }>,
    items: Array<{ quantity: number }>,
    dealsMap: Record<string, any>
  ): CreditLine[] {
    return lineContexts.map((ctx, idx) => ({
      businessId: ctx.inventory.business_location.business_id,
      subtotal:
        this.computeUnitPriceFromVariantOrInventory(
          ctx.inventory,
          ctx.variant,
          dealsMap[ctx.inventory.id]
        ) * items[idx].quantity,
    }));
  }

  private assertDropOffCountryMatchesSellers(
    fulfillment: 'delivery' | 'pickup' | 'shipping',
    dropOffCountry: string | null | undefined,
    inventories: Array<{
      business_location?: { address?: { country?: string | null } | null } | null;
    }>
  ): void {
    const mismatch = deliveryCountryMismatch({
      fulfillment,
      dropOffCountry,
      sellerCountries: inventories.map(
        (inv) => inv.business_location?.address?.country
      ),
    });
    if (!mismatch) return;
    const dropOff = normalizeCountryCode(dropOffCountry);
    const message =
      mismatch === 'MISSING_ADDRESS_COUNTRY'
        ? 'A delivery address in the seller country is required.'
        : `Your delivery address is in ${dropOff}, but the items are only available for delivery within ${mismatch}.`;
    throw new HttpException(
      { statusCode: HttpStatus.BAD_REQUEST, message, error: 'DELIVERY_COUNTRY_MISMATCH' },
      HttpStatus.BAD_REQUEST
    );
  }

  private async requireClientDeliveryAddress(userId: string, addressId: string) {
    const addresses = await this.hasuraSystemService.getAllUserAddresses(
      userId,
      'client'
    );
    const address = addresses.find((row) => row.id === addressId);
    if (!address) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'Delivery address not found',
          error: 'DELIVERY_ADDRESS_NOT_FOUND',
        },
        HttpStatus.NOT_FOUND
      );
    }
    return address;
  }

  /** Block checkout when any cart location, or the business, is paused. */
  private async assertCheckoutLocationsAccepting(
    rows: Array<{
      business_location_id?: string | null;
      business_location?: { id?: string | null } | null;
    }>,
    businessId: string
  ): Promise<void> {
    if (await this.checkoutLocationsAccepting(rows, businessId)) return;
    throw new HttpException(
      {
        success: false,
        error: 'MERCHANT_PAUSED',
        message:
          'This merchant is temporarily not accepting orders. Please try again later.',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  private async checkoutLocationsAccepting(
    rows: Array<{
      business_location_id?: string | null;
      business_location?: { id?: string | null } | null;
    }>,
    businessId: string
  ): Promise<boolean> {
    const locationIds = checkoutLocationIds(rows);
    if (locationIds.length === 0) {
      return this.orderAcceptanceService.isBusinessAcceptingOrders(businessId);
    }
    for (const locationId of locationIds) {
      const open =
        await this.orderAcceptanceService.isLocationAcceptingOrders(locationId);
      if (!open) return false;
    }
    return true;
  }

  /**
   * Create a new order with validation and fund withholding
   */
  async createOrder(orderData: any, acceptLanguage?: string): Promise<any> {
    // Get the current user
    const user = await this.hasuraUserService.getUser();

    this.requireActivePersona(user, 'client', 'Only clients can create orders');
    const client = this.requireClientRecord(user);

    // pay_at_pickup is a pickup-only timing. An explicit delivery/shipping request
    // with it used to be silently turned into a pickup order (even with a delivery
    // window); refuse it so the shopper never gets an order they did not choose.
    // Payloads that omit fulfillment_method keep the legacy pickup inference.
    if (
      orderData.payment_timing === 'pay_at_pickup' &&
      (orderData.fulfillment_method === 'delivery' ||
        orderData.fulfillment_method === 'shipping')
    ) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          success: false,
          error: 'PAY_AT_PICKUP_REQUIRES_PICKUP',
          message:
            'Pay at pickup is only available for store pickup. Delivery needs another payment method; choose store pickup or a different payment option.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const fulfillmentMethod: 'delivery' | 'pickup' | 'shipping' =
      orderData.fulfillment_method === 'shipping'
        ? 'shipping'
        : orderData.fulfillment_method === 'pickup' ||
          orderData.payment_timing === 'pay_at_pickup'
        ? 'pickup'
        : 'delivery';

    const clientDeliveryAddressId =
      typeof orderData.delivery_address_id === 'string'
        ? orderData.delivery_address_id.trim()
        : '';

    let address: {
      id: string;
      address_line_1: string;
      address_line_2?: string | null;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    } | null = null;
    if (fulfillmentMethod === 'delivery' || fulfillmentMethod === 'shipping') {
      if (!clientDeliveryAddressId) {
        throw new HttpException(
          `Delivery address ID is required for ${fulfillmentMethod}`,
          HttpStatus.BAD_REQUEST
        );
      }
      address = await this.requireClientDeliveryAddress(
        user.id,
        clientDeliveryAddressId
      );
    }

    // Validate that we have items
    if (!orderData.items || orderData.items.length === 0) {
      throw new Error('No items provided for order');
    }

    // Get all business inventory items
    const getBusinessInventoryQuery = `
      query GetBusinessInventory($businessInventoryIds: [uuid!]!) {
        business_inventory(where: { id: { _in: $businessInventoryIds } }) {
          id
          computed_available_quantity
          selling_price
          legacy_client_price
          legacy_commission_bps
          is_active
          business_location_id
          item_variant_id
          variant_price_overrides {
            id
            item_variant_id
            selling_price
            legacy_client_price
            legacy_commission_bps
          }
          item_variant {
            id
            name
            sku
            price
            legacy_client_price
            legacy_commission_bps
            quantity
            weight
            weight_unit
            dimensions
            color
            attributes
            is_default
            sort_order
            item_variant_images(order_by: { display_order: asc }) {
              id
              display_url
              thumbnail
              thumbnail_status
              image_url
              alt_text
              caption
              is_primary
              display_order
            }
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
            address {
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
              latitude
              longitude
            }
            business {
              id
              name
              is_verified
              can_accept_orders
              is_tax_exempt
              user {
                id
                email
                first_name
                last_name
                country
              }
            }
          }
          food_settings {
            marked_unavailable_at
            availability_slots(
              order_by: [{ day_of_week: asc }, { start_time: asc }]
            ) {
              day_of_week
              start_time
              end_time
            }
          }
          item {
            id
            name
            description
            pay_on_delivery_enabled
            export_available
            moderation_status
            pay_at_pickup_enabled
            shipping_enabled
            shipping_price
            shipping_currency
            currency
            weight
            max_order_quantity
            preparation_minutes
            is_cooked_food
            initial_deposit_enabled
            initial_deposit_percent
            stripe_tax_code_id
            item_sub_category {
              name
              item_category { name }
            }
            item_variants(
              where: { is_active: { _eq: true } }
              order_by: { sort_order: asc }
            ) {
              id
              name
              sku
              price
              quantity
              weight
              weight_unit
              dimensions
              color
              attributes
              is_default
              sort_order
              item_variant_images(order_by: { display_order: asc }) {
                id
                display_url
                thumbnail
                thumbnail_status
                image_url
                alt_text
                caption
                is_primary
                display_order
              }
            }
          }
        }
      }
    `;

    const businessInventoryIds = orderData.items.map(
      (item: OrderItem) => item.business_inventory_id
    );
    const now = new Date().toISOString();
    const businessInventoryResult = await this.hasuraSystemService.executeQuery(
      getBusinessInventoryQuery,
      {
        businessInventoryIds: businessInventoryIds,
      }
    );

    if (
      !businessInventoryResult.business_inventory ||
      businessInventoryResult.business_inventory.length === 0
    ) {
      throw new Error('No valid business inventory found');
    }

    const businessInventories =
      businessInventoryResult.business_inventory as any[];

    // Legal drinking age: an order with alcohol needs the buyer's confirmation (checkout box).
    assertAlcoholAgeConfirmed(businessInventories, orderData.alcohol_age_confirmed);

    const stripeCountries = await fetchStripeEnabledCountries(
      this.hasuraSystemService
    );

    let paymentTiming: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup' =
      orderData.payment_timing === 'pay_at_delivery'
        ? 'pay_at_delivery'
        : orderData.payment_timing === 'pay_at_pickup'
          ? 'pay_at_pickup'
          : 'pay_now';

    if (
      fulfillmentMethod === 'pickup' &&
      paymentTiming !== 'pay_at_pickup' &&
      paymentTiming !== 'pay_now'
    ) {
      throw new HttpException(
        'Pickup orders must use pay_now or pay_at_pickup payment timing',
        HttpStatus.BAD_REQUEST
      );
    }
    if (paymentTiming === 'pay_at_pickup' && fulfillmentMethod !== 'pickup') {
      throw new HttpException(
        'pay_at_pickup requires fulfillment_method pickup',
        HttpStatus.BAD_REQUEST
      );
    }

    const dealsMap = await this.getActiveDealsByBusinessInventoryIds(
      businessInventoryIds,
      now
    );

    // Validate all items are from the same business
    const businessIds = [
      ...new Set(
        businessInventories.map((inv) => inv.business_location.business_id)
      ),
    ];
    if (businessIds.length > 1) {
      throw new Error('All items must be from the same business');
    }

    // Reject carts mixing locations with different commission pricing modes
    // (orders snapshot a single commission_pricing_mode at checkout).
    const pricingModes = [
      ...new Set(
        businessInventories.map((inv) =>
          normalizeCommissionPricingMode(
            inv.business_location?.commission_pricing_mode
          )
        )
      ),
    ];
    if (pricingModes.length > 1) {
      throw new HttpException(
        {
          success: false,
          error: 'MIXED_COMMISSION_PRICING_MODES',
          message:
            'Items from store locations with different commission pricing modes cannot be combined in the same order.',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    const commissionPricingMode: CommissionPricingMode =
      pricingModes[0] ?? 'added_to_price';

    const merchantBusiness = businessInventories[0].business_location?.business;
    const checkoutGateEnabled =
      this.configService.get<Configuration['merchantLifecycle']>(
        'merchantLifecycle'
      )?.checkoutGateEnabled !== false;
    if (checkoutGateEnabled && !merchantBusiness?.can_accept_orders) {
      throw new HttpException(
        {
          success: false,
          error: 'MERCHANT_NOT_ACCEPTING_ORDERS',
          message:
            'This merchant is currently completing account setup and is not yet accepting orders.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const merchantBusinessId = businessIds[0] as string;
    await this.assertCheckoutLocationsAccepting(
      businessInventories,
      merchantBusinessId
    );

    this.assertCookedFoodAsapOnly(businessInventories, orderData.delivery_window);

    const serving = checkoutServingWindow(businessInventories);
    await this.assertMerchantOpenForCheckout(
      businessInventories[0].business_location?.operating_hours,
      orderData.delivery_window,
      {
        fulfillmentMethod:
          orderData.fulfillment_method === 'pickup' ? 'pickup' : 'delivery',
        country:
          businessInventories[0].business_location?.address?.country || 'GA',
        prepMinutes:
          (
            await this.orderAcceptanceService.getBusinessTiming(
              merchantBusinessId
            )
          ).defaultEstimatedPrepMinutes,
        isFastDelivery: !!orderData.requires_fast_delivery,
        foodSlots: serving.slots,
        servingSlotsRequired: serving.restaurant,
      }
    );

    // Validate all items are active, respect max_order_quantity, have sufficient quantity, and resolve variants
    const lineContexts: Array<{
      inventory: any;
      variant: any | null;
      stockInventoryId: string;
    }> = [];
    const validatedInventoryIds = new Set<string>();
    const requestedUnits = this.getRequestedQuantitiesByInventory(
      orderData.items,
      businessInventories
    );

    for (let i = 0; i < orderData.items.length; i++) {
      const item = orderData.items[i];
      const businessInventory = businessInventories.find(
        (inv) => inv.id === item.business_inventory_id
      );

      if (!businessInventory) {
        throw new Error(
          `Business inventory not found for item ${item.business_inventory_id}`
        );
      }

      if (!businessInventory.is_active) {
        throw new Error(
          `Item ${businessInventory.item.name} is not currently available`
        );
      }

      // F-M7: unmoderated (draft/pending/rejected) items cannot be ordered
      if (businessInventory.item?.moderation_status !== 'approved') {
        throw new HttpException(
          {
            success: false,
            error: 'ITEM_UNAVAILABLE',
            message: `Item ${businessInventory.item?.name ?? ''} is not currently available`,
          },
          HttpStatus.BAD_REQUEST
        );
      }

      if (businessInventory.item?.export_available === true) {
        throw new HttpException(
          {
            success: false,
            error: 'EXPORT_AVAILABLE_ITEM',
            message: `${businessInventory.item.name} cannot be purchased. Submit interest instead.`,
          },
          HttpStatus.BAD_REQUEST
        );
      }

      if (
        !isLocationPurchaseEnabled(
          businessInventory.business_location,
          stripeCountries
        )
      ) {
        throw new HttpException(
          `Item ${businessInventory.item.name} is not available for purchase yet. Payments at this location are coming soon.`,
          HttpStatus.BAD_REQUEST
        );
      }

      const foodBlock = checkFoodOrderable(businessInventory);
      if (foodBlock) {
        throw new HttpException(foodBlock.message, HttpStatus.BAD_REQUEST);
      }

      const variant = this.resolveVariantForOrderLine(item, businessInventory);
      const stockRow = variant?.id
        ? await this.variantInventory.stockForPurchase(
            businessInventory.id,
            variant.id
          )
        : null;
      const stockKey = `${businessInventory.id}:${variant?.id ?? 'base'}`;
      const ignoresStock = cookedFoodIgnoresStock(
        businessInventory.item?.item_sub_category?.item_category?.name,
        businessInventory.item?.is_cooked_food
      );
      this.assertMaxOrderQuantity(
        businessInventory,
        sumBaseUnitsForItem(
          businessInventories,
          businessInventory.item?.id,
          requestedUnits
        )
      );
      if (!validatedInventoryIds.has(stockKey)) {
        this.assertBaseUnitLimits(
          stockRow
            ? {
                ...businessInventory,
                computed_available_quantity:
                  stockRow.computed_available_quantity,
              }
            : businessInventory,
          this.baseUnitsForStockChoice(
            orderData.items,
            businessInventories,
            businessInventory.id,
            variant?.id ?? null
          ),
          ignoresStock
        );
      }
      validatedInventoryIds.add(stockKey);
      lineContexts.push({
        inventory: businessInventory,
        variant,
        stockInventoryId: stockRow?.id ?? businessInventory.id,
      });
    }

    // Use the first item's currency (all items should have the same currency from same business)
    const currency = businessInventories[0].item.currency;

    const itemCookedFlags = businessInventories.map((inv: any) => ({
      is_cooked_food: inv.item?.is_cooked_food,
      item_sub_category: inv.item?.item_sub_category,
    }));
    // Eat-in also covers non-cooked lines sold by a restaurant location (drinks,
    // desserts kept in shop categories). Read from the location row already loaded.
    const eatInLines = businessInventories.map((inv: any, i: number) => ({
      ...itemCookedFlags[i],
      location_is_restaurant: inv.business_location?.is_restaurant === true,
    }));
    const cookedFoodFulfillment = isCookedFoodFulfillmentOrder({
      fulfillmentMethod,
      itemFlags: itemCookedFlags,
    });
    // Per-location "pay at confirm": ANY line from a flagged location (kill switch on)
    // makes the whole order a pay-after candidate. Decided once, here, from ALL lines;
    // after create only the order snapshot is read (never the location).
    const locationPayAtConfirm =
      anyLocationPayAtConfirm(businessInventories) &&
      (await this.isPayAfterLocationFlagEnabled());

    // Classic PAD requires pay_on_delivery_enabled. Cooked-food orders never
    // use classic PAD deposits — pay-after or pay_now / pay_at_pickup only.
    // Flagged locations skip this here: the check is re-applied below only if the order
    // does NOT end up pay-after (e.g. Stripe rail), so the flag never loosens PAD there.
    // Unify new delivery orders, including requests from older app versions.
    // The separate pay-after-confirmation flow keeps its previous behaviour.
    if (
      fulfillmentMethod === 'delivery' &&
      !isCashAtDeliveryRequested(orderData) &&
      (paymentTiming === 'pay_at_delivery' ||
        String(orderData.payment_method ?? '').trim().toLowerCase() === 'pay_on_delivery') &&
      !cookedFoodFulfillment &&
      !locationPayAtConfirm
    ) {
      const sellerCountryForMapping = resolveItemCountry(
        businessInventories[0]?.business_location?.address?.country,
        businessInventories[0]?.business_location?.business?.user?.country
      );
      const payerForMapping = await this.resolveTrustedOrderPayer(
        user,
        orderData.payer_country
      );
      const railForMapping = await this.paymentRoutingService.resolveOrderRail({
        sellerCountry: sellerCountryForMapping ?? undefined,
        payerCountry: payerForMapping.payer_country,
      });
      if (
        isLegacyPayAtDeliveryRequest({
          input: orderData,
          fulfillment: fulfillmentMethod,
          rail: railForMapping.rail,
          isDiaspora: railForMapping.isDiaspora,
          payAfterConfirm: false,
        })
      ) {
        orderData = {
          ...orderData,
          payment_timing: 'pay_at_delivery',
          payment_method: CASH_AT_DELIVERY_PAYMENT_METHOD,
        };
        paymentTiming = 'pay_at_delivery';
      }
    }

    const cashAtDeliveryRequestedEarly = isCashAtDeliveryRequested(orderData);
    if (
      paymentTiming === 'pay_at_delivery' &&
      !cookedFoodFulfillment &&
      !locationPayAtConfirm &&
      !cashAtDeliveryRequestedEarly
    ) {
      const anyNotEligible = businessInventories.some(
        (inv) => inv?.item?.pay_on_delivery_enabled !== true
      );
      if (anyNotEligible) {
        throw new HttpException(
          'Pay at delivery is not enabled for one or more items in this order',
          HttpStatus.BAD_REQUEST
        );
      }
    }

    if (fulfillmentMethod === 'pickup') {
      const anyNotPickup = businessInventories.some(
        (inv) => inv?.item?.pay_at_pickup_enabled !== true
      );
      if (anyNotPickup) {
        throw new HttpException(
          'Pickup checkout is not enabled for one or more items in this order',
          HttpStatus.BAD_REQUEST
        );
      }
    }

    if (fulfillmentMethod === 'shipping') {
      const anyNotShippingEnabled = businessInventories.some(
        (inv) => inv?.item?.shipping_enabled !== true
      );
      if (anyNotShippingEnabled) {
        throw new HttpException(
          'Carrier shipping is not enabled for one or more items in this order',
          HttpStatus.BAD_REQUEST
        );
      }
      if (paymentTiming !== 'pay_now') {
        throw new HttpException(
          'Carrier shipping requires payment at checkout (pay_now)',
          HttpStatus.BAD_REQUEST
        );
      }
    }

    this.assertDropOffCountryMatchesSellers(
      fulfillmentMethod,
      address?.country,
      businessInventories
    );

    // Cash at Pickup / cash-only markets are pickup-only. These checks run BEFORE the
    // delivery availability gate so cash + delivery always gets the specific pickup-only
    // error instead of DELIVERY_UNAVAILABLE when delivery cannot be served.
    const cashAtPickupRequested = isCashAtPickupRequested(orderData);
    const cashAtDeliveryRequested = isCashAtDeliveryRequested(orderData);
    if (cashAtDeliveryRequested && fulfillmentMethod !== 'delivery') {
      throw new HttpException(
        {
          success: false,
          error: 'CASH_AT_DELIVERY_DELIVERY_ONLY',
          message: 'Cash at Delivery is only available for delivery orders.',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    const earlySellerCountry = resolveItemCountry(
      businessInventories[0]?.business_location?.address?.country,
      businessInventories[0]?.business_location?.business?.user?.country
    );
    const hasActiveOnlineRail =
      typeof this.paymentRoutingService.hasActiveOnlinePaymentRail === 'function'
        ? await this.paymentRoutingService.hasActiveOnlinePaymentRail(
            earlySellerCountry
          )
        : true;
    const cashOnlyMarket = !hasActiveOnlineRail;

    if (cashAtPickupRequested && fulfillmentMethod !== 'pickup') {
      throw new HttpException(
        {
          success: false,
          error: 'CASH_AT_PICKUP_PICKUP_ONLY',
          message:
            'Cash at Pickup is only available for store pickup and eat-in orders.',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    if (cashOnlyMarket && fulfillmentMethod !== 'pickup' && !cashAtDeliveryRequested) {
      throw new HttpException(
        {
          success: false,
          error: 'CASH_ONLY_MARKET_PICKUP_ONLY',
          message:
            'Online delivery payment is not yet available in this market. Please choose Store Pickup or Eat-In with Cash at Pickup.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // Hard delivery availability gate — clients must not be able to place a
    // delivery order the platform cannot currently fulfill. The public error
    // intentionally carries no internal reason.
    // #594: a scheduled window may still be served by a dedicated agent when
    // nobody is nearby; that check needs the rail and subtotal, so it runs
    // further down. ASAP orders and flag-off countries are unchanged.
    const coverageWindow =
      fulfillmentMethod === 'delivery'
        ? await this.dedicatedCoverageWindow(
            orderData.delivery_window,
            businessInventories[0]?.business_location?.address?.country
          )
        : null;
    let dedicatedGatePending = false;
    if (fulfillmentMethod === 'delivery') {
      const gate = await this.assertDeliveryAvailable(
        businessInventories,
        address,
        client.id,
        orderData.requires_fast_delivery === true,
        orderData.verified_agent_delivery === true,
        { deferNoNearbyAgent: coverageWindow != null }
      );
      // Existing specs stub this gate to resolve undefined.
      dedicatedGatePending = gate?.deferred === true;
    }

    // Net pricing (pricing_version 2): stored prices are MERCHANT prices. The buyer item
    // price is merchant price + Rendasua commission; rate and launch promo are fixed here.
    // The rate depends on the order type: pickup (incl. eat-in) pays the pickup rate, delivery
    // and shipping the plan rate (getItemCommissionPercent). It is snapshotted on the order, so
    // a later switch to pickup (switchToPickup) keeps the rate the client paid at checkout.
    const isCashAtPickup =
      (cashAtPickupRequested || (cashOnlyMarket && fulfillmentMethod === 'pickup')) &&
      fulfillmentMethod === 'pickup';
    const isCashAtDelivery =
      cashAtDeliveryRequested && fulfillmentMethod === 'delivery';

    if (isCashAtDelivery) {
      // Unified pay on delivery ignores the item-level pay_on_delivery_enabled switch.
      if (this.cashAtPickupService) {
        const standing = await this.cashAtPickupService.getBuyerCashStanding({
          userId: user.id,
          clientId: client.id,
        });
        if (!standing.eligible) {
          throw new HttpException(
            {
              success: false,
              error: standing.blockerCode ?? 'CASH_AT_DELIVERY_BLOCKED',
              message:
                standing.blockerMessage ??
                'Cash at Delivery is not available for your account.',
              cooldown_until: standing.cooldownUntil,
            },
            standing.blockerCode === 'CASH_PICKUP_DISABLED' ||
              standing.blockerCode === 'CASH_PICKUP_COOLDOWN'
              ? HttpStatus.FORBIDDEN
              : HttpStatus.BAD_REQUEST
          );
        }
      }
      const internalAvailable = await this.hasAvailableInternalAgentForCashDelivery({
        businessLocation: businessInventories[0]?.business_location,
        sellerCountry: earlySellerCountry ?? '',
        currency,
      });
      if (!internalAvailable) {
        throw new HttpException(
          {
            success: false,
            error: CASH_AT_DELIVERY_NO_INTERNAL_AGENT,
            message:
              'Cash at Delivery is currently unavailable because no internal delivery agent is available nearby.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      paymentTiming = 'pay_at_delivery';
    }

    if (isCashAtPickup) {
      if (
        !isLocationCashAtPickupEnabled(
          businessInventories[0]?.business_location,
          hasActiveOnlineRail
        )
      ) {
        throw new HttpException(
          {
            success: false,
            error: 'CASH_AT_PICKUP_NOT_ENABLED',
            message: 'Cash at Pickup is not enabled at this store location.',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      if (this.cashAtPickupService) {
        const standing = await this.cashAtPickupService.getBuyerCashStanding({
          userId: user.id,
          clientId: client.id,
        });
        if (!standing.eligible) {
          throw new HttpException(
            {
              success: false,
              error: standing.blockerCode ?? 'CASH_AT_PICKUP_BLOCKED',
              message:
                standing.blockerMessage ??
                'Cash at Pickup is not available for your account.',
              cooldown_until: standing.cooldownUntil,
            },
            standing.blockerCode === 'CASH_PICKUP_DISABLED' ||
              standing.blockerCode === 'CASH_PICKUP_COOLDOWN'
              ? HttpStatus.FORBIDDEN
              : HttpStatus.BAD_REQUEST
          );
        }
      }
      paymentTiming = 'pay_at_pickup';
    }

    const checkoutCommission = isCashAtPickup
      ? { commissionRateBps: 0, promoApplied: false }
      : await this.commissionsService.resolveCheckoutCommission({
          businessLocationId: businessInventories[0]?.business_location_id ?? null,
          businessId: businessInventories[0]?.business_location?.business_id ?? null,
          fulfillment: fulfillmentMethod,
        });
    const itemsTaxExempt =
      businessInventories[0]?.business_location?.business?.is_tax_exempt === true;
    const negotiatedHoldsMap =
      this.itemPriceNegotiationsService && user?.id
        ? await this.itemPriceNegotiationsService.findActiveNegotiatedPricesForCheckout(
            user.id,
            lineContexts.map((ctx) => ctx.inventory.id)
          )
        : new Map();
    const appliedNegotiatedHoldIds: string[] = [];
    const totalQtyByInventoryId = new Map<string, number>();
    lineContexts.forEach((ctx, idx) => {
      const invId = ctx.inventory.id;
      totalQtyByInventoryId.set(
        invId,
        (totalQtyByInventoryId.get(invId) ?? 0) + (orderData.items[idx]?.quantity ?? 0)
      );
    });
    const pricingNow = new Date();
    const netPricing = buildNetPricing({
      lines: lineContexts.map((ctx, idx) => {
        const merchantUnitPrice = this.computeUnitPriceFromVariantOrInventory(
          ctx.inventory,
          ctx.variant
        );
        const anchor = resolveLegacyClientAnchor({
          inventory: ctx.inventory,
          variant: ctx.variant,
          overrides: ctx.inventory.variant_price_overrides ?? [],
        });
        const listedBuyerUnit = clientUnitPrice(
          merchantUnitPrice,
          checkoutCommission.promoApplied ? 0 : checkoutCommission.commissionRateBps,
          currency,
          anchor,
          commissionPricingMode
        );
        // Deals apply to the buyer price exactly as before; net is derived from it.
        const dealBuyerUnit = dealsMap[ctx.inventory.id]
          ? this.computeUnitPriceFromBase(listedBuyerUnit, dealsMap[ctx.inventory.id])
          : null;
        const hold = negotiatedHoldsMap.get(ctx.inventory.id);
        const negotiatedBuyerUnit = resolveApplicableNegotiatedPrice({
          hold,
          requestedQuantity:
            totalQtyByInventoryId.get(ctx.inventory.id) ?? orderData.items[idx].quantity,
          currency,
          listedBuyerPrice: dealBuyerUnit ?? listedBuyerUnit,
          now: pricingNow,
        });
        if (negotiatedBuyerUnit != null && hold?.id) {
          appliedNegotiatedHoldIds.push(hold.id);
        }
        return {
          merchantUnitPrice,
          quantity: orderData.items[idx].quantity,
          anchor,
          buyerUnitPrice: negotiatedBuyerUnit ?? dealBuyerUnit,
        };
      }),
      commissionRateBps: checkoutCommission.commissionRateBps,
      promoApplied: checkoutCommission.promoApplied,
      currency,
      pricingMode: commissionPricingMode,
    });
    // Buyer item subtotal (orders.subtotal): merchant items + commission.
    const totalAmount = netPricing.clientItemsSubtotal;
    const sellerCountry = resolveItemCountry(
      businessInventories[0]?.business_location?.address?.country,
      businessInventories[0]?.business_location?.business?.user?.country
    );
    // Payer and rail are read-only lookups, resolved before anything below
    // writes (wallet account, phone registry) or calls a provider (distance
    // matrix), so the #594 dedicated re-check can refuse first.
    const trustedPayer = await this.resolveTrustedOrderPayer(
      user,
      orderData.payer_country
    );
    // The seller country decides the rail as it always has. A payer billing
    // from a Stripe country may additionally fund a mobile-money merchant —
    // that is the diaspora path, and the card still charges the platform.
    const railResolution = await this.paymentRoutingService.resolveOrderRail({
      sellerCountry: sellerCountry ?? undefined,
      payerCountry: trustedPayer.payer_country,
    });

    if (isCashAtDelivery && railResolution.rail === 'stripe') {
      throw new HttpException(
        {
          success: false,
          error: railResolution.isDiaspora
            ? 'CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED'
            : 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED',
          message: railResolution.isDiaspora
            ? 'Cash at Delivery is not available for diaspora orders paid from abroad.'
            : 'Cash at Delivery is not available for card payment sellers.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // #594 AC-E1: nobody nearby, so delivery stands only if a dedicated agent
    // covers the chosen slot for this cart (AgentInRegionRule dedicated pass).
    let coverageSlotKey: string | null = null;
    if (dedicatedGatePending && coverageWindow) {
      // QA #605 N1: only a window preflight offered (dedicated_covered_slots:
      // bookable today, inside the 3-day horizon, covered for this cart).
      // Anything else gets no dedicated pass, so the gate below refuses it.
      const offered = await this.isPreflightOfferedWindow(coverageWindow, {
        location: businessInventories[0]?.business_location,
        rail: railResolution.rail,
        subtotal: totalAmount,
        currency,
        verifiedAgentDelivery: orderData.verified_agent_delivery === true,
      });
      const gate = await this.assertDeliveryAvailable(
        businessInventories,
        address,
        client.id,
        orderData.requires_fast_delivery === true,
        orderData.verified_agent_delivery === true,
        offered
          ? {
              dedicated: {
                ...coverageWindow,
                rail: railResolution.rail,
                subtotal: totalAmount,
                currency,
              },
            }
          : {}
      );
      coverageSlotKey = offered ? dedicatedCoverageSlotKey(gate?.result) : null;
    }


    // Calculate total weight for delivery fee calculation (variant weight overrides item weight)
    const totalWeight = lineContexts.reduce((sum, ctx, idx) => {
      const w =
        ctx.variant != null &&
        ctx.variant.weight != null &&
        ctx.variant.weight !== ''
          ? Number(ctx.variant.weight)
          : ctx.inventory.item?.weight || 0;
      return sum + w * orderData.items[idx].quantity;
    }, 0);

    // Calculate delivery fee (waived for pickup, sum shipping prices for shipping)
    let deliveryFeeInfo: OrderDeliveryFeeInfo;
    if (fulfillmentMethod === 'pickup') {
      deliveryFeeInfo = this.zeroPickupDeliveryFee(currency);
    } else if (fulfillmentMethod === 'shipping') {
      // Calculate shipping fee: sum of all item shipping prices * quantities
      let totalShippingFee = 0;
      for (let i = 0; i < orderData.items.length; i++) {
        const inv = lineContexts[i].inventory;
        const itemShippingPrice = Number(inv.item?.shipping_price ?? 0);
        totalShippingFee += itemShippingPrice * orderData.items[i].quantity;
      }
      deliveryFeeInfo = {
        baseDeliveryFee: totalShippingFee,
        perKmDeliveryFee: 0,
        deliveryFee: totalShippingFee,
        method: 'flat_fee',
        currency,
        country: '',
        isFirstOrderClient: false,
        firstOrderDeliveryFeePromo: false,
        firstOrderBaseDeliveryDiscountAmount: 0,
        baseDeliveryFeeBeforeDiscount: totalShippingFee,
      };
    } else {
      deliveryFeeInfo = await this.calculateItemDeliveryFee(
        orderData.items[0].business_inventory_id,
        clientDeliveryAddressId,
        orderData.requires_fast_delivery,
        totalWeight
      );
    }

    // Ensure user has an account for the currency (creates one if it doesn't exist)
    const account = await this.hasuraSystemService.getAccount(
      user.id,
      currency
    );

    const orderNumber = this.createOrderNumber();

    if (fulfillmentMethod === 'delivery') {
      const sellerBusinessId =
        businessInventories[0]?.business_location?.business_id;
      const checkoutLocationId =
        businessInventories[0]?.business_location_id ?? null;
      const waiverLocationId =
        deliveryFeeInfo.businessLocationId ?? checkoutLocationId ?? undefined;
      deliveryFeeInfo = await this.applyDeliveryWaiver(
        {
          ...deliveryFeeInfo,
          businessLocationId: waiverLocationId,
        },
        sellerBusinessId,
        totalAmount,
        // checkoutCommission was resolved for checkoutLocationId; reuse it only
        // when the waiver prices the same location.
        waiverLocationId && waiverLocationId === checkoutLocationId
          ? checkoutCommission
          : null,
        commissionPricingMode
      );
    }
    let total_amount = totalAmount + deliveryFeeInfo.deliveryFee;
    let discountCodeId: string | null = null;
    let discountAmount: number | null = null;

    const rawDiscountCode =
      typeof orderData.discount_code === 'string' ? orderData.discount_code : '';
    if (rawDiscountCode.trim()) {
      const validation = await this.loyaltyService.validateDiscountCode(
        rawDiscountCode
      );
      if (!validation.valid || !validation.codeId || !validation.percentage) {
        throw new HttpException(
          {
            success: false,
            message: 'Invalid or already used discount code',
            error: 'DISCOUNT_CODE_INVALID',
          },
          HttpStatus.BAD_REQUEST
        );
      }
      if (validation.createdForClientId && validation.createdForClientId === client.id) {
        throw new HttpException(
          {
            success: false,
            message:
              "You can't use a discount code you generated yourself. Share it with a friend or family member instead.",
            error: 'DISCOUNT_CODE_SELF_USE_NOT_ALLOWED',
          },
          HttpStatus.BAD_REQUEST
        );
      }

      discountCodeId = validation.codeId;
      discountAmount = Number(
        ((total_amount * validation.percentage) / 100).toFixed(2)
      );
      total_amount = Math.max(0, total_amount - discountAmount);
    }

    let plannedCreditAllocations: CreditAllocation[] = [];
    if (this.purchaseCreditsService && totalAmount > 0 && total_amount > 0) {
      const creditPlan = await this.purchaseCreditsService.plan({
        userId: user.id,
        currency,
        lines: this.purchaseCreditLines(lineContexts, orderData.items, dealsMap),
        maxTotal: Math.min(totalAmount, total_amount),
      });
      if (creditPlan.total > 0) {
        plannedCreditAllocations = creditPlan.allocations;
        total_amount = Math.max(0, Number((total_amount - creditPlan.total).toFixed(2)));
      }
    }

    const baseServiceFee = isCashAtPickup
      ? 0
      : await this.serviceFeeService.resolve(sellerCountry, currency);
    const collectionFeeProvider =
      railResolution.rail === 'stripe'
        ? 'stripe'
        : mapCountryToMobileMoneyProvider(sellerCountry);
    const orderCollectionFee =
      !isCashAtPickup && this.paymentMethodFeeConfigService
        ? await this.paymentMethodFeeConfigService.computeCollectionFee({
            countryCode: sellerCountry,
            provider: collectionFeeProvider,
            currency,
            amount: Number((total_amount + baseServiceFee).toFixed(2)),
          })
        : null;
    // CUSTOMER bearer folds into the client's service fee (hidden from business-facing screens).
    // PLATFORM bearer leaves client & business totals unchanged (snapshot recorded for net-profit tracking).
    // MERCHANT bearer deducts from business_net_total at settlement.
    const customerCollectionFee =
      orderCollectionFee?.bearer === 'CUSTOMER' ? orderCollectionFee.feeAmount : 0;
    const merchantCollectionFee =
      orderCollectionFee?.bearer === 'MERCHANT' ? orderCollectionFee.feeAmount : 0;
    const serviceFee = Number((baseServiceFee + customerCollectionFee).toFixed(2));
    total_amount = Number((total_amount + serviceFee).toFixed(2));
    if (isCashAtDelivery) {
      const maxCashDeliveryAmount = this.agentCashLedgerService
        ? await this.agentCashLedgerService.getMaxOrderAmount(
            currency,
            earlySellerCountry
          )
        : defaultCashAtDeliveryMaxOrderAmount(currency);
      const cashDeliveryCap = checkCashAtDeliveryMaxOrderAmount(
        total_amount,
        maxCashDeliveryAmount
      );
      if (cashDeliveryCap.exceeded) {
        throw new HttpException(
          {
            success: false,
            error: CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED,
            message: `Cash at Delivery is available for orders up to ${cashDeliveryCap.maxAmount} ${currency}.`,
            max_order_amount: cashDeliveryCap.maxAmount,
            currency,
          },
          HttpStatus.BAD_REQUEST
        );
      }
    }
    if (isCashAtPickup) {
      const cashCap = checkMaxCashOrderAmount(
        total_amount,
        businessInventories[0]?.business_location?.max_cash_order_amount
      );
      if (cashCap.exceeded) {
        throw new HttpException(
          {
            success: false,
            error: 'CASH_AT_PICKUP_MAX_AMOUNT_EXCEEDED',
            message: `This store accepts Cash at Pickup up to ${cashCap.maxAmount} ${currency}.`,
          },
          HttpStatus.BAD_REQUEST
        );
      }
    }

    const phoneNumber = await this.resolveCheckoutChargePhone({
      userId: user.id,
      mobilePaymentPhoneId: orderData.mobile_payment_phone_id,
      phoneNumberOverride: orderData.phone_number,
      profilePhone: user.phone_number,
      profileCountry: await this.paymentRoutingService.getUserCountryCode(
        user.id
      ),
    });
    const requiredAmountForHold = total_amount;
    const availableBalance = Number(account.available_balance ?? 0);
    const isZeroOrNegativeOrder = requiredAmountForHold <= 0;

    const itemCountry = sellerCountry;

    const fulfillmentCountry =
      isoCountryCode(
        fulfillmentMethod === 'pickup'
          ? businessInventories[0]?.business_location?.address?.country
          : address?.country
      ) ?? isoCountryCode(itemCountry);

    const payer = this.applyCheckoutPaymentPhone(trustedPayer, phoneNumber);
    
    // If recipient_id is provided, fetch the saved recipient and use it
    // Fail the order if recipient is not found (no soft-fallback after inventory reserve)
    let recipientData = orderData.recipient;
    if (orderData.recipient_id) {
      const ctx = this.hasuraUserService.resolveContext();
      const savedRecipient = await this.recipientsService.getRecipient(
        ctx,
        orderData.recipient_id
      );
      recipientData = {
        name: savedRecipient.name,
        phone: savedRecipient.phone,
        notify_whatsapp: savedRecipient.notify_whatsapp,
      };
    }
    
    const recipient = resolveOrderRecipient({
      recipient: recipientData,
      sendingToSomeoneElse: orderData.sending_to_someone_else,
      fulfillmentCountry,
      isDiaspora: railResolution.isDiaspora,
    });

    // Checked before the phone and wallet rules below, which all assume a
    // payer who is standing in the fulfillment market.
    assertDiasporaPaymentTiming({
      isDiaspora: railResolution.isDiaspora,
      paymentTiming,
    });

    // ASAP only in v1: a scheduled window cannot be combined with pay-after-confirm.
    // Same predicate as preflight `schedule_allowed=false` (wallet/zero unknown there).
    if (
      this.hasScheduledDeliveryWindow(orderData.delivery_window) &&
      resolvePayAfterConfirmReason({
        lines: itemCookedFlags,
        fulfillment: fulfillmentMethod,
        rail: railResolution.rail,
        canPayWithWallet: false,
        isZeroOrder: false,
        isDiaspora: railResolution.isDiaspora,
        locationPayAtConfirm,
      }) === 'location_flag'
    ) {
      throw new HttpException(
        {
          success: false,
          error: 'PAY_AFTER_CONFIRM_ASAP_ONLY',
          message:
            'This store asks you to pay after it confirms your order, so scheduled orders are not available. Please order for as soon as possible.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // MUST-FIX 2: Enforce momo_pay_now_delivery_enabled flag
    // Block MoMo pay_now + delivery when flag is false (default).
    // Cooked-food MoMo pay-after also stores pay_now but is not classic pay-now.
    if (
      paymentTiming === 'pay_now' &&
      fulfillmentMethod === 'delivery' &&
      railResolution.rail === 'mobile_money' &&
      !cookedFoodFulfillment &&
      // Flagged location: MoMo payment before delivery is OK even where the market
      // flag is off (locked decision). Diaspora payers are card-only (no-op).
      !(locationPayAtConfirm && !railResolution.isDiaspora)
    ) {
      const momoPayNowDeliveryEnabled =
        await this.isMarketFlagEnabled(
          'momo_pay_now_delivery_enabled',
          fulfillmentCountry
        );
      if (!momoPayNowDeliveryEnabled) {
        throw new HttpException(
          {
            success: false,
            message:
              'Pay now with mobile money is not available for delivery in this market. Please choose pay at delivery or store pickup.',
            error: 'MOMO_PAY_NOW_DELIVERY_NOT_ENABLED',
          },
          HttpStatus.BAD_REQUEST
        );
      }
    }

    // Cash is never a Mobile Money payment. Stripe deferred-payment
    // requests are rejected below as unsupported for card payment sellers.
    if (
      !isCashAtPickup &&
      !isCashAtDelivery &&
      railResolution.rail !== 'stripe' &&
      (paymentTiming === 'pay_at_delivery' ||
        paymentTiming === 'pay_at_pickup') &&
      !phoneNumber.trim()
    ) {
      throw phoneRequiredException(
        'purchase',
        acceptLanguage || user.preferred_language
      );
    }

    const provider = this.mobilePaymentsService.getProviderForCountry(itemCountry);

    if (paymentTiming === 'pay_now' && !isZeroOrNegativeOrder && availableBalance < 0) {
      throw new HttpException(
        `Account balance is negative. Please top up your account before placing orders. Current balance: ${availableBalance} ${currency}`,
        HttpStatus.FORBIDDEN
      );
    }

    // Locked decision: wallet-covered clients pay immediately from the wallet, so a
    // flagged-location order never waits for confirm when the wallet covers the total.
    // Cooked-food orders keep their existing behaviour (wallet used at confirm).
    if (
      locationPayAtConfirm &&
      !cookedFoodFulfillment &&
      !isCashAtDelivery &&
      paymentTiming !== 'pay_now' &&
      !railResolution.isDiaspora &&
      railResolution.rail === 'mobile_money' &&
      (fulfillmentMethod === 'pickup' || fulfillmentMethod === 'delivery') &&
      !isZeroOrNegativeOrder &&
      availableBalance >= requiredAmountForHold
    ) {
      paymentTiming = 'pay_now';
    }

    const canPayWithWallet =
      paymentTiming === 'pay_now' &&
      !isZeroOrNegativeOrder &&
      availableBalance >= requiredAmountForHold;

    const paymentRail = railResolution.rail;
    const useStripeRail =
      paymentTiming === 'pay_now' &&
      !canPayWithWallet &&
      !isZeroOrNegativeOrder &&
      paymentRail === 'stripe';

    if (isCashAtPickup && railResolution.isDiaspora) {
      throw new HttpException(
        {
          success: false,
          error: 'CASH_AT_PICKUP_DIASPORA_NOT_SUPPORTED',
          message:
            'Cash at Pickup is not available for diaspora orders paid from abroad.',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    if (isCashAtDelivery && railResolution.isDiaspora) {
      throw new HttpException(
        {
          success: false,
          error: 'CASH_AT_DELIVERY_DIASPORA_NOT_SUPPORTED',
          message:
            'Cash at Delivery is not available for diaspora orders paid from abroad.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    if (
      !isCashAtPickup &&
      (paymentTiming === 'pay_at_pickup' || paymentTiming === 'pay_at_delivery') &&
      paymentRail === 'stripe'
    ) {
      throw new HttpException(
        {
          success: false,
          message:
            paymentTiming === 'pay_at_pickup'
              ? 'Pay at pickup is not supported for card payment sellers. Pay online when placing your order.'
              : 'Pay at delivery is not supported for card payment sellers.',
          error:
            paymentTiming === 'pay_at_pickup'
              ? 'PAY_AT_PICKUP_STRIPE_NOT_SUPPORTED'
              : 'PAY_AT_DELIVERY_STRIPE_NOT_SUPPORTED',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const business_location_id = businessInventories[0].business_location_id;
    const delivery_address_id = address?.id ?? null;
    const subtotal = totalAmount;
    const pre_tax_total = total_amount;
    const tax_amount = 0;
    const taxCountrySource =
      this.usesDestinationTaxAddress(fulfillmentMethod) && address?.country
        ? address.country
        : businessInventories[0]?.business_location?.address?.country;
    const tax_status =
      useStripeRail &&
      this.taxCheckoutBuilder.isTaxEnabledForCountry(
        this.taxCheckoutBuilder.normalizeCountryCode(taxCountrySource)
      )
        ? 'estimated'
        : 'none';
    
    // Helper: Determine deposit rail for PAD/PAP orders using same logic everywhere
    // Must be called AFTER payment_source and payer_payment_rail are set
    const getDepositRailForPayAtTiming = (): 'mobile_money' | 'stripe' | 'wallet' => {
      if (paymentRail === 'stripe') return 'stripe';
      // For PAD/PAP, payer_payment_rail is derived from payment_source
      // payment_source = wallet for zero/negative orders, else mobile_payment
      // This ensures status decision and deposit collect use identical logic
      const payment_source: 'wallet' | 'mobile_payment' | 'credit_card' =
        canPayWithWallet || isZeroOrNegativeOrder
          ? 'wallet'
          : 'mobile_payment';
      return payment_source === 'wallet' ? 'wallet' : 'mobile_money';
    };

    const isCookedFoodPickup = isCookedFoodPickupOrder({
      fulfillmentMethod,
      itemFlags: itemCookedFlags,
    });
    if (
      !eatInRequestAllowed({
        requested: orderData.eat_in,
        fulfillmentMethod,
        itemFlags: eatInLines,
      })
    ) {
      throw new HttpException(
        {
          success: false,
          message:
            'Eat in is only available for pickup orders from a restaurant',
          error: 'EAT_IN_NOT_AVAILABLE',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    const eatIn = orderData.eat_in === true;
    const payAfterMerchantConfirm = isCashAtPickup || isCashAtDelivery
      ? false
      : resolvePayAfterConfirm({
      lines: itemCookedFlags,
      fulfillment: fulfillmentMethod,
      rail: railResolution.rail,
      canPayWithWallet,
      isZeroOrder: isZeroOrNegativeOrder,
      isDiaspora: railResolution.isDiaspora,
      locationPayAtConfirm,
    });

    // Persist prepaid timing for delivery pay-after so agents get Complete+PIN
    // (not classic PAD), even if the client still sent pay_at_delivery.
    if (payAfterMerchantConfirm) {
      paymentTiming =
        fulfillmentMethod === 'pickup' ? 'pay_at_pickup' : 'pay_now';
    }

    if (
      paymentTiming === 'pay_at_delivery' &&
      (cookedFoodFulfillment || locationPayAtConfirm) &&
      !payAfterMerchantConfirm &&
      !isCashAtDelivery
    ) {
      const anyNotEligible = businessInventories.some(
        (inv) => inv?.item?.pay_on_delivery_enabled !== true
      );
      if (anyNotEligible) {
        throw new HttpException(
          'Pay at delivery is not enabled for one or more items in this order',
          HttpStatus.BAD_REQUEST
        );
      }
    }
    
    const depositQuote = this.initialDepositQuote(
      lineContexts,
      orderData.items,
      dealsMap,
      currency,
      total_amount,
      netPricing.lines
    );
    // When a deposit is required, start in pending_payment (not pending)
    // so acceptance SLA does not start before the deposit is paid.
    const isRestaurantLocation = businessInventories.some(
      (inv: any) => inv?.business_location?.is_restaurant === true
    );
    const payAfterAgentCandidate = isPayAfterAgentAssignedCandidate({
      fulfillment: fulfillmentMethod,
      paymentTiming,
      rail: railResolution.rail,
      isDiaspora: railResolution.isDiaspora,
      canPayWithWallet,
      isZeroOrder: isZeroOrNegativeOrder,
      isCashAtDelivery,
      isCashAtPickup,
      payAfterMerchantConfirm,
      isRestaurantLocation,
      cookedFoodFulfillment,
    });
    let payAfterAgentAssigned = false;
    if (payAfterAgentCandidate) {
      const [unpaidMissCount, maxMisses] = await Promise.all([
        this.countClientPayAfterAgentUnpaidMisses(client.id),
        this.resolvePayAfterAgentMaxMisses(),
      ]);
      payAfterAgentAssigned = resolvePayAfterAgentAssigned({
        fulfillment: fulfillmentMethod,
        paymentTiming,
        rail: railResolution.rail,
        isDiaspora: railResolution.isDiaspora,
        canPayWithWallet,
        isZeroOrder: isZeroOrNegativeOrder,
        isCashAtDelivery,
        isCashAtPickup,
        payAfterMerchantConfirm,
        isRestaurantLocation,
        cookedFoodFulfillment,
        unpaidMissCount,
        maxMisses,
      });
    }

    let collectInitialDeposit = false;
    let current_status: string;
    if (
      isCashAtPickup ||
      isCashAtDelivery ||
      payAfterMerchantConfirm ||
      payAfterAgentAssigned
    ) {
      current_status = 'pending';
    } else if (paymentTiming === 'pay_at_delivery' || paymentTiming === 'pay_at_pickup') {
      const railForDepositCheck = getDepositRailForPayAtTiming();
      collectInitialDeposit = this.shouldCollectInitialDeposit({
        cookedFoodFulfillment,
        paymentTiming,
        rail: railForDepositCheck,
        depositAmount: depositQuote.depositAmount,
      });
      current_status = collectInitialDeposit ? 'pending_payment' : 'pending';
    } else {
      current_status = 'pending_payment';
    }
    
    const business_id = businessInventories[0].business_location.business_id;
    const payment_method = isCashAtPickup
      ? CASH_AT_PICKUP_PAYMENT_METHOD
      : isCashAtDelivery
        ? CASH_AT_DELIVERY_PAYMENT_METHOD
        : paymentTiming === 'pay_at_delivery'
          ? 'pay_on_delivery'
          : paymentTiming === 'pay_at_pickup'
            ? 'pay_at_pickup'
            : 'online';
    const payment_status = 'pending';
    const payment_source: 'wallet' | 'mobile_payment' | 'credit_card' | 'cash' =
      isCashAtPickup
        ? CASH_AT_PICKUP_PAYMENT_SOURCE
        : isCashAtDelivery
          ? CASH_AT_DELIVERY_PAYMENT_SOURCE
          : paymentTiming === 'pay_at_delivery' || paymentTiming === 'pay_at_pickup'
            ? 'mobile_payment'
            : canPayWithWallet || isZeroOrNegativeOrder
              ? 'wallet'
              : useStripeRail
                ? 'credit_card'
                : 'mobile_payment';
    const special_instructions = orderData.special_instructions || '';
    const estimated_delivery_time = null;
    const preferred_delivery_time = null;
    const actual_delivery_time = null;
    const assigned_agent_id = null;
    const verified_agent_delivery =
      isCashAtDelivery || !!orderData.verified_agent_delivery;
    const requires_fast_delivery =
      fulfillmentMethod === 'pickup' ? false : !!orderData.requires_fast_delivery;
    const payer_payment_rail =
      payment_source === 'cash'
        ? 'cash'
        : payment_source === 'credit_card'
          ? 'stripe'
          : payment_source === 'wallet'
            ? 'wallet'
            : 'mobile_money';
    assertOrderPurchasePhone({
      paymentSource: payment_source,
      profilePhone: user.phone_number,
      paymentPhone: phoneNumber,
      language: acceptLanguage || user.preferred_language,
    });

    // Display-only conversion for the payer; settlement stays in `currency`.
    const fxEstimate = railResolution.isDiaspora
      ? this.fxEstimateService.estimate({
          amount: total_amount,
          merchantCurrency: currency,
          payerCountry: payer.payer_country,
        })
      : null;

    // Create order with all related data in a transaction
    const createOrderMutation = `
      mutation CreateOrderWithItems(
        $clientId: uuid!,
        $businessId: uuid!,
        $businessLocationId: uuid!,
        $deliveryAddressId: uuid,
        $fulfillmentMethod: order_fulfillment_method_enum!,
        $orderNumber: String!,
        $orderItems: [order_items_insert_input!]!,
        $currency: String!,
        $subTotal: numeric!,
        $taxAmount: numeric!,
        $taxStatus: String!,
        $preTaxTotal: numeric,
        $baseDeliveryFee: numeric!,
        $perKmDeliveryFee: numeric!,
        $totalAmount: numeric!,
        $discountCodeId: uuid,
        $discountAmount: numeric,
        $currentStatus: order_status!,
        $paymentMethod: String!,
        $paymentStatus: String!,
        $paymentSource: payment_source_enum!,
        $paymentTiming: order_payment_timing_enum!,
        $reconciliationStatus: order_reconciliation_status_enum!,
        $specialInstructions: String!,
        $estimatedDeliveryTime: timestamptz,
        $preferredDeliveryTime: timestamptz,
        $actualDeliveryTime: timestamptz,
        $assignedAgentId: uuid,
        $verifiedAgentDelivery: Boolean!,
        $requiresFastDelivery: Boolean!,
        $firstOrderDeliveryFeePromo: Boolean!,
        $firstOrderBaseDeliveryDiscountAmount: numeric!,
        $deliveryFeeWaived: Boolean!,
        $recipientName: String,
        $recipientPhone: String,
        $recipientEmail: String,
        $recipientNotifyWhatsapp: Boolean!,
        $isThirdPartyRecipient: Boolean!,
        $payerName: String,
        $payerPhone: String,
        $payerEmail: String,
        $payerCountry: String,
        $payerPaymentRail: String,
        $fulfillmentCountry: String,
        $isDiasporaOrder: Boolean!,
        $presentmentCurrency: String,
        $presentmentAmount: numeric,
        $presentmentFxRate: numeric,
        $presentmentFxSource: String,
        $metaCapiContext: jsonb,
        $isCookedFoodPickup: Boolean!,
        $payAfterMerchantConfirm: Boolean!,
        $payAfterAgentAssigned: Boolean!,
        $eatIn: Boolean!,
        $serviceFee: numeric!,
        $coverageSlotKey: String,
        $pricingVersion: smallint!,
        $commissionPricingMode: String!,
        $merchantItemsSubtotal: numeric!,
        $commissionRateBps: Int!,
        $commissionAmount: numeric!,
        $commissionPromoApplied: Boolean!,
        $itemsTaxExempt: Boolean!,
        $clientChargedTotal: numeric!,
        $businessNetTotal: numeric!,
        $paymentCollectionFeeAmount: numeric,
        $paymentCollectionFeeBearer: String,
        $paymentCollectionFeeRateBps: Int,
        $merchantCashAmount: numeric
      ) {
        insert_orders_one(object: {
          client_id: $clientId,
          business_id: $businessId,
          business_location_id: $businessLocationId,
          delivery_address_id: $deliveryAddressId,
          fulfillment_method: $fulfillmentMethod,
          currency: $currency,
          order_number: $orderNumber,
          payment_method: $paymentMethod,
          payment_status: $paymentStatus,
          payment_source: $paymentSource,
          payment_timing: $paymentTiming,
          reconciliation_status: $reconciliationStatus,
          base_delivery_fee: $baseDeliveryFee,
          per_km_delivery_fee: $perKmDeliveryFee,
          subtotal: $subTotal,
          tax_amount: $taxAmount,
          service_fee: $serviceFee,
          pricing_version: $pricingVersion,
          commission_pricing_mode: $commissionPricingMode,
          merchant_items_subtotal: $merchantItemsSubtotal,
          commission_rate_bps: $commissionRateBps,
          commission_amount: $commissionAmount,
          commission_promo_applied: $commissionPromoApplied,
          items_tax_exempt: $itemsTaxExempt,
          client_charged_total: $clientChargedTotal,
          business_net_total: $businessNetTotal,
          merchant_cash_amount: $merchantCashAmount,
          payment_collection_fee_amount: $paymentCollectionFeeAmount,
          payment_collection_fee_bearer: $paymentCollectionFeeBearer,
          payment_collection_fee_rate_bps: $paymentCollectionFeeRateBps,
          tax_status: $taxStatus,
          pre_tax_total: $preTaxTotal,
          total_amount: $totalAmount,
          discount_code_id: $discountCodeId,
          discount_amount: $discountAmount,
          special_instructions: $specialInstructions,
          actual_delivery_time: $actualDeliveryTime,
          estimated_delivery_time: $estimatedDeliveryTime,
          preferred_delivery_time: $preferredDeliveryTime,
          current_status: $currentStatus,
          assigned_agent_id: $assignedAgentId,
          verified_agent_delivery: $verifiedAgentDelivery,
          requires_fast_delivery: $requiresFastDelivery,
          first_order_delivery_fee_promo: $firstOrderDeliveryFeePromo,
          first_order_base_delivery_discount_amount: $firstOrderBaseDeliveryDiscountAmount,
          delivery_fee_waived: $deliveryFeeWaived,
          recipient_name: $recipientName,
          recipient_phone: $recipientPhone,
          recipient_email: $recipientEmail,
          recipient_notify_whatsapp: $recipientNotifyWhatsapp,
          is_third_party_recipient: $isThirdPartyRecipient,
          payer_name: $payerName,
          payer_phone: $payerPhone,
          payer_email: $payerEmail,
          payer_country: $payerCountry,
          payer_payment_rail: $payerPaymentRail,
          fulfillment_country: $fulfillmentCountry,
          is_diaspora_order: $isDiasporaOrder,
          presentment_currency: $presentmentCurrency,
          presentment_amount: $presentmentAmount,
          presentment_fx_rate: $presentmentFxRate,
          presentment_fx_source: $presentmentFxSource,
          meta_capi_context: $metaCapiContext,
          is_cooked_food_pickup: $isCookedFoodPickup,
          pay_after_merchant_confirm: $payAfterMerchantConfirm,
          pay_after_agent_assigned: $payAfterAgentAssigned,
          eat_in: $eatIn,
          coverage_slot_key: $coverageSlotKey,
          order_items: {
            data: $orderItems
          }
        }) {
          id
          currency
          order_number
          payment_method
          payment_status
          payment_source
          cash_collected_at
          cash_collected_by_user_id
          payment_timing
          reconciliation_status
          base_delivery_fee
          per_km_delivery_fee
          subtotal
          tax_amount
          service_fee
          pricing_version
          merchant_items_subtotal
          item_tax_amount
          commission_tax_amount
          service_fee_tax_amount
          client_charged_total
          stripe_receipt_url
          items_tax_exempt
          business_net_total
          tax_status
          pre_tax_total
          total_amount
          discount_code_id
          discount_amount
          special_instructions
          actual_delivery_time
          created_at
          estimated_delivery_time
          preferred_delivery_time
          updated_at
          current_status
          assigned_agent_id
          business_id
          business_location_id
          client_id
          delivery_address_id
          requires_fast_delivery
          first_order_delivery_fee_promo
          first_order_base_delivery_discount_amount
          recipient_name
          recipient_phone
          recipient_email
          recipient_notify_whatsapp
          is_third_party_recipient
          payer_name
          payer_country
          payer_payment_rail
          fulfillment_country
          is_diaspora_order
          presentment_currency
          presentment_amount
          presentment_fx_rate
          presentment_fx_source
          is_cooked_food_pickup
          eat_in
          eat_in_unavailable
          table_label
          pay_after_merchant_confirm
          pay_after_agent_assigned
          payment_requested_at
          order_items {
            id
            business_inventory_id
            item_id
            item_variant_id
            variant_name
            variant_snapshot
            item_name
            quantity
            unit_price
            total_price
            is_cooked_food
          }
        }
      }
    `;

    // Prepare order items data for all items
    const orderItemsData = orderData.items.map((item: OrderItem, idx: number) => {
      const ctx = lineContexts[idx];
      const businessInventory = ctx.inventory;
      const variant = ctx.variant;
      const pricedLine = netPricing.lines[idx];
      const unitPrice = pricedLine.clientUnitPrice;
      const snapshot = this.buildVariantSnapshot(variant, unitPrice);
      const activeVariants = businessInventory.item?.item_variants ?? [];
      const choseBaseWithOptions =
        !variant && Array.isArray(activeVariants) && activeVariants.length > 0;
      return {
        business_inventory_id: ctx.stockInventoryId,
        item_id: businessInventory.item.id,
        item_name: businessInventory.item.name,
        item_description: businessInventory.item.description,
        quantity: item.quantity,
        unit_price: unitPrice,
        total_price: pricedLine.clientLineTotal,
        merchant_unit_price: pricedLine.merchantUnitPrice,
        commission_amount: pricedLine.commissionAmount,
        ...(variant && {
          item_variant_id: variant.id,
          variant_name: variant.name,
          ...(snapshot && { variant_snapshot: snapshot }),
        }),
        ...(choseBaseWithOptions && { variant_name: 'Default' }),
        is_cooked_food: lineIsCookedFood({
          is_cooked_food: businessInventory.item?.is_cooked_food,
          item_sub_category: businessInventory.item?.item_sub_category,
        }),
        ...this.orderItemDepositSnapshot(collectInitialDeposit, depositQuote.lines[idx]),
        stripe_tax_code_id: stripeTaxCodeForOrderLine(
          businessInventory.item.stripe_tax_code_id,
          lineIsCookedFood({
            is_cooked_food: businessInventory.item?.is_cooked_food,
            item_sub_category: businessInventory.item?.item_sub_category,
          }),
          {
            categoryName: businessInventory.item?.item_sub_category?.item_category?.name,
            subCategoryName: businessInventory.item?.item_sub_category?.name,
            itemName: businessInventory.item?.name,
          }
        ),
      };
    });

    const claimedNegotiatedHoldIds: string[] = [];
    if (appliedNegotiatedHoldIds.length > 0 && this.itemPriceNegotiationsService) {
      for (const holdId of Array.from(new Set(appliedNegotiatedHoldIds))) {
        const claimed = await this.itemPriceNegotiationsService.claimNegotiatedPriceHold(holdId);
        if (!claimed) {
          for (const prevId of claimedNegotiatedHoldIds) {
            await this.itemPriceNegotiationsService.releaseNegotiatedPriceHold(prevId).catch(() => undefined);
          }
          throw new HttpException(
            {
              success: false,
              error: 'NEGOTIATED_PRICE_EXPIRED_OR_USED',
              message:
                'Your negotiated price is no longer available. Please review the updated price and try again.',
            },
            HttpStatus.CONFLICT
          );
        }
        claimedNegotiatedHoldIds.push(holdId);
      }
    }

    // Create the order
    let orderResult: any;
    try {
      orderResult = await this.hasuraSystemService.executeMutation(
      createOrderMutation,
      {
        clientId: client.id,
        businessId: business_id,
        businessLocationId: business_location_id,
        deliveryAddressId: delivery_address_id,
        fulfillmentMethod: fulfillmentMethod,
        orderNumber: orderNumber,
        orderItems: orderItemsData,
        currency: currency,
        subTotal: subtotal,
        taxAmount: tax_amount,
        serviceFee: serviceFee,
        pricingVersion: PRICING_VERSION_NET,
        commissionPricingMode: netPricing.commissionPricingMode,
        merchantItemsSubtotal: netPricing.merchantItemsSubtotal,
        commissionRateBps: netPricing.commissionRateBps,
        commissionAmount: netPricing.commissionAmount,
        commissionPromoApplied: netPricing.promoApplied,
        // Business profile 'Tax exempt', frozen on the order at checkout like the commission.
        itemsTaxExempt,
        // Tax (Canada) is added when the PaymentIntent's Stripe Tax calculation runs.
        clientChargedTotal: total_amount,
        businessNetTotal: Math.max(
          0,
          Number(
            (
              businessNetTotal(netPricing.merchantItemsSubtotal, 0, currency) -
              merchantCollectionFee
            ).toFixed(2)
          )
        ),
        paymentCollectionFeeAmount: orderCollectionFee?.feeAmount ?? null,
        paymentCollectionFeeBearer: orderCollectionFee?.bearer ?? null,
        paymentCollectionFeeRateBps: orderCollectionFee?.rateBps ?? null,
        merchantCashAmount: isCashAtDelivery ? Math.max(0, Number(netPricing.merchantItemsSubtotal) || 0) : null,
        taxStatus: tax_status,
        preTaxTotal: pre_tax_total,
        baseDeliveryFee: deliveryFeeInfo.baseDeliveryFee,
        perKmDeliveryFee: deliveryFeeInfo.perKmDeliveryFee,
        totalAmount: total_amount,
        discountCodeId: discountCodeId,
        discountAmount: discountAmount,
        currentStatus: current_status,
        paymentMethod: payment_method,
        paymentStatus: payment_status,
        paymentSource: payment_source,
        paymentTiming: paymentTiming,
        reconciliationStatus: 'none',
        specialInstructions: special_instructions,
        estimatedDeliveryTime: estimated_delivery_time,
        preferredDeliveryTime: preferred_delivery_time,
        actualDeliveryTime: actual_delivery_time,
        assignedAgentId: assigned_agent_id,
        verifiedAgentDelivery: verified_agent_delivery,
        requiresFastDelivery: requires_fast_delivery,
        firstOrderDeliveryFeePromo: deliveryFeeInfo.firstOrderDeliveryFeePromo,
        firstOrderBaseDeliveryDiscountAmount:
          deliveryFeeInfo.firstOrderBaseDeliveryDiscountAmount,
        deliveryFeeWaived: deliveryFeeInfo.deliveryFeeWaived === true,
        recipientName: recipient.recipient_name,
        recipientPhone: recipient.recipient_phone,
        recipientEmail: recipient.recipient_email,
        recipientNotifyWhatsapp: recipient.recipient_notify_whatsapp,
        isThirdPartyRecipient: recipient.is_third_party_recipient,
        payerName: payer.payer_name,
        payerPhone: payer.payer_phone,
        payerEmail: payer.payer_email,
        payerCountry: payer.payer_country,
        payerPaymentRail: payer_payment_rail,
        fulfillmentCountry: fulfillmentCountry,
        isDiasporaOrder: railResolution.isDiaspora,
        presentmentCurrency: fxEstimate?.currency ?? null,
        presentmentAmount: fxEstimate?.amount ?? null,
        presentmentFxRate: fxEstimate?.rate ?? null,
        presentmentFxSource: fxEstimate?.source ?? null,
        metaCapiContext: buildOrderMetaCapiContext({
          fbc: orderData.fbc,
          fbp: orderData.fbp,
          clientIpAddress: orderData.clientIpAddress,
          clientUserAgent: orderData.clientUserAgent,
          actionSource: orderData.metaActionSource,
          eventSourceUrl: orderData.eventSourceUrl,
        }),
        isCookedFoodPickup,
        payAfterMerchantConfirm,
        payAfterAgentAssigned,
        eatIn,
        coverageSlotKey,
      }
    );

    } catch (createErr) {
      if (claimedNegotiatedHoldIds.length > 0 && this.itemPriceNegotiationsService) {
        for (const holdId of claimedNegotiatedHoldIds) {
          await this.itemPriceNegotiationsService.releaseNegotiatedPriceHold(holdId).catch(() => undefined);
        }
      }
      throw createErr;
    }

    const order = orderResult.insert_orders_one;
    if (claimedNegotiatedHoldIds.length > 0 && this.itemPriceNegotiationsService) {
      await Promise.all(
        claimedNegotiatedHoldIds.map((holdId) =>
          this.itemPriceNegotiationsService!
            .attachOrderToNegotiatedPriceHold(holdId, order.id)
            .catch(() => undefined)
        )
      );
    }

    if (plannedCreditAllocations.length && this.purchaseCreditsService) {
      try {
        await this.purchaseCreditsService.commit(order.id, plannedCreditAllocations);
      } catch (error: any) {
        await this.compensateUnpaidCreate(order.id, 'Create failed: purchase credit commit', {
          allowPendingUnpaid: true,
        });
        throw error;
      }
    }

    try {
      await this.updateReservedQuantities(orderItemsData, 'increment');
    } catch (error: any) {
      await this.compensateUnpaidCreate(
        order.id,
        'Create failed: inventory reservation error',
        { releaseInventory: false, allowPendingUnpaid: true }
      );
      throw error;
    }

    await writeOrderStatusHistory(this.hasuraSystemService, {
      orderId: order.id,
      status: current_status,
      notes:
        current_status === 'pending_payment'
          ? 'Order created, awaiting payment'
          : 'Order created',
      changedByType: 'client',
      changedByUserId: user.id,
    });

    // Create delivery/pickup window before acceptance SLA so future orders defer correctly
    let deliveryWindow = null;
    if (orderData.delivery_window) {
      try {
        deliveryWindow = await this.deliveryWindowsService.createDeliveryWindow(
          {
            order_id: order.id,
            slot_id: orderData.delivery_window.slot_id,
            preferred_date: orderData.delivery_window.preferred_date,
            special_instructions:
              orderData.delivery_window.special_instructions ||
              orderData.special_instructions ||
              '',
          }
        );
      } catch (error) {
        this.logger.error('Failed to create delivery window:', safeErrorMessage(error));
        if (coverageSlotKey) {
          // QA #605 N2: this order was admitted only through dedicated coverage of
          // this window. Without the window row it must not exist (AC-E1), so the
          // create fails and the unpaid order is compensated.
          await this.compensateUnpaidCreate(order.id, 'Create failed: dedicated coverage window', {
            allowPendingUnpaid: true,
          });
          throw new HttpException(
            {
              success: false,
              code: 'dedicated_window_failed',
              error: 'We could not save your delivery time. Please try again.',
            },
            HttpStatus.SERVICE_UNAVAILABLE
          );
        }
        await this.markOrderTimingScheduled(order.id);
      }
    }
    // #594 PR 6 (AC-A8): day-of reminder to the slot's dedicated agents (never throws).
    if (coverageSlotKey && deliveryWindow) {
      void this.dedicatedSlotReminder?.scheduleForOrder(order.id);
    }

    if (current_status === 'pending') {
      try {
        await this.orderAcceptanceService.startAcceptanceSla(order.id);
      } catch (error: any) {
        this.logger.warn(
          `Failed to start acceptance SLA for ${order.id}: ${error?.message}`
        );
      }
      if (coverageSlotKey && deliveryWindow) {
        void this.remindBusinessToConfirmCoveredOrder(order.id);
      }
    }

    // Analytics: every payment rail, after the order and inventory are persisted
    // and before payment starts, so this precedes order_paid / payment_failed.
    try {
      if (this.posthog?.isEnabled()) {
        this.posthog.capture({
          distinctId: user.id,
          event: 'order_created',
          properties: {
            orderId: order.id,
            business_id,
            value: Number(total_amount) || 0,
            currency,
            country_code: payer.payer_country ?? fulfillmentCountry ?? null,
            fulfillment_country: fulfillmentCountry ?? null,
            num_items: orderItemsData.reduce(
              (sum: number, item: { quantity: number }) =>
                sum + (Number(item.quantity) || 0),
              0
            ),
            payment_rail: isCashAtPickup
              ? 'cash_at_pickup'
              : payer_payment_rail,
            payment_method,
            payment_source,
            payment_timing: paymentTiming,
            payment_status,
            fulfillment_method: fulfillmentMethod,
            order_status: current_status,
            is_cooked_food_pickup: Boolean(isCookedFoodPickup),
            action_source: orderData.metaActionSource ?? null,
          },
        });
      }
    } catch {
      this.logger.warn('PostHog order creation tracking failed');
    }

    // Send order.created message to SQS queue for all creates EXCEPT MoMo deposit-required
    // MoMo deposit-required orders get this message after deposit SUCCESS in finalizeDepositAfterCallback
    // (Stripe, pay_now, wallet, non-XAF PAD/pickup all send immediately)
    const isMomoDepositRequiredCreate =
      (paymentTiming === 'pay_at_delivery' || paymentTiming === 'pay_at_pickup') &&
      current_status === 'pending_payment';
    
    if (!isMomoDepositRequiredCreate) {
      try {
        await this.orderQueueService.sendOrderCreatedMessage(order.id);
      } catch (error) {
        // Log but don't throw - order creation should succeed
        this.logger.error(
          `Failed to send order.created message to SQS for order ${order.id}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }

    if (collectInitialDeposit) {
      // MoMo reservation deposit for opted-in items on pay_at_delivery/pickup
      try {
        const depositCalc = depositQuote;

          // Long reference is stored on the row and sent to the provider.
          // MyPVit shortens internally (≤15 chars); FedaPay/Freemopay keep it so
          // webhook live-recheck matches custom_metadata.externalId.
          const depositLongReference = `${order.order_number}-DEP-${Date.now()}`;

          const depositPaymentRequest = {
            amount: depositCalc.depositAmount,
            currency,
            description: `Deposit for order ${order.order_number}`,
            customerPhone: phoneNumber,
            itemCountry: itemCountry ?? undefined,
            transactionType: 'PAYMENT' as const,
          };

          const depositResult = await this.mobilePaymentsService.initiatePayment(
            depositPaymentRequest,
            depositLongReference,
            user.id
          );

          if (!depositResult.success) {
            // Deposit collection failed - compensate and throw
            await this.compensateUnpaidCreate(
              order.id,
              'Create failed: deposit collection initiation error',
              { allowPendingUnpaid: true }
            );
            throw new HttpException(
              {
                success: false,
                message: depositResult.message || 'Failed to initiate deposit payment',
                error: 'DEPOSIT_INITIATION_FAILED',
              },
              HttpStatus.BAD_REQUEST
            );
          }

          // Create mobile_payment_transaction for deposit (long reference in DB)
          const depositTransaction =
            await this.mobilePaymentsDatabaseService.createTransaction({
              reference: depositLongReference,
              amount: depositCalc.depositAmount,
              currency,
              description: `Deposit for order ${order.order_number}`,
              provider: await provider,
              payment_method: 'mobile_money',
              customer_phone: phoneNumber,
              account_id: account.id,
              transaction_type: 'PAYMENT',
              payment_entity: 'order_deposit',
              entity_id: order.order_number,
              transaction_id: depositResult.transactionId,
            });
          
          // G2: Schedule mock callback AFTER persisting the transaction_id
          if (depositResult.transactionId?.startsWith('mock-')) {
            await this.mobilePaymentsService.scheduleMockCallback(
              depositResult.transactionId,
              depositLongReference
            );
          }

          // Update order with deposit info (keep status pending_payment until callback)
          const updateDepositMutation = `
            mutation UpdateOrderDeposit(
              $orderId: uuid!,
              $depositAmount: numeric!,
              $depositMinimumApplied: Boolean!,
              $depositMobilePaymentTransactionId: uuid!,
              $currentStatus: order_status!
            ) {
              update_orders_by_pk(
                pk_columns: { id: $orderId }
                _set: {
                  deposit_amount: $depositAmount
                  deposit_minimum_applied: $depositMinimumApplied
                  deposit_mobile_payment_transaction_id: $depositMobilePaymentTransactionId
                  deposit_status: "pending"
                  current_status: $currentStatus
                }
              ) {
                id
              }
            }
          `;

          await this.hasuraSystemService.executeMutation(updateDepositMutation, {
            orderId: order.id,
            depositAmount: depositCalc.depositAmount,
            depositMinimumApplied: depositCalc.minimumApplied,
            depositMobilePaymentTransactionId: depositTransaction.id,
            currentStatus: 'pending_payment',
          });

          // Schedule deposit timeout (order waits for deposit callback)
          try {
            await this.waitAndExecuteScheduleService.schedulePaymentTimeout(
              'order.created',
              { order_id: order.id, transaction_id: depositTransaction.id }
            );
          } catch (scheduleError) {
            this.logger.error(
              `Failed to schedule deposit timeout for order ${order.id}: ${
                scheduleError instanceof Error
                  ? scheduleError.message
                  : String(scheduleError)
              }`
            );
          }

          return {
            ...order,
            current_status: 'pending_payment',
            total_amount: total_amount,
            deposit_amount: depositCalc.depositAmount,
            deposit_minimum_applied: depositCalc.minimumApplied,
            deposit_status: 'pending',
            amount_due: depositCalc.amountDue,
            delivery_window: deliveryWindow,
            payment_source: 'mobile_money' as const,
            payment_rail: 'mobile_money' as const,
            payment_transaction: {
              success: true,
              transaction_id: depositResult.transactionId,
              message: `Awaiting deposit payment of ${depositCalc.depositAmount} ${currency}`,
              mode: 'mobile_money' as const,
            },
            database_transaction: {
              id: depositTransaction.id,
              reference: depositLongReference,
              status: 'pending',
            },
          };
        } catch (error: any) {
          this.logger.error(
            `Deposit collection failed for order ${order.order_number}:`,
            safeErrorMessage(error)
          );
          this.capturePaymentInitiationFailure(user.id, order.id, {
            business_id,
            value: Number(total_amount) || 0,
            currency,
            country_code: payer.payer_country ?? fulfillmentCountry ?? null,
            payment_rail: 'mobile_money',
            payment_kind: 'deposit',
          });
          await this.compensateUnpaidCreate(
            order.id,
            'Create failed: deposit collection error',
            { allowPendingUnpaid: true }
          );
          throw error;
      }
    }

    if (
      isCashAtPickup ||
      isCashAtDelivery ||
      (!payAfterMerchantConfirm &&
        !cookedFoodFulfillment &&
        (paymentTiming === 'pay_at_delivery' ||
          paymentTiming === 'pay_at_pickup'))
    ) {
    // No deposit required — proceed with normal deferred payment
      // Deferred-payment orders are not finalized at placement time, but we still want the
      // "order placed" notifications to go out immediately.
      try {
        const notificationsEnabled =
          this.configService.get('notification').orderStatusChangeEnabled;
        if (notificationsEnabled) {
          const orderWithDetails = await this.requireOrderDetailsByNumber(
            order.order_number
          );
          const notifyAddress = resolveOrderNotificationAddress(orderWithDetails);
          if (
            orderWithDetails?.business_location?.business?.name &&
            orderWithDetails?.business_location?.business?.user?.email &&
            notifyAddress
          ) {
            const businessId =
              orderWithDetails.business_id ||
              orderWithDetails.business_location?.business?.id ||
              orderWithDetails.business?.id;
            const acceptanceNotify = await this.resolveAcceptanceNotifyFields(
              businessId,
              (orderWithDetails as any).acceptance_state,
              (orderWithDetails as any).acceptance_activates_at
            );

            const notificationData: NotificationData = {
              orderId: orderWithDetails.id,
              clientId: orderWithDetails.client?.id,
              clientUserId: orderWithDetails.client?.user?.id ?? undefined,
              businessUserId:
                orderWithDetails.business_location?.business?.user?.id ??
                orderWithDetails.business?.user_id ??
                undefined,
              orderNumber: orderWithDetails.order_number,
              clientName: `${orderWithDetails.client?.user?.first_name || ''} ${
                orderWithDetails.client?.user?.last_name || ''
              }`.trim(),
              clientEmail: orderWithDetails.client?.user?.email,
              clientPreferredLanguage: (
                orderWithDetails.client?.user as { preferred_language?: string }
              )?.preferred_language,
              businessName: orderWithDetails.business_location.business.name,
              businessLocationName: orderWithDetails.business_location?.name || undefined,
              businessEmail: orderWithDetails.business_location.business.user.email,
              businessPreferredLanguage: (
                orderWithDetails.business_location.business.user as {
                  preferred_language?: string;
                }
              )?.preferred_language,
              businessVerified:
                orderWithDetails.business_location.business.is_verified || false,
              agentPreferredLanguage: (
                orderWithDetails.assigned_agent?.user as {
                  preferred_language?: string;
                }
              )?.preferred_language,
              orderStatus: 'pending',
              orderItems:
                orderWithDetails.order_items?.map((item: any) => ({
                  name: item.item_name || 'Unknown Item',
                  quantity: item.quantity || 0,
                  unitPrice: item.unit_price || 0,
                  totalPrice: item.total_price || 0,
                  merchantUnitPrice: item.merchant_unit_price != null ? Number(item.merchant_unit_price) : null,
                })) || [],
              subtotal: orderWithDetails.subtotal || 0,
              deliveryFee:
                (orderWithDetails.base_delivery_fee || 0) +
                (orderWithDetails.per_km_delivery_fee || 0),
              fastDeliveryFee: orderWithDetails.per_km_delivery_fee || 0,
              taxAmount: orderWithDetails.tax_amount || 0,
              serviceFee: Number(orderWithDetails.service_fee) || 0,
              pricingVersion: Number((orderWithDetails as any).pricing_version) || 1,
              merchantItemsSubtotal: (orderWithDetails as any).merchant_items_subtotal != null ? Number((orderWithDetails as any).merchant_items_subtotal) : null,
              itemTaxAmount: (orderWithDetails as any).item_tax_amount != null ? Number((orderWithDetails as any).item_tax_amount) : null,
              totalAmount: orderWithDetails.total_amount || 0,
              currency: orderWithDetails.currency || 'USD',
              deliveryAddress: this.formatAddress(notifyAddress as Addresses),
              clientTotals: clientOrderTotals(orderWithDetails as any),
              estimatedDeliveryTime:
                orderWithDetails.estimated_delivery_time || undefined,
              specialInstructions: orderWithDetails.special_instructions || undefined,
              fulfillmentMethod:
                (orderWithDetails as any).fulfillment_method || undefined,
              fulfillmentTiming:
                (orderWithDetails as any).fulfillment_timing || undefined,
              ...acceptanceNotify,
            };

            await this.notificationsService.sendOrderCreatedNotifications(
              notificationData
            );
          }
        }
      } catch (error) {
        this.logger.error(
          `Failed to send deferred-payment order creation notifications: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      return {
        ...order,
        total_amount: total_amount,
        delivery_window: deliveryWindow,
        payment_transaction: {
          success: true,
          transaction_id: null,
          message: isCashAtPickup
            ? 'Cash at Pickup selected'
            : paymentTiming === 'pay_at_pickup'
              ? 'Pay at pickup selected'
              : 'Pay at delivery selected',
          mode: isCashAtPickup
            ? ('cash_at_pickup' as const)
            : paymentTiming === 'pay_at_pickup'
              ? ('pay_at_pickup' as const)
              : ('pay_at_delivery' as const),
        },
        database_transaction: null,
      };
    }

    if (useStripeRail) {
      try {
        const sellerCountry =
          await this.paymentRoutingService.getBusinessCountryCode(business_id);
        const captureMethod =
          this.stripeCaptureService.resolveCaptureMethodForOrderEntity(
            sellerCountry ?? undefined,
            fulfillmentMethod
          );

        const taxCheckoutParams = this.buildStripeTaxCheckoutParams({
          currency,
          commissionAmount: netPricing.commissionAmount,
          itemsTaxExempt,
          orderItemsData,
          deliveryFee: deliveryFeeInfo.deliveryFee,
          discountAmount: discountAmount ?? 0,
          serviceFee,
          deliveryAddress: this.usesDestinationTaxAddress(fulfillmentMethod)
            ? address ?? null
            : null,
          businessLocationAddress:
            businessInventories[0]?.business_location?.address ?? null,
          fulfillmentMethod,
        });

        const customerDisplayName =
          `${user.first_name || ''} ${user.last_name || ''}`.trim() ||
          undefined;

        if (orderData.stripe_payment_method === 'payment_sheet') {
          const paymentIntent = await this.createStripeOrderPaymentIntent({
            orderNumber,
            orderId: order.id,
            amount: total_amount,
            currency,
            accountId: account.id,
            customerEmail: user.email ?? undefined,
            captureMethod,
            taxCheckoutParams,
          });
          await this.schedulePendingPaymentTimeout(order.id);
          return {
            ...this.enrichOrderTaxClientFields(order, tax_status, pre_tax_total),
            total_amount: pre_tax_total,
            delivery_window: deliveryWindow,
            payment_rail: 'stripe' as const,
            payment_intent_client_secret: paymentIntent.clientSecret,
            payment_reference: paymentIntent.reference,
            payment_transaction: {
              success: true,
              transaction_id: paymentIntent.transactionId,
              message: 'Awaiting Stripe payment',
              mode: 'stripe' as const,
            },
            database_transaction: null,
          };
        }

        const checkout = await this.createStripeOrderCheckout({
          orderNumber,
          orderId: order.id,
          amount: total_amount,
          currency,
          accountId: account.id,
          customerEmail: user.email ?? undefined,
          captureMethod,
          taxCheckoutParams,
          shippingName: customerDisplayName,
          fulfillmentMethod,
          preferredLanguage: user.preferred_language,
        });
        await this.schedulePendingPaymentTimeout(order.id);
        return {
          ...this.enrichOrderTaxClientFields(order, tax_status, pre_tax_total),
          total_amount: pre_tax_total,
          delivery_window: deliveryWindow,
          payment_rail: 'stripe' as const,
          checkout_url: checkout.paymentUrl,
          payment_reference: checkout.reference,
          payment_transaction: {
            success: true,
            transaction_id: checkout.transactionId,
            message: 'Awaiting Stripe payment',
            mode: 'stripe' as const,
          },
          database_transaction: null,
        };
      } catch (error: any) {
        this.capturePaymentInitiationFailure(user.id, order.id, {
          business_id,
          value: Number(total_amount) || 0,
          currency,
          country_code: payer.payer_country ?? fulfillmentCountry ?? null,
          payment_rail: 'stripe',
          payment_kind: 'order',
        });
        await this.compensateUnpaidCreate(
          order.id,
          'Create failed: Stripe payment initiation error'
        );
        throw error;
      }
    }

    if (payAfterMerchantConfirm) {
      return this.finishPayAfterMerchantConfirmCreate(
        order,
        total_amount,
        deliveryWindow
      );
    }

    if (payAfterAgentAssigned) {
      return this.finishPayAfterAgentAssignedCreate(
        order,
        total_amount,
        deliveryWindow
      );
    }

    if (
      paymentTiming === 'pay_now' &&
      !canPayWithWallet &&
      !isZeroOrNegativeOrder
    ) {
      try {
        const { transaction, paymentTransaction } =
          await this.initiateMomoForCreatedOrder({
            orderNumber,
            totalAmount: total_amount,
            currency,
          accountId: account.id,
          phoneNumber,
          provider: await provider,
          userEmail: user.email ?? undefined,
            itemCountry: itemCountry ?? undefined,
            userId: user.id,
          });

        try {
          await this.waitAndExecuteScheduleService.schedulePaymentTimeout(
            'order.created',
            { order_id: order.id, transaction_id: transaction.id }
          );
        } catch (scheduleError) {
          this.logger.error(
            `Failed to schedule payment timeout for order ${order.id}: ${
              scheduleError instanceof Error
                ? scheduleError.message
                : String(scheduleError)
            }`
          );
        }

        return {
          ...order,
          total_amount: total_amount,
          delivery_window: deliveryWindow,
          payment_source: 'mobile_money' as const,
          payment_rail: 'mobile_money' as const,
          payment_transaction: {
            success: paymentTransaction.success,
            transaction_id: paymentTransaction.transactionId,
            message: paymentTransaction.message,
            mode: 'mobile_money' as const,
          },
          database_transaction: {
            id: transaction.id,
            reference: transaction.reference,
            status: transaction.status,
          },
        };
      } catch (error: any) {
        this.capturePaymentInitiationFailure(user.id, order.id, {
          business_id,
          value: Number(total_amount) || 0,
          currency,
          country_code: payer.payer_country ?? fulfillmentCountry ?? null,
          payment_rail: 'mobile_money',
          payment_kind: 'order',
        });
        await this.compensateUnpaidCreate(
          order.id,
          'Create failed: mobile money payment initiation error'
        );
        throw error;
      }
    }

    // Wallet-funded or zero-amount only — never hold for unpaid MoMo pay-after.
    if (!canPayWithWallet && !isZeroOrNegativeOrder) {
      await this.compensateUnpaidCreate(
        order.id,
        'Create failed: no payment path resolved'
      );
      throw new HttpException(
        {
          success: false,
          message: 'Unable to determine payment path for this order',
          error: 'PAYMENT_PATH_UNRESOLVED',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    try {
      const orderWithDetails = await this.requireOrderDetailsByNumber(
        order.order_number
      );
      await this.finalizeClientOrderPayment(orderWithDetails, account.id);

      const finalizedOrder = await this.requireOrderDetailsByNumber(
        order.order_number
      );

      return {
        ...finalizedOrder,
        total_amount: total_amount,
        delivery_window: deliveryWindow,
        payment_transaction: {
          success: true,
          transaction_id: null,
          message: 'Paid from Rendasua account',
          mode: finalizedOrder.payment_source as 'wallet' | 'mobile_money',
        },
        database_transaction: null,
      };
    } catch (error: any) {
      this.capturePaymentInitiationFailure(user.id, order.id, {
        business_id,
        value: Number(total_amount) || 0,
        currency,
        country_code: payer.payer_country ?? fulfillmentCountry ?? null,
        payment_rail: 'wallet',
        payment_kind: 'order',
      });
      await this.compensateUnpaidCreate(
        order.id,
        'Create failed: wallet payment finalization error'
      );
      throw error;
    }
  }

  /**
   * Cooked-food MoMo: leave unpaid with no wallet hold until merchant confirm
   * triggers the full-amount payment request.
   */
  private async finishPayAfterMerchantConfirmCreate(
    order: { id: string; order_number: string },
    totalAmount: number,
    deliveryWindow: unknown
  ) {
    try {
      const orderWithDetails = await this.requireOrderDetailsByNumber(
        order.order_number
      );
      await this.sendOrderPlacedNotifications(orderWithDetails, 'pending');
    } catch (error: any) {
      this.logger.error(
        `Failed to send pay-after create notifications for ${order.order_number}: ${error?.message}`
      );
    }
    return {
      ...order,
      total_amount: totalAmount,
      delivery_window: deliveryWindow,
      payment_source: 'mobile_money' as const,
      payment_rail: 'mobile_money' as const,
      // Clients navigate on this resolved flag, not on a possibly stale preflight.
      pay_after_merchant_confirm: true,
      payment_transaction: {
        success: true,
        transaction_id: null,
        message: 'Awaiting merchant confirmation before payment',
        mode: 'mobile_money' as const,
      },
      database_transaction: null,
    };
  }

  /**
   * Non-restaurant MoMo Pay Now + Delivery: leave unpaid with no wallet hold
   * until merchant marks READY and a delivery agent explicitly accepts.
   */
  private async finishPayAfterAgentAssignedCreate(
    order: { id: string; order_number: string },
    totalAmount: number,
    deliveryWindow: unknown
  ) {
    try {
      const orderWithDetails = await this.requireOrderDetailsByNumber(
        order.order_number
      );
      await this.sendOrderPlacedNotifications(orderWithDetails, 'pending');
    } catch (error: any) {
      this.logger.error(
        `Failed to send pay-after-agent-assigned create notifications for ${order.order_number}: ${error?.message}`
      );
    }
    return {
      ...order,
      total_amount: totalAmount,
      delivery_window: deliveryWindow,
      payment_source: 'mobile_money' as const,
      payment_rail: 'mobile_money' as const,
      pay_after_agent_assigned: true,
      payment_transaction: {
        success: true,
        transaction_id: null,
        message:
          'Awaiting merchant preparation and delivery agent assignment before payment',
        mode: 'mobile_money' as const,
      },
      database_transaction: null,
    };
  }

  private async countClientPayAfterAgentUnpaidMisses(
    clientId: string
  ): Promise<number> {
    try {
      const data = await this.hasuraSystemService.executeQuery<{
        orders_aggregate?: { aggregate?: { count?: number | null } | null } | null;
      }>(
        `query CountClientPayAfterAgentMisses($clientId: uuid!) {
          orders_aggregate(
            where: {
              client_id: { _eq: $clientId }
              pay_after_agent_assigned: { _eq: true }
              current_status: { _eq: cancelled }
              cancellation_reason_id: { _eq: 20 }
            }
          ) {
            aggregate { count }
          }
        }`,
        { clientId }
      );
      return Number(data?.orders_aggregate?.aggregate?.count ?? 0);
    } catch (error: any) {
      this.logger.warn(
        `Failed to count pay-after-agent misses for client ${clientId}: ${error?.message}`
      );
      return 0;
    }
  }

  private async resolvePayAfterAgentMaxMisses(): Promise<number> {
    try {
      const data = await this.hasuraSystemService.executeQuery<{
        application_configurations?: Array<{ number_value?: number | null }>;
      }>(
        `query PayAfterAgentMaxMisses($key: String!) {
          application_configurations(
            where: {
              config_key: { _eq: $key }
              country_code: { _is_null: true }
              status: { _eq: "active" }
            }
            limit: 1
          ) { number_value }
        }`,
        { key: PAY_AFTER_AGENT_MAX_MISSES_KEY }
      );
      const val = Number(data?.application_configurations?.[0]?.number_value);
      if (Number.isFinite(val) && val > 0) return Math.floor(val);
    } catch (error: any) {
      this.logger.warn(
        `Failed to load ${PAY_AFTER_AGENT_MAX_MISSES_KEY}: ${error?.message}`
      );
    }
    return DEFAULT_PAY_AFTER_AGENT_MAX_MISSES;
  }

  private async resolvePayAfterAgentWindowMinutes(): Promise<number> {
    try {
      const data = await this.hasuraSystemService.executeQuery<{
        application_configurations?: Array<{ number_value?: number | null }>;
      }>(
        `query PayAfterAgentWindowMinutes($key: String!) {
          application_configurations(
            where: {
              config_key: { _eq: $key }
              country_code: { _is_null: true }
              status: { _eq: "active" }
            }
            limit: 1
          ) { number_value }
        }`,
        { key: PAY_AFTER_AGENT_WINDOW_MINUTES_KEY }
      );
      const val = Number(data?.application_configurations?.[0]?.number_value);
      if (Number.isFinite(val) && val > 0) return Math.floor(val);
    } catch (error: any) {
      this.logger.warn(
        `Failed to load ${PAY_AFTER_AGENT_WINDOW_MINUTES_KEY}: ${error?.message}`
      );
    }
    return DEFAULT_PAY_AFTER_AGENT_WINDOW_MINUTES;
  }

  private async schedulePendingPaymentTimeout(orderId: string): Promise<void> {
    try {
      await this.waitAndExecuteScheduleService.schedulePaymentTimeout(
        'order.pending_payment_timeout',
        { order_id: orderId }
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to schedule pending_payment timeout for order ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  private async compensateUnpaidCreate(
    orderId: string,
    notes: string,
    options?: { releaseInventory?: boolean; allowPendingUnpaid?: boolean }
  ): Promise<void> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      return;
    }
    const paymentStatus = String((order as any).payment_status || '').toLowerCase();
    if (!this.canCompensateUnpaidCreate(order, paymentStatus, options)) {
      this.logger.warn(
        `Skipping create compensation for ${order.order_number}: status=${order.current_status} payment_status=${paymentStatus}`
      );
      return;
    }

    try {
      await this.purchaseCreditsService?.restore(orderId);
    } catch (error: any) {
      this.logger.warn(
        `Purchase credit restore during create compensation failed for ${orderId}: ${error?.message}`
      );
    }
    try {
      await this.releaseWalletHoldsForPendingPaymentOrder(orderId);
    } catch (error: any) {
      this.logger.error(
        `create_compensation_release_failed orderId=${orderId}: ${error?.message}`
      );
    }
    try {
      await this.orderCleanupService.cancelUnpaidPendingPaymentAsSystem(
        orderId,
        notes,
        {
          allowPendingUnpaid: options?.allowPendingUnpaid === true,
          releaseInventory: options?.releaseInventory !== false,
        }
      );
    } catch (error: any) {
      this.logger.error(
        `System cancel during create compensation failed for ${orderId}: ${error?.message}`
      );
    }
  }

  private canCompensateUnpaidCreate(
    order: { current_status: string },
    paymentStatus: string,
    options?: { allowPendingUnpaid?: boolean }
  ): boolean {
    if (paymentStatus === 'paid') {
      return false;
    }
    if (order.current_status === 'pending_payment') {
      return true;
    }
    return (
      options?.allowPendingUnpaid === true && order.current_status === 'pending'
    );
  }

  private async releaseWalletHoldsForPendingPaymentOrder(
    orderId: string
  ): Promise<void> {
    const order = await this.getOrderDetails(orderId);
    if (!order?.client?.user_id) return;
    const paymentStatus = String((order as any).payment_status || '').toLowerCase();
    if (order.current_status !== 'pending_payment' || paymentStatus === 'paid') {
      return;
    }

    const orderHold = await this.getOrCreateOrderHold(orderId);
    const clientHold = Number(orderHold.client_hold_amount || 0);
    const deliveryFees = Number(orderHold.delivery_fees || 0);
    if (clientHold <= 0 && deliveryFees <= 0) return;

    const clientAccount = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    if (!clientAccount) return;

    // QA B1: the order_holds row is written *before* the ledger hold lands, and a failed
    // creation (e.g. the second of two parallel wallet pay-now orders) records a hold
    // amount for a hold that was never placed. Releasing the full amount pulls from the
    // shared withheld pool, which backs the client's other orders. Release only what the
    // ledger still holds for THIS order, and nothing when that is zero.
    const releasable = await this.releasableHoldForOrder(
      clientAccount.id,
      orderId,
      clientHold + deliveryFees
    );
    if (releasable > 0) {
      const result = await this.accountsService.registerTransaction({
        accountId: clientAccount.id,
        amount: releasable,
        transactionType: 'release',
        memo: `Hold released for order ${order.order_number} (create compensation)`,
        referenceId: orderId,
        idempotencyKey: this.unpaidHoldReleaseKey(orderId),
      });
      const stillHeld = result?.success
        ? 0
        : await this.netHoldAmountForOrder(clientAccount.id, orderId);
      if (!result?.success && stillHeld > 0) {
        // The CAS funds guard refused while this order still holds money (the shared
        // withheld pool no longer covers it). Leave the hold row untouched so the
        // compensation can be retried instead of silently dropping a real hold. When
        // the net is now 0, a concurrent path (same key) already gave it back: done.
        throw new Error(
          result?.error || 'Failed to release hold during create compensation'
        );
      }
    }
    await this.updateOrderHold(orderHold.id, {
      client_hold_amount: 0,
      delivery_fees: 0,
      status: 'cancelled',
    });
  }

  /**
   * Once-only key shared by every "give an unpaid order's hold back" path (create
   * compensation and the lost paid-CAS release). Two of them racing on the same order
   * both read the same net hold; the UNIQUE key lets only one release land.
   */
  private unpaidHoldReleaseKey(orderId: string): string {
    return `unpaid:release:${orderId}`;
  }

  /**
   * How much of an order's recorded hold the ledger still backs.
   * `min(recorded, Σhold − Σrelease for this order)`, floored at 0.
   */
  private async releasableHoldForOrder(
    accountId: string,
    orderId: string,
    recorded: number
  ): Promise<number> {
    const netHeld = await this.netHoldAmountForOrder(accountId, orderId);
    return Number(Math.min(Math.max(recorded, 0), Math.max(netHeld, 0)).toFixed(2));
  }

  private async initiateMomoForCreatedOrder(params: {
    orderNumber: string;
    totalAmount: number;
    currency: string;
    accountId: string;
    phoneNumber: string;
    provider: MobilePaymentIntegrationProvider;
    userEmail?: string;
    itemCountry?: string;
    userId?: string;
  }): Promise<{ transaction: any; paymentTransaction: any }> {
    // F-M6: Validate payment BEFORE creating transaction row
    const validationError = await this.mobilePaymentsService.validatePaymentRequest(
      {
        customerPhone: params.phoneNumber,
        provider: params.provider,
        itemCountry: params.itemCountry,
        currency: params.currency,
        amount: params.totalAmount,
      },
      params.userId
    );
    if (validationError) {
      // L3: keep the errorCode (PHONE_COUNTRY_MISMATCH, INVALID_PHONE_NUMBER, ...)
      throw new HttpException(
        {
          success: false,
          message: validationError.message,
          error: validationError.errorCode,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const transaction =
      await this.mobilePaymentsDatabaseService.createTransaction({
        reference: params.orderNumber,
        amount: params.totalAmount,
        currency: params.currency,
        description: `order ${params.orderNumber}`,
        provider: params.provider,
        payment_method: 'mobile_money',
        customer_phone: params.phoneNumber,
        ...(params.userEmail ? { customer_email: params.userEmail } : {}),
        account_id: params.accountId,
        transaction_type: 'PAYMENT',
        payment_entity: 'order' as const,
        entity_id: params.orderNumber,
      });

    const paymentTransaction =
      await this.mobilePaymentsService.initiatePayment(
        {
          amount: params.totalAmount,
          currency: params.currency,
          description: `Order ${params.orderNumber}`,
          customerPhone: params.phoneNumber,
          provider: params.provider,
          itemCountry: params.itemCountry,
          ownerCharge: 'MERCHANT' as const,
          transactionType: 'PAYMENT' as const,
        },
        params.orderNumber,
        params.userId
      );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(
        transaction.id,
        {
          status: 'failed',
          error_message: paymentTransaction.message,
          error_code: paymentTransaction.errorCode,
        }
      );
      throw new HttpException(
        {
          success: false,
          message: paymentTransaction.message || 'Failed to initiate payment',
          error: paymentTransaction.errorCode || 'PAYMENT_INITIATION_FAILED',
          data: {
            orderNumber: params.orderNumber,
            error: paymentTransaction.message,
            errorCode: paymentTransaction.errorCode,
          },
        },
        HttpStatus.BAD_REQUEST
      );
    }

    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(
        transaction.id,
        { transaction_id: paymentTransaction.transactionId }
      );
      
      // G2: Schedule mock callback AFTER persisting the transaction_id
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          params.orderNumber
        );
      }
    }

    this.logger.log(
      `Payment initiated for order ${params.orderNumber}, transaction ID: ${paymentTransaction.transactionId}`
    );
    return { transaction, paymentTransaction };
  }

  /**
   * Net pricing: store the Stripe Tax split. Item tax (per line and total) is the
   * business's and is added to business_net_total; commission and service-fee tax are
   * Rendasua's. client_charged_total = pre-tax ledger total + every tax.
   * Best effort: a failed write must not block checkout (the snapshot keeps the totals).
   */
  private async persistOrderTaxSplit(params: {
    orderId: string;
    currency: string;
    preTaxTotal: number;
    split: OrderTaxSplit;
  }): Promise<void> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        orders_by_pk: { merchant_items_subtotal: number | null } | null;
      }>(
        `query OrderMerchantSubtotal($id: uuid!) {
          orders_by_pk(id: $id) { merchant_items_subtotal }
        }`,
        { id: params.orderId }
      );
      const merchantItems = Number(res.orders_by_pk?.merchant_items_subtotal ?? 0);
      await this.hasuraSystemService.executeMutation(
        `mutation SaveOrderTaxSplit($id: uuid!, $set: orders_set_input!) {
          update_orders_by_pk(pk_columns: { id: $id }, _set: $set) { id }
        }`,
        {
          id: params.orderId,
          set: {
            item_tax_amount: params.split.itemTax,
            commission_tax_amount: params.split.commissionTax,
            service_fee_tax_amount: params.split.serviceFeeTax,
            business_net_total: businessNetTotal(
              merchantItems,
              params.split.itemTax,
              params.currency
            ),
            client_charged_total: clientChargedTotal(
              params.preTaxTotal,
              {
                item: params.split.itemTax,
                commission: params.split.commissionTax,
                serviceFee: params.split.serviceFeeTax,
              },
              params.currency
            ),
          },
        }
      );
      for (const [inventoryId, tax] of Object.entries(params.split.itemLineTaxes)) {
        await this.hasuraSystemService.executeMutation(
          `mutation SaveOrderItemTax($orderId: uuid!, $inv: uuid!, $tax: numeric!) {
            update_order_items(
              where: { order_id: { _eq: $orderId }, business_inventory_id: { _eq: $inv } }
              _set: { tax_amount: $tax }
            ) { affected_rows }
          }`,
          { orderId: params.orderId, inv: inventoryId, tax }
        );
      }
    } catch (error: any) {
      this.logger.error(
        `Failed to save tax split for order ${params.orderId}: ${error?.message}`
      );
    }
  }

  private resolveOrderFulfillmentMethod(
    fulfillment?: string | null
  ): 'delivery' | 'pickup' | 'shipping' {
    if (fulfillment === 'pickup' || fulfillment === 'shipping') {
      return fulfillment;
    }
    return 'delivery';
  }

  private usesDestinationTaxAddress(
    fulfillmentMethod: 'delivery' | 'pickup' | 'shipping'
  ): boolean {
    return fulfillmentMethod === 'delivery' || fulfillmentMethod === 'shipping';
  }

  private buildStripeTaxCheckoutParams(input: {
    currency: string;
    /** Net pricing commission (pricing_version 2); null/undefined = legacy order. */
    commissionAmount?: number | null;
    /**
     * The business is tax exempt (profile setting, frozen on the order): item lines are sent
     * as non-taxable, so item tax is 0. Commission and service fee are still taxed.
     */
    itemsTaxExempt?: boolean | null;
    orderItemsData: Array<{
      item_name: string;
      unit_price: number;
      /** Net pricing: item tax lines use the merchant price. */
      merchant_unit_price?: number | null;
      quantity: number;
      stripe_tax_code_id?: string | null;
      business_inventory_id?: string;
    }>;
    deliveryFee: number;
    discountAmount: number;
    serviceFee?: number;
    deliveryAddress: {
      address_line_1: string;
      address_line_2?: string | null;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    } | null;
    businessLocationAddress: {
      address_line_1: string;
      address_line_2?: string | null;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    } | null;
    fulfillmentMethod: 'delivery' | 'pickup' | 'shipping';
  }) {
    const addressRecord =
      (input.fulfillmentMethod === 'delivery' ||
        input.fulfillmentMethod === 'shipping') &&
      input.deliveryAddress
        ? input.deliveryAddress
        : input.businessLocationAddress;
    const customerAddress = addressRecord
      ? this.taxCheckoutBuilder.addressFromRecord(addressRecord)
      : null;
    const taxEnabled =
      !!customerAddress &&
      this.taxCheckoutBuilder.isTaxEnabledForCountry(customerAddress.country);
    const netPriced = input.commissionAmount != null;
    const orderItems = input.orderItemsData.map((item) => ({
      name: item.item_name,
      unitPrice:
        netPriced && item.merchant_unit_price != null
          ? Number(item.merchant_unit_price)
          : Number(item.unit_price),
      quantity: item.quantity,
      taxCode: itemTaxCodeFor(item.stripe_tax_code_id, input.itemsTaxExempt),
      reference: item.business_inventory_id,
    }));
    const taxLineItems = taxEnabled
      ? this.taxCheckoutBuilder.buildLineItems({
          currency: input.currency,
          orderItems,
          deliveryFee: 0,
          discountAmount: input.discountAmount,
          serviceFee: input.serviceFee,
          commissionAmount: netPriced ? input.commissionAmount : undefined,
          customerAddress,
        })
      : undefined;
    return {
      taxEnabled,
      customerAddress,
      taxLineItems,
      deliveryAddress: addressRecord,
      orderItems,
      /** Hosted Checkout display lines: what the buyer pays per item (buyer price). */
      displayItems: input.orderItemsData.map((item) => ({
        name: item.item_name,
        unitPrice: Number(item.unit_price),
        quantity: item.quantity,
      })),
      deliveryFee: input.deliveryFee,
      discountAmount: input.discountAmount,
      serviceFee: input.serviceFee ?? 0,
      commissionAmount: netPriced ? Number(input.commissionAmount) : undefined,
    };
  }

  private enrichOrderTaxClientFields(
    order: Record<string, unknown>,
    taxStatus: string,
    preTaxTotal: number
  ) {
    return {
      ...order,
      tax_status: order.tax_status ?? taxStatus,
      pre_tax_total: order.pre_tax_total ?? preTaxTotal,
      tax_notice:
        taxStatus === 'estimated' ? ('calculated_at_checkout' as const) : null,
    };
  }

  private async buildTaxParamsForOrderRetry(orderId: string): Promise<{
    taxCheckoutParams: ReturnType<OrdersService['buildStripeTaxCheckoutParams']>;
    checkoutAmount: number;
  }> {
    const query = `
      query OrderStripeRetryTax($id: uuid!) {
        orders_by_pk(id: $id) {
          currency
          subtotal
          total_amount
          base_delivery_fee
          per_km_delivery_fee
          delivery_fee_waived
          discount_amount
          service_fee
          fulfillment_method
          delivery_address {
            address_line_1 address_line_2 city state postal_code country
          }
          business_location {
            address {
              address_line_1 address_line_2 city state postal_code country
            }
          }
          pricing_version
          commission_amount
          items_tax_exempt
          order_items {
            item_name
            unit_price
            merchant_unit_price
            quantity
            business_inventory_id
            business_inventory {
              item {
                stripe_tax_code_id
                is_cooked_food
                item_sub_category {
                  name
                  item_category { name }
                }
              }
            }
          }
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: {
        currency: string;
        subtotal: number;
        total_amount: number;
        base_delivery_fee: number;
        per_km_delivery_fee: number;
        delivery_fee_waived?: boolean | null;
        discount_amount?: number | null;
        service_fee?: number | null;
        pricing_version?: number | null;
        commission_amount?: number | null;
        items_tax_exempt?: boolean | null;
        fulfillment_method?: string | null;
        delivery_address?: Record<string, string> | null;
        business_location?: { address?: Record<string, string> | null } | null;
        order_items: Array<{
          item_name: string;
          unit_price: number;
          merchant_unit_price?: number | null;
          quantity: number;
          business_inventory_id: string;
          business_inventory?: {
            item?: {
              stripe_tax_code_id?: string | null;
              is_cooked_food?: boolean | null;
              item_sub_category?: {
                name?: string | null;
                item_category?: { name?: string | null } | null;
              } | null;
            };
          };
        }>;
      } | null;
    }>(query, { id: orderId });
    const row = res.orders_by_pk;
    if (!row) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    const deliveryFee = row.delivery_fee_waived
      ? 0
      : Number(row.base_delivery_fee) + Number(row.per_km_delivery_fee);
    const discountAmount = Number(row.discount_amount ?? 0);
    const fulfillmentMethod = this.resolveOrderFulfillmentMethod(
      row.fulfillment_method
    );
    const orderItemsData = row.order_items.map((item) => ({
      item_name: item.item_name,
      unit_price: Number(item.unit_price),
      merchant_unit_price:
        item.merchant_unit_price != null ? Number(item.merchant_unit_price) : null,
      quantity: item.quantity,
      business_inventory_id: item.business_inventory_id,
      stripe_tax_code_id: stripeTaxCodeForOrderLine(
        item.business_inventory?.item?.stripe_tax_code_id,
        lineIsCookedFood(item.business_inventory?.item),
        {
          categoryName: item.business_inventory?.item?.item_sub_category?.item_category?.name,
          subCategoryName: item.business_inventory?.item?.item_sub_category?.name,
          itemName: item.item_name,
        }
      ),
    }));
    type TaxAddress = {
      address_line_1: string;
      address_line_2?: string | null;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    };
    const deliveryAddress = row.delivery_address as TaxAddress | null | undefined;
    const businessLocationAddress = row.business_location?.address as
      | TaxAddress
      | null
      | undefined;
    const taxCheckoutParams = this.buildStripeTaxCheckoutParams({
      currency: row.currency,
      commissionAmount:
        Number(row.pricing_version) >= PRICING_VERSION_NET
          ? Number(row.commission_amount ?? 0)
          : null,
      itemsTaxExempt: row.items_tax_exempt === true,
      orderItemsData,
      deliveryFee,
      discountAmount,
      serviceFee: Number(row.service_fee ?? 0),
      deliveryAddress: this.usesDestinationTaxAddress(fulfillmentMethod)
        ? deliveryAddress ?? null
        : null,
      businessLocationAddress: businessLocationAddress ?? null,
      fulfillmentMethod,
    });
    const preTaxTotal =
      Number(row.subtotal) + deliveryFee - discountAmount + Number(row.service_fee ?? 0);
    const checkoutAmount = taxCheckoutParams.taxEnabled
      ? preTaxTotal
      : Number(row.total_amount);
    return { taxCheckoutParams, checkoutAmount };
  }

  /**
   * Create a Stripe Checkout session for a Stripe-rail order.
   * Tax markets: we compute the tax with a Stripe Tax Calculation (as PaymentSheet does),
   * save the split on the order, and show buyer-price lines plus one Taxes line.
   * Failures propagate so createOrder can compensate the pending_payment row.
   */
  private async createStripeOrderCheckout(params: {
    orderNumber: string;
    orderId?: string;
    amount: number;
    currency: string;
    accountId: string;
    customerEmail?: string;
    captureMethod?: 'automatic' | 'manual';
    taxCheckoutParams?: ReturnType<OrdersService['buildStripeTaxCheckoutParams']>;
    shippingName?: string;
    fulfillmentMethod?: 'delivery' | 'pickup' | 'shipping';
    /** Client's users.preferred_language: Checkout labels and page locale (EN/FR). */
    preferredLanguage?: string | null;
  }): Promise<{
    transactionId: string;
    reference: string;
    paymentUrl?: string;
  }> {
    const tax = params.taxCheckoutParams;
    const computed =
      tax?.taxEnabled && tax.deliveryAddress && tax.orderItems.length > 0
        ? await this.taxCalculationService.calculateForHostedCheckout({
            orderNumber: params.orderNumber,
            orderId: params.orderId,
            currency: params.currency,
            orderItems: tax.orderItems,
            displayItems: tax.displayItems,
            deliveryFee: tax.deliveryFee,
            discountAmount: tax.discountAmount,
            serviceFee: tax.serviceFee,
            commissionAmount: tax.commissionAmount,
            deliveryAddress: tax.deliveryAddress,
            preferredLanguage: params.preferredLanguage,
          })
        : null;
    if (computed && params.orderId && tax?.commissionAmount != null) {
      await this.persistOrderTaxSplit({
        orderId: params.orderId,
        currency: params.currency,
        preTaxTotal: params.amount,
        split: computed.split,
      });
    }
    const result = await this.stripeCheckoutService.createCheckout({
      amount: params.amount,
      currency: params.currency,
      description: `Order ${params.orderNumber}`,
      accountId: params.accountId,
      paymentEntity: 'order',
      entityId: params.orderNumber,
      customerEmail: params.customerEmail,
      captureMethod: params.captureMethod,
      fulfillmentMethod: params.fulfillmentMethod,
      ...(computed ? { computedTax: computed.checkout } : {}),
      locale: normalizeLanguage(params.preferredLanguage),
    });
    return {
      transactionId: result.transactionId,
      reference: result.reference,
      paymentUrl: result.paymentUrl,
    };
  }

  /**
   * Create a Stripe PaymentIntent for native client SDKs (PaymentSheet).
   * Failures propagate so createOrder can compensate the pending_payment row.
   */
  private async createStripeOrderPaymentIntent(params: {
    orderNumber: string;
    orderId?: string;
    amount: number;
    currency: string;
    accountId: string;
    customerEmail?: string;
    captureMethod?: 'automatic' | 'manual';
    taxCheckoutParams?: ReturnType<OrdersService['buildStripeTaxCheckoutParams']>;
  }): Promise<{
    transactionId: string;
    reference: string;
    clientSecret: string | null;
  }> {
    const result = await this.stripeCheckoutService.createPaymentIntent({
      amount: params.amount,
      currency: params.currency,
      description: `Order ${params.orderNumber}`,
      accountId: params.accountId,
      paymentEntity: 'order',
      entityId: params.orderNumber,
      customerEmail: params.customerEmail,
      captureMethod: params.captureMethod,
    });

    const tax = params.taxCheckoutParams;
    if (tax?.taxEnabled && tax.deliveryAddress && tax.orderItems.length > 0) {
      const taxResult = await this.taxCalculationService.calculateForOrder({
        orderNumber: params.orderNumber,
        orderId: params.orderId,
        currency: params.currency,
        orderItems: tax.orderItems,
        deliveryFee: tax.deliveryFee,
        discountAmount: tax.discountAmount,
        serviceFee: tax.serviceFee,
        commissionAmount: tax.commissionAmount,
        deliveryAddress: tax.deliveryAddress,
        transactionId: result.transactionId,
      });
      if (taxResult?.split && params.orderId && tax.commissionAmount != null) {
        await this.persistOrderTaxSplit({
          orderId: params.orderId,
          currency: params.currency,
          preTaxTotal: params.amount,
          split: taxResult.split,
        });
      }
      if (taxResult && result.paymentIntentId) {
        await this.stripeCheckoutService.updatePaymentIntentTax(
          result.paymentIntentId,
          taxResult.amountTotal,
          params.currency,
          taxResult.calculationId,
          result.reference
        );
      }
    }

    return {
      transactionId: result.transactionId,
      reference: result.reference,
      clientSecret: result.clientSecret,
    };
  }

  /**
   * Get or create an order hold for the given order ID
   */
  async getOrCreateOrderHold(
    orderId: string,
    deliveryFees = 0
  ): Promise<OrderHoldWithSettlement> {
    // First, try to get the existing order hold
    const getOrderHoldQuery = `
      query GetOrderHold($orderId: uuid!) {
        order_holds(where: { order_id: { _eq: $orderId } }) {
          id
          order_id
          client_id
          agent_id
          client_hold_amount
          agent_hold_amount
          delivery_fees
          currency
          status
          item_settlement_completed_at
          delivery_settlement_completed_at
          created_at
          updated_at
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(
      getOrderHoldQuery,
      {
        orderId,
      }
    );

    let orderHold = result.order_holds[0] || null;

    if (!orderHold) {
      // Get order details to create the order hold
      const order = await this.getOrderDetails(orderId);
      if (!order) {
        throw new Error('Order not found');
      }

      // Calculate client hold amount
      // CRITICAL: When deposit is paid, client only owes the remainder (total - deposit)
      // The deposit is already on the platform ledger (client wallet was credited on deposit SUCCESS)
      // Merchant settlement will still use the FULL order total (deposit + remainder)
      const depositAmount = (order as any).deposit_amount || 0;
      const depositStatus = (order as any).deposit_status;
      const depositPaid =
        depositStatus === 'paid' || depositStatus === 'applied';
      
      const clientHoldAmount = depositPaid
        ? Math.max(0, order.total_amount - depositAmount)
        : order.total_amount;

      this.logger.log(
        `Creating order hold for ${orderId}: total=${order.total_amount}, ` +
        `deposit=${depositAmount} (${depositStatus}), client_hold=${clientHoldAmount}`
      );

      // Create a new order hold
      const createOrderHoldMutation = `
        mutation CreateOrderHold(
          $orderId: uuid!,
          $clientId: uuid!,
          $currency: currency_enum!,
          $clientHoldAmount: numeric!,
          $deliveryFees: numeric!
        ) {
          insert_order_holds_one(object: {
            order_id: $orderId,
            client_id: $clientId,
            agent_id: null,
            client_hold_amount: $clientHoldAmount,
            agent_hold_amount: 0,
            delivery_fees: $deliveryFees,
            currency: $currency,
            status: "active"
          }) {
            id
            order_id
            client_id
            agent_id
            client_hold_amount
            agent_hold_amount
            delivery_fees
            currency
            status
            item_settlement_completed_at
            delivery_settlement_completed_at
            created_at
            updated_at
          }
        }
      `;

      const createResult = await this.hasuraSystemService.executeMutation(
        createOrderHoldMutation,
        {
          orderId: order.id,
          clientId: order.client_id,
          currency: order.currency,
          clientHoldAmount,
          deliveryFees: deliveryFees ?? 0,
        }
      );

      orderHold = createResult.insert_order_holds_one;
    }

    return orderHold;
  }

  /**
   * Update an order hold with the specified fields
   */
  async updateOrderHold(
    orderHoldId: string,
    updates: {
      status?: string;
      client_hold_amount?: number;
      agent_hold_amount?: number;
      delivery_fees?: number;
      agent_id?: string | null;
      item_settlement_completed_at?: string | null;
      delivery_settlement_completed_at?: string | null;
      settlement_failed_stage?: SettlementStage | null;
      settlement_last_error?: string | null;
      settlement_retry_count?: number;
      settlement_failed_at?: string | null;
      settlement_next_retry_at?: string | null;
    }
  ): Promise<any> {
    const updateOrderHoldMutation = `
     mutation UpdateOrderHold($orderHoldId: uuid!, $_set: order_holds_set_input = {}) {
      update_order_holds_by_pk(pk_columns: {id: $orderHoldId}, _set: $_set) {
        id
        order_id
        client_id
        agent_id
        client_hold_amount
        agent_hold_amount
        delivery_fees
        currency
        status
        item_settlement_completed_at
        delivery_settlement_completed_at
        created_at
        updated_at
      }
    }

    `;

    const result = await this.hasuraSystemService.executeMutation(
      updateOrderHoldMutation,
      {
        orderHoldId,
        _set: {
          status: updates.status ?? undefined,
          client_hold_amount:
            updates.client_hold_amount !== undefined
              ? this.finiteHoldNumeric(updates.client_hold_amount)
              : undefined,
          agent_hold_amount:
            updates.agent_hold_amount !== undefined
              ? this.finiteHoldNumeric(updates.agent_hold_amount)
              : undefined,
          delivery_fees:
            updates.delivery_fees !== undefined
              ? this.finiteHoldNumeric(updates.delivery_fees)
              : undefined,
          agent_id: updates.agent_id ?? undefined,
          item_settlement_completed_at:
            updates.item_settlement_completed_at !== undefined
              ? updates.item_settlement_completed_at
              : undefined,
          delivery_settlement_completed_at:
            updates.delivery_settlement_completed_at !== undefined
              ? updates.delivery_settlement_completed_at
              : undefined,
          settlement_failed_stage: updates.settlement_failed_stage,
          settlement_last_error: updates.settlement_last_error,
          settlement_retry_count: updates.settlement_retry_count,
          settlement_failed_at: updates.settlement_failed_at,
          settlement_next_retry_at: updates.settlement_next_retry_at,
        },
      }
    );

    return result.update_order_holds_by_pk;
  }

  /**
   * Atomically assign an order to an agent. The update only succeeds when the
   * order is still `ready_for_pickup` and has no agent assigned, so concurrent
   * claims/offer accepts cannot both win (first successful request wins).
   * Throws 409 ALREADY_ASSIGNED when the order was already taken.
   */
  private async onOrderAssignedToAgent(
    orderId: string,
    agentId: string
  ): Promise<void> {
    try {
      await this.orderOffersService.handleOrderAssigned(orderId, agentId);
    } catch (error: any) {
      this.logger.error(
        `handleOrderAssigned failed for ${orderId}: ${error?.message}`
      );
    }

    const order = await this.getOrderDetails(orderId).catch(() => null);
    const deferredUnpaid = Boolean(
      order && isPayAfterAgentAssignedUnpaid(order as any)
    );

    if (deferredUnpaid && order) {
      try {
        await this.requestPaymentAfterAgentAssigned(order);
      } catch (error: any) {
        this.logger.error(
          `requestPaymentAfterAgentAssigned failed for ${orderId}: ${error?.message}`
        );
      }
    } else {
      try {
        await this.orderPickupMonitorService.startMonitoring(orderId);
      } catch (error: any) {
        this.logger.error(
          `startMonitoring failed for ${orderId}: ${error?.message}`
        );
      }
    }

    if (order) {
      try {
        await this.notifyCustomerOfAgentAssignment(order, agentId, deferredUnpaid);
      } catch (error: any) {
        this.logger.error(
          `notifyCustomerOfAgentAssignment failed for ${orderId}: ${error?.message}`
        );
      }
    }

    await this.designatedFirst?.onAssigned(orderId);
  }

  /**
   * Idempotently request Mobile Money payment once an agent explicitly accepts
   * a pay_after_agent_assigned order. Protected by DB unique indexes on
   * mobile_payment_transactions (one pending order tx + entity/idempotency_key)
   * so retries or multiple instances never initiate duplicate prompts.
   */
  private async requestPaymentAfterAgentAssigned(
    order: Orders
  ): Promise<'wallet' | 'momo' | 'skipped'> {
    if (!isPayAfterAgentAssignedOrder(order as any)) return 'skipped';
    if (order.current_status !== 'assigned_to_agent') return 'skipped';
    const ps = String((order as any).payment_status || '').toLowerCase();
    if (ps === 'paid' || ps === 'authorized') return 'skipped';

    const settled =
      await this.mobilePaymentsDatabaseService.listOrderTransactionsByStatus(
        order.order_number,
        'success'
      );
    if (settled.length > 0 && settled[0].account_id) {
      await this.finalizePayAfterAgentAssignedPayment(
        order,
        settled[0].account_id
      );
      return 'skipped';
    }

    const existing =
      await this.mobilePaymentsDatabaseService.getPendingOrderPaymentTransactionByOrderNumber(
        order.order_number
      );
    if (existing && (existing.status === 'pending' || existing.status === 'processing')) {
      await this.stampPaymentRequestedAtOnce(order.id);
      return 'skipped';
    }

    const chargeAmount = Number(order.total_amount) || 0;
    if (chargeAmount <= 0) {
      const account = await this.hasuraSystemService.getAccount(
        order.client.user_id,
        order.currency
      );
      await this.finalizePayAfterAgentAssignedPayment(order, account.id);
      return 'wallet';
    }

    if (await this.trySettlePayAfterAgentAssignedFromWallet(order, chargeAmount)) {
      return 'wallet';
    }

    const phoneNumber = this.resolveOrderMobileMoneyPhone(order as any);
    if (!phoneNumber.trim()) {
      await this.stampPaymentRequestedAtOnce(order.id);
      await this.schedulePayAfterAgentUnpaidCancel(order.id);
      this.logger.warn(
        `Order ${order.order_number} missing client MoMo phone on agent assignment; awaiting client retry`
      );
      return 'skipped';
    }

    const momo = await this.orderMomoContext(order);
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    const paymentAttemptReference = this.buildOrderPaymentAttemptReference(
      order.order_number
    );
    const idempotencyKey = `pay-after-assign:${order.id}`;

    const validationError =
      await this.mobilePaymentsService.validatePaymentRequest(
        {
          customerPhone: phoneNumber,
          provider: momo.provider,
          itemCountry: momo.itemCountry ?? undefined,
          currency: order.currency,
          amount: chargeAmount,
        },
        momo.payerUserId
      );
    if (validationError) {
      await this.stampPaymentRequestedAtOnce(order.id);
      await this.schedulePayAfterAgentUnpaidCancel(order.id);
      await this.onOrderPaymentFailed(order.id, validationError.message);
      return 'skipped';
    }

    let tx: MobilePaymentTransaction;
    try {
      tx = await this.mobilePaymentsDatabaseService.createTransaction({
        reference: paymentAttemptReference,
        amount: chargeAmount,
        currency: order.currency,
        description: `order ${order.order_number} (after agent assigned)`,
        provider: momo.provider,
        payment_method: 'mobile_money',
        customer_phone: phoneNumber,
        ...(order.client.user.email
          ? { customer_email: order.client.user.email }
          : {}),
        account_id: account.id,
        transaction_type: 'PAYMENT',
        payment_entity: 'order' as const,
        entity_id: order.order_number,
        idempotency_key: idempotencyKey,
      } as any);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        // Another concurrent request or earlier assignment already initiated payment.
        await this.stampPaymentRequestedAtOnce(order.id);
        return 'skipped';
      }
      throw error;
    }

    await this.stampPaymentRequestedAtOnce(order.id);
    await this.schedulePayAfterAgentUnpaidCancel(order.id);

    const paymentTransaction = await this.mobilePaymentsService.initiatePayment(
      {
        amount: chargeAmount,
        currency: order.currency,
        description: `Order ${order.order_number}`,
        customerPhone: phoneNumber,
        provider: momo.provider,
        itemCountry: momo.itemCountry ?? undefined,
        ownerCharge: 'MERCHANT' as const,
        transactionType: 'PAYMENT' as const,
      },
      paymentAttemptReference,
      momo.payerUserId
    );

    if (!paymentTransaction.success) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentTransaction.message,
        error_code: paymentTransaction.errorCode,
      });
      await this.onOrderPaymentFailed(
        order.id,
        paymentTransaction.message || 'Failed to initiate payment'
      );
      return 'skipped';
    }

    if (paymentTransaction.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentTransaction.transactionId,
      });
      if (paymentTransaction.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentTransaction.transactionId,
          paymentAttemptReference
        );
      }
    }
    await this.resetOrderPaymentFailure(order.id);
    return 'momo';
  }

  private async trySettlePayAfterAgentAssignedFromWallet(
    order: Orders,
    chargeAmount: number
  ): Promise<boolean> {
    const account = await this.hasuraSystemService.getAccount(
      order.client.user_id,
      order.currency
    );
    if (Number(account.available_balance ?? 0) < chargeAmount) return false;
    await this.finalizePayAfterAgentAssignedPayment(order, account.id);
    await this.markOrderPaidFromWallet(order.id);
    return true;
  }

  private async finalizePayAfterAgentAssignedPayment(
    order: Orders,
    accountId: string
  ): Promise<void> {
    const fresh = (await this.getOrderDetails(order.id)) ?? order;
    const alreadyPaid =
      String((fresh as any).payment_status || '').toLowerCase() === 'paid';
    if (!alreadyPaid) {
      await this.finalizeClientOrderPayment(fresh, accountId, {
        skipOrderPlacedNotifications: true,
      });
    } else {
      await this.ensureClientOrderHolds(fresh);
    }

    const post = await this.getOrderDetails(order.id).catch(() => fresh);
    if (
      post &&
      post.current_status === 'assigned_to_agent' &&
      post.assigned_agent_id &&
      String((post as any).payment_status || '').toLowerCase() === 'paid'
    ) {
      await this.orderPickupMonitorService
        .startMonitoring(post.id, { anchorAt: new Date() })
        .catch((err: any) =>
          this.logger.warn(
            `startMonitoring after payment failed for ${post.id}: ${err?.message}`
          )
        );
      await this.notificationsService
        .sendAgentOrderPaidPush({
          agentUserId:
            post.assigned_agent?.user_id || post.assigned_agent?.user?.id,
          orderId: post.id,
          orderNumber: post.order_number,
          preferredLanguage: (
            post.assigned_agent?.user as { preferred_language?: string }
          )?.preferred_language,
        })
        .catch((err: any) =>
          this.logger.warn(
            `sendAgentOrderPaidPush failed for ${post.id}: ${err?.message}`
          )
        );
    }
  }

  private async stampPaymentRequestedAtOnce(orderId: string): Promise<void> {
    await this.hasuraSystemService
      .executeMutation(
        `mutation StampPaymentRequestedAt($id: uuid!, $at: timestamptz!) {
          update_orders(
            where: { id: { _eq: $id }, payment_requested_at: { _is_null: true } }
            _set: { payment_requested_at: $at, updated_at: $at }
          ) { affected_rows }
        }`,
        { id: orderId, at: new Date().toISOString() }
      )
      .catch((err: any) =>
        this.logger.warn(
          `stampPaymentRequestedAtOnce failed for ${orderId}: ${err?.message}`
        )
      );
  }

  private async schedulePayAfterAgentUnpaidCancel(
    orderId: string
  ): Promise<void> {
    try {
      const windowMinutes = await this.resolvePayAfterAgentWindowMinutes();
      await this.waitAndExecuteScheduleService.scheduleAcceptanceTimeout(
        'order.cooked_food_unpaid_cancel',
        { order_id: orderId },
        Math.max(60, windowMinutes * 60)
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to schedule pay-after-agent unpaid cancel for ${orderId}: ${error?.message}`
      );
    }
  }

  private async notifyCustomerOfAgentAssignment(
    order: Orders,
    agentId: string,
    paymentRequested: boolean
  ): Promise<void> {
    const clientUserId = order.client?.user_id || order.client?.user?.id;
    if (!clientUserId) return;

    const agentUser = order.assigned_agent?.user as
      | {
          first_name?: string | null;
          last_name?: string | null;
          profile_picture_url?: string | null;
        }
      | undefined;
    const agentName = `${agentUser?.first_name ?? ''} ${agentUser?.last_name ?? ''}`.trim();
    const agentPhotoUrl = agentUser?.profile_picture_url ?? null;

    let isReassignment = Number((order as any).reassignment_count ?? 0) > 0;
    if (!isReassignment) {
      try {
        const hist = await this.hasuraSystemService.executeQuery<{
          order_status_history_aggregate?: {
            aggregate?: { count?: number | null } | null;
          } | null;
        }>(
          `query CountAssignedHistory($orderId: uuid!) {
            order_status_history_aggregate(
              where: {
                order_id: { _eq: $orderId }
                status: { _eq: assigned_to_agent }
              }
            ) {
              aggregate { count }
            }
          }`,
          { orderId: order.id }
        );
        if (Number(hist?.order_status_history_aggregate?.aggregate?.count ?? 0) > 1) {
          isReassignment = true;
        }
      } catch {
        // Best-effort reassignment check
      }
    }

    const assignedAt = String((order as any).assigned_at ?? '');
    const dedupeKey = `agent_assigned:${order.id}:${agentId}:${assignedAt}`;
    await this.notificationsService?.sendDeliveryAgentAssignedNotification?.({
      clientUserId,
      orderId: order.id,
      orderNumber: order.order_number,
      agentId,
      agentName,
      agentPhotoUrl,
      estimatedDeliveryTime:
        order.estimated_delivery_time ||
        (order as any).promised_fulfill_by ||
        null,
      preferredLanguage: (
        order.client?.user as { preferred_language?: string }
      )?.preferred_language,
      isReassignment,
      paymentRequested,
      dedupeKey,
    });
  }

  async requestPickupDelay(orderId: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can request delay');
    const agent = this.requireAgentRecord(user);
    try {
      return await this.orderPickupMonitorService.requestExtension(
        orderId,
        agent.id
      );
    } catch (error: any) {
      throw new HttpException(
        error?.message || 'Unable to extend pickup deadline',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  /**
   * #594 PR 6 (AC-A6b) "Can't take this": the auto-assigned internal agent
   * releases the order inside the stored window (no strike); dispatch restarts
   * without them. `reason` is optional, one of OFFER_DECLINE_REASONS.
   */
  async releaseDedicatedAutoAssignment(orderId: string, rawReason?: unknown) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can release an assignment');
    const agent = this.requireAgentRecord(user);
    const reason = parseOfferDeclineReason(rawReason);
    const result = await this.orderReassignmentService.releaseDedicatedAutoAssignment(
      orderId,
      agent.id,
      reason
    );
    if (result.success) return result;
    const status =
      result.refusal === 'release_failed'
        ? HttpStatus.INTERNAL_SERVER_ERROR
        : result.refusal === 'unavailable'
          ? HttpStatus.NOT_FOUND
          : HttpStatus.CONFLICT;
    const code = DEDICATED_RELEASE_ERRORS[result.refusal];
    throw new HttpException(
      {
        message: dedicatedReleaseRefusalMessage(result.refusal, user?.preferred_language),
        error: code,
        code,
        reason: result.refusal,
      },
      status
    );
  }

  /** Designated agent first: the agent's early offers and upcoming designated orders. */
  async listDesignatedForAgent() {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can view offers');
    const agent = this.requireAgentRecord(user);
    if (!this.designatedFirst) return { success: true, offers: [], upcoming: [] };
    return { success: true, ...(await this.designatedFirst.listForAgent(agent.id)) };
  }

  /** "Still on it": the designated agent confirms an upcoming order. */
  async confirmDesignated(orderId: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can confirm');
    const agent = this.requireAgentRecord(user);
    if (!this.designatedFirst) throw new HttpException('Unavailable', HttpStatus.NOT_FOUND);
    return { success: true, ...(await this.designatedFirst.confirm(orderId, agent.id)) };
  }

  /** Home/hub Ignore: hide the early offer without declining it. */
  async dismissDesignatedOffer(orderId: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can dismiss an offer');
    const agent = this.requireAgentRecord(user);
    if (!this.designatedFirst) throw new HttpException('Unavailable', HttpStatus.NOT_FOUND);
    return { success: true, ...(await this.designatedFirst.dismissDashboardOffer(orderId, agent.id)) };
  }

  /** "Can't make it": free before the 2 h cutoff, a strike after it (no money fee). */
  async releaseDesignated(orderId: string, rawReason?: unknown) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can release an assignment');
    const agent = this.requireAgentRecord(user);
    const reason = parseOfferDeclineReason(rawReason);
    const result = await this.orderReassignmentService.releaseDesignated(orderId, agent.id, reason);
    if (result.success) return result;
    const status =
      result.refusal === 'release_failed'
        ? HttpStatus.INTERNAL_SERVER_ERROR
        : result.refusal === 'unavailable'
          ? HttpStatus.NOT_FOUND
          : HttpStatus.CONFLICT;
    const code = DEDICATED_RELEASE_ERRORS[result.refusal];
    throw new HttpException(
      {
        message: dedicatedReleaseRefusalMessage(result.refusal, user?.preferred_language),
        error: code,
        code,
        reason: result.refusal,
      },
      status
    );
  }

  async reportPickupIssue(orderId: string, reason: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'agent', 'Only agents can report issues');
    const agent = this.requireAgentRecord(user);
    const result = await this.orderReassignmentService.reportIssueAndRelease(
      orderId,
      agent.id,
      reason || 'unspecified'
    );
    if (!result.success) {
      throw new HttpException(result.message, HttpStatus.BAD_REQUEST);
    }
    return result;
  }

  async markPickupNotReady(
    orderId: string,
    extraMinutes?: number,
    actor?: AuthorizedBusinessActor
  ) {
    const userId = await this.requireBusinessOrderAccess(
      orderId,
      'Only businesses can mark pickup not ready',
      'Unauthorized',
      actor
    );
    return this.orderPickupMonitorService.pausePickup(
      orderId,
      'merchant_delay',
      'business',
      userId,
      extraMinutes
    );
  }

  async pausePickupMonitoring(
    orderId: string,
    reason: 'support_hold' | 'merchant_delay' = 'support_hold'
  ) {
    const user = await this.hasuraUserService.getUser();
    const canAccess = await this.canAccessOrder(user.id, orderId);
    if (!canAccess) {
      throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
    }
    return this.orderPickupMonitorService.pausePickup(
      orderId,
      reason,
      'support',
      user.id
    );
  }

  async resumePickupMonitoring(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ) {
    if (actor) {
      const userId = await this.requireBusinessOrderAccess(
        orderId,
        'Only businesses or support can resume pickup monitoring',
        'Unauthorized',
        actor
      );
      return this.orderPickupMonitorService.resumePickup(
        orderId,
        'business',
        userId
      );
    }
    const user = await this.hasuraUserService.getUser();
    const canAccess = await this.canAccessOrder(user.id, orderId);
    if (canAccess) {
      return this.orderPickupMonitorService.resumePickup(
        orderId,
        'support',
        user.id
      );
    }
    this.requireActivePersona(
      user,
      'business',
      'Only businesses or support can resume pickup monitoring'
    );
    const order = await this.getOrderDetails(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    if (order.business?.user_id !== user.id) {
      throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
    }
    const pauseReason = (order as { pickup_pause_reason?: string | null })
      .pickup_pause_reason;
    if (pauseReason === 'support_hold') {
      throw new HttpException(
        'Support hold can only be resumed by support',
        HttpStatus.FORBIDDEN
      );
    }
    return this.orderPickupMonitorService.resumePickup(
      orderId,
      'business',
      user.id
    );
  }

  async getOrderEvents(orderId: string, actor?: AuthorizedBusinessActor) {
    if (actor) {
      await this.requireBusinessOrderAccess(
        orderId,
        'Unauthorized',
        'Unauthorized',
        actor
      );
    } else {
      const user = await this.hasuraUserService.getUser();
      const order = await this.getOrderDetails(orderId);
      if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
      await this.assertCanViewOrder(user, order);
    }
    const events = await this.orderEventsService.listForOrder(orderId);
    return { success: true, events };
  }

  private async assertCanViewOrder(user: any, order: any): Promise<void> {
    if (await this.canAccessOrder(user.id, order.id)) return;
    const isClient = order.client?.user_id === user.id;
    const isBusiness = order.business?.user_id === user.id;
    const isAgent = order.assigned_agent?.user_id === user.id;
    if (!isClient && !isBusiness && !isAgent) {
      throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
    }
  }

  private async bumpAgentPickupCompleted(agentId: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation BumpPickupDone($id: uuid!) {
          update_agents_by_pk(
            pk_columns: { id: $id }
            _inc: { pickups_completed_count: 1 }
          ) { id }
        }`,
        { id: agentId }
      );
    } catch (error: any) {
      this.logger.warn(`bumpAgentPickupCompleted failed: ${error?.message}`);
    }
  }

  private async assignOrderToAgent(
    orderId: string,
    agentId: string,
    status: string,
    assignment?: ClaimAssignment
  ): Promise<any> {
    if (assignment && assignment.maxActiveOrders != null) {
      return this.claimDedicatedOrder(orderId, agentId, status, assignment, assignment.maxActiveOrders);
    }
    // #594: a dedicated claim stamps its source in the same atomic update.
    const dedicatedVars = assignment
      ? ', $assignmentSource: String!, $dedicatedAssignmentId: uuid, $dedicatedReleaseUntil: timestamptz'
      : '';
    const dedicatedSet = assignment
      ? `,
            assignment_source: $assignmentSource,
            dedicated_assignment_id: $dedicatedAssignmentId,
            dedicated_release_until: $dedicatedReleaseUntil`
      : '';
    const mutation = `
      mutation AssignOrderToAgent($orderId: uuid!, $agentId: uuid!, $status: order_status!${dedicatedVars}) {
        update_orders(
          where: {
            _and: [
              { id: { _eq: $orderId } }
              { current_status: { _eq: "ready_for_pickup" } }
              { assigned_agent_id: { _is_null: true } }
            ]
          }
          _set: {
            current_status: $status,
            assigned_agent_id: $agentId,
            assigned_at: "now()",
            updated_at: "now()"${dedicatedSet}
          }
        ) {
          affected_rows
          returning {
            id
            order_number
            current_status
            assigned_agent_id
            updated_at
          }
        }
      }
    `;
    const variables = assignment
      ? {
          orderId,
          agentId,
          status,
          assignmentSource: assignment.source,
          dedicatedAssignmentId: assignment.dedicatedAssignmentId,
          dedicatedReleaseUntil: assignment.releaseUntil ?? null,
        }
      : { orderId, agentId, status };
    const run = () =>
      this.hasuraSystemService.executeMutation(mutation, variables);
    // The FK to dedicated_agent_assignments can meet the cap trigger's agent-row
    // locks: retry a 40P01 abort (a single-statement, guarded update).
    const result = assignment ? await runAssignmentWrite(run) : await run();
    const affectedRows = result?.update_orders?.affected_rows ?? 0;
    if (affectedRows !== 1) {
      throw new HttpException(
        {
          message:
            'This order has already been assigned to another agent. Please choose another order.',
          error: 'ALREADY_ASSIGNED',
        },
        HttpStatus.CONFLICT
      );
    }
    return result.update_orders.returning[0];
  }

  /** #594 DEV QA N1: dedicatedClaimAssignment for an open-pool claim; only the cap refusal is final. */
  private async ownClaimDedicatedAssignment(orderId: string, agentId: string): Promise<ClaimAssignment | undefined> {
    try {
      return await this.dedicatedClaimAssignment(orderId, agentId);
    } catch (error) {
      if (this.isClaimAtCapacity(error)) throw error;
      this.logger.warn(
        `dedicated re-check refused an open-pool claim for order ${orderId} agent ${agentId}; plain claim: ${(error as Error)?.message ?? error}`
      );
      return undefined;
    }
  }

  /** The dedicated stamp when the agent holds a live dedicated offer on this order (re-checks AC-E2; may throw the refusal). */
  private async dedicatedClaimAssignment(orderId: string, agentId: string): Promise<ClaimAssignment | undefined> {
    const offer = await this.orderOffersService?.getActiveOfferForAgent(orderId, agentId);
    if (offer?.offer_kind !== 'dedicated') return undefined;
    return this.orderOffersService.dedicatedAcceptAssignment(orderId, agentId);
  }

  /**
   * QA #607 N1: dedicated claim through `dedicated_claim_order`: the agent row
   * lock, the cap count and the guarded assign are one transaction, so two
   * concurrent claims can't both pass the cap. Over the cap -> 409
   * DEDICATED_AT_CAPACITY; no longer claimable -> 409 ALREADY_ASSIGNED.
   */
  private async claimDedicatedOrder(
    orderId: string,
    agentId: string,
    status: string,
    assignment: ClaimAssignment,
    maxActiveOrders: number
  ): Promise<any> {
    const mutation = `
      mutation DedicatedClaimOrder(
        $orderId: uuid!, $agentId: uuid!, $status: String!, $source: String!,
        $assignmentId: uuid, $releaseUntil: timestamptz, $max: Int!, $countOffers: Boolean!
      ) {
        dedicated_claim_order(args: {
          p_order_id: $orderId, p_agent_id: $agentId, p_status: $status,
          p_assignment_source: $source, p_dedicated_assignment_id: $assignmentId,
          p_release_until: $releaseUntil, p_max_active: $max, p_count_offers: $countOffers
        }) {
          id
          order_number
          current_status
          assigned_agent_id
          updated_at
        }
      }
    `;
    const variables = {
      orderId,
      agentId,
      status,
      source: assignment.source,
      assignmentId: assignment.dedicatedAssignmentId,
      releaseUntil: assignment.releaseUntil ?? null,
      max: maxActiveOrders,
      countOffers: assignment.countOffers === true,
    };
    let result: { dedicated_claim_order?: any[] } | null;
    try {
      result = await runAssignmentWrite(() => this.hasuraSystemService.executeMutation(mutation, variables));
    } catch (error: any) {
      const text = `${error?.message ?? ''} ${JSON.stringify(error?.response?.errors ?? '')}`;
      if (text.includes('dedicated_order_cap_exceeded')) {
        throw new HttpException(
          {
            message: 'You already have the maximum number of active orders.',
            error: 'DEDICATED_AT_CAPACITY',
          },
          HttpStatus.CONFLICT
        );
      }
      throw error;
    }
    const row = result?.dedicated_claim_order?.[0];
    if (!row) {
      throw new HttpException(
        {
          message:
            'This order has already been assigned to another agent. Please choose another order.',
          error: 'ALREADY_ASSIGNED',
        },
        HttpStatus.CONFLICT
      );
    }
    return row;
  }

  /**
   * Revert an order back to the open pool after a failed claim (e.g. the hold
   * could not be registered). Only reverts an order that is still assigned to
   * an agent and in `assigned_to_agent` status.
   */
  private async revertOrderAssignment(orderId: string): Promise<void> {
    const mutation = `
      mutation RevertOrderAssignment($orderId: uuid!) {
        update_orders(
          where: {
            _and: [
              { id: { _eq: $orderId } }
              { current_status: { _eq: "assigned_to_agent" } }
            ]
          }
          _set: {
            current_status: "ready_for_pickup",
            assigned_agent_id: null,
            updated_at: "now()"
          }
        ) {
          affected_rows
        }
      }
    `;
    try {
      await this.hasuraSystemService.executeMutation(mutation, { orderId });
    } catch (error) {
      this.logger.error(
        `Failed to revert order assignment for ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  private async createStatusHistoryEntry(
    orderId: string,
    status: string,
    notes: string,
    changedByType: string,
    changedByUserId?: string | null,
    additionalNotes?: string
  ): Promise<void> {
    const finalNotes = additionalNotes ? `${notes}. ${additionalNotes}` : notes;
    await writeOrderStatusHistory(this.hasuraSystemService, {
      orderId,
      status,
      notes: finalNotes,
      changedByType,
      changedByUserId,
    });
  }

  /**
   * Pay-after-confirm holds full GMV like pay-now. Settlement must release that
   * hold even when payment_timing is still pay_at_pickup from checkout.
   */
  private settlesViaClientHoldRelease(order: {
    payment_timing?: string | null;
    pay_after_merchant_confirm?: boolean | null;
    pay_after_agent_assigned?: boolean | null;
  }): boolean {
    if (order.pay_after_merchant_confirm === true) return true;
    if (order.pay_after_agent_assigned === true) return true;
    const timing = order.payment_timing;
    return timing !== 'pay_at_delivery' && timing !== 'pay_at_pickup';
  }

  /**
   * Release item/subtotal client hold, record item payment, distribute item/business commissions.
   * Idempotent via order_holds.item_settlement_completed_at. Call while status is assigned_to_agent (pickup) or picked_up (retry).
   *
   * Concurrency (UAT S-4): the stage is claimed with a compare-and-set lease
   * (`item_settlement_claimed_at`) before any ledger move, and every ledger move carries a
   * once-only idempotency key, so a double tap / agent+client completion / retry sweep can
   * neither double-debit the client nor double-credit the merchant.
   * Retry gate (UAT S-5): a retry no longer bypasses the status check.
   */

  private async hasAvailableInternalAgentForCashDelivery(params: {
    businessLocation: any;
    sellerCountry: string;
    currency: string;
  }): Promise<boolean> {
    if (!this.eligibleAgentsQueryService) return true;
    const lat =
      params.businessLocation?.address?.latitude != null
        ? Number(params.businessLocation.address.latitude)
        : null;
    const lon =
      params.businessLocation?.address?.longitude != null
        ? Number(params.businessLocation.address.longitude)
        : null;
    if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return false;
    }
    const radiusKm = await this.deliveryConfigService.getDeliveryAvailabilityRadiusKm(
      normalizeDeliveryCountryCode(params.sellerCountry)
    );
    const candidates = await this.eligibleAgentsQueryService.findEligibleAgents({
      originLat: lat,
      originLon: lon,
      targetCountry: params.sellerCountry,
      targetState: params.businessLocation?.address?.state ?? '',
      internalOnly: true,
      maxDistanceKm: radiusKm,
    });
    if (candidates.length === 0) return false;
    if (!this.agentCashLedgerService) return true;
    const blocked = await this.agentCashLedgerService.getBlockedAgentIds(
      candidates.map((c) => c.agentId),
      params.currency || 'XAF'
    );
    return candidates.some((c) => !blocked.has(c.agentId));
  }

  /**
   * Cash at Delivery pickup step (agent): assigned internal agent confirms paying
   * the merchant's exact earnings (business_net_total) in cash at pickup. Idempotent.
   */
  async confirmMerchantCashPaidByAgent(orderId: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can confirm paying merchant cash'
    );
    const agent = this.requireAgentRecord(user);
    if (!agent.is_internal) {
      throw new HttpException(
        'Only internal delivery agents can handle Cash at Delivery orders',
        HttpStatus.FORBIDDEN
      );
    }
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (!isCashAtDeliveryOrder(order)) {
      throw new HttpException(
        'This action is only valid for Cash at Delivery orders',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'Only the assigned agent can confirm merchant cash payment',
        HttpStatus.FORBIDDEN
      );
    }
    const allowedStatuses = ['assigned_to_agent', 'picked_up', 'out_for_delivery', 'complete'];
    if (!allowedStatuses.includes(order.current_status)) {
      throw new HttpException(
        `Cannot confirm merchant cash payment in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    const merchantCash = resolveOrderMerchantCashAmount(order as any);
    if ((order as any).merchant_cash_paid_at) {
      return {
        success: true,
        already_confirmed: true,
        order_id: order.id,
        merchant_cash_amount: merchantCash,
        merchant_cash_paid_at: (order as any).merchant_cash_paid_at,
      };
    }
    const nowIso = new Date().toISOString();
    await this.hasuraSystemService.executeMutation(
      `mutation ConfirmMerchantCashPaid($id: uuid!, $at: timestamptz!, $userId: uuid!, $amount: numeric!) {
        update_orders(
          where: { id: { _eq: $id }, merchant_cash_paid_at: { _is_null: true } }
          _set: {
            merchant_cash_paid_at: $at
            merchant_cash_paid_by_user_id: $userId
            merchant_cash_amount: $amount
          }
        ) { affected_rows }
      }`,
      {
        id: order.id,
        at: nowIso,
        userId: user.id,
        amount: merchantCash,
      }
    );
    await this.createStatusHistoryEntry(
      order.id,
      order.current_status,
      `Internal agent confirmed paying ${merchantCash} ${order.currency || 'XAF'} in cash to merchant`,
      'agent',
      user.id
    );
    return {
      success: true,
      already_confirmed: false,
      order_id: order.id,
      merchant_cash_amount: merchantCash,
      merchant_cash_paid_at: nowIso,
    };
  }

  /**
   * Cash at Delivery pickup step (merchant/delegate): business owner or authorized
   * delegate confirms receiving their exact cash earnings from the internal agent. Idempotent.
   */
  async confirmMerchantCashReceived(
    orderId: string,
    actor?: AuthorizedBusinessActor
  ) {
    const actorUserIdFromAccess = await this.requireBusinessOrderAccess(
      orderId,
      'Only business users can confirm cash receipt from the delivery agent',
      'You are not authorized to confirm cash receipt for this order',
      actor
    );
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (!isCashAtDeliveryOrder(order)) {
      throw new HttpException(
        'This action is only valid for Cash at Delivery orders',
        HttpStatus.BAD_REQUEST
      );
    }
    const allowedStatuses = ['assigned_to_agent', 'picked_up', 'out_for_delivery', 'complete'];
    if (!allowedStatuses.includes(order.current_status)) {
      throw new HttpException(
        `Cannot confirm cash receipt in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    const actorUserId = actor?.userId ?? (typeof actorUserIdFromAccess === 'string' ? actorUserIdFromAccess : (await this.hasuraUserService.getUser()).id);
    const merchantCash = resolveOrderMerchantCashAmount(order as any);
    if ((order as any).merchant_cash_received_at) {
      return {
        success: true,
        already_confirmed: true,
        order_id: order.id,
        merchant_cash_amount: merchantCash,
        merchant_cash_received_at: (order as any).merchant_cash_received_at,
      };
    }
    const nowIso = new Date().toISOString();
    await this.hasuraSystemService.executeMutation(
      `mutation ConfirmMerchantCashReceived($id: uuid!, $at: timestamptz!, $userId: uuid!, $amount: numeric!) {
        update_orders(
          where: { id: { _eq: $id }, merchant_cash_received_at: { _is_null: true } }
          _set: {
            merchant_cash_received_at: $at
            merchant_cash_received_by_user_id: $userId
            merchant_cash_amount: $amount
          }
        ) { affected_rows }
      }`,
      {
        id: order.id,
        at: nowIso,
        userId: actorUserId,
        amount: merchantCash,
      }
    );
    await this.createStatusHistoryEntry(
      order.id,
      order.current_status,
      `Merchant confirmed receiving ${merchantCash} ${order.currency || 'XAF'} in cash from internal agent`,
      'business',
      actorUserId
    );
    return {
      success: true,
      already_confirmed: false,
      order_id: order.id,
      merchant_cash_amount: merchantCash,
      merchant_cash_received_at: nowIso,
    };
  }

  /**
   * Post-settlement steps shared by cash and doorstep Mobile Money completion.
   * Runs only for a newly settled order, so replays do not retroactively pay
   * historical orders. Each step is independent; failures are alerted.
   */
  private async runCashDeliverySettlementSideEffects(order: {
    id: string;
  }): Promise<void> {
    const steps: Array<[string, () => Promise<unknown>]> = [
      [
        'partner payout',
        () =>
          this.commissionsService.distributeCashDeliveryPartnerCommissions(
            order.id
          ),
      ],
      [
        'referral commission',
        () =>
          this.commissionsService.accruePortfolioForCompletedOrder(order.id),
      ],
      ['hold closure', () => this.closeCashDeliveryHold(order.id)],
    ];
    for (const [name, step] of steps) {
      try {
        await step();
      } catch (error: any) {
        reportMoneyAnomaly(
          this.logger,
          'cash_delivery_settlement_failed',
          'Cash at Delivery ' +
            name +
            ' failed for order ' +
            order.id +
            ': ' +
            String(error?.message ?? error),
          { orderId: order.id, step: name }
        );
      }
    }
  }

  /** Close the bookkeeping hold without moving wallet funds. */
  private async closeCashDeliveryHold(orderId: string): Promise<void> {
    const now = new Date().toISOString();
    const result = await this.hasuraSystemService.executeMutation<{
      update_order_holds: { affected_rows: number } | null;
    }>(
      'mutation CloseCashDeliveryHold($orderId: uuid!, $set: order_holds_set_input!) { ' +
        'update_order_holds(where: { order_id: { _eq: $orderId }, status: { _eq: active }, ' +
        'order: { payment_method: { _eq: "cash_at_delivery" }, current_status: { _eq: complete }, ' +
        'payment_status: { _eq: "paid" } } }, _set: $set) { affected_rows } }',
      {
        orderId,
        set: {
          status: 'completed',
          item_settlement_completed_at: now,
          delivery_settlement_completed_at: now,
          client_hold_amount: 0,
          delivery_fees: 0,
        },
      }
    );
    if (!result?.update_order_holds) {
      throw new Error('Could not close order hold for order ' + orderId);
    }
  }

  /**
   * Cash at Delivery completion step (agent): assigned internal agent confirms
   * collecting the full cash total (Y) from the client at delivery, marks the order
   * complete, skips all wallet payouts (no double payout), and records Rendasua's
   * share in agent_cash_ledger idempotently.
   */
  async collectClientCashAndCompleteDelivery(orderId: string, notes?: string) {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(
      user,
      'agent',
      'Only agent users can complete Cash at Delivery orders'
    );
    const agent = this.requireAgentRecord(user);
    if (!agent.is_internal) {
      throw new HttpException(
        'Only internal delivery agents can complete Cash at Delivery orders',
        HttpStatus.FORBIDDEN
      );
    }
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (!isCashAtDeliveryOrder(order)) {
      throw new HttpException(
        'This action is only valid for Cash at Delivery orders',
        HttpStatus.BAD_REQUEST
      );
    }
    if (order.assigned_agent_id !== agent.id) {
      throw new HttpException(
        'Only the assigned agent can complete this Cash at Delivery order',
        HttpStatus.FORBIDDEN
      );
    }

    // Compute exact money split using CommissionsService so agent delivery pay matches config.
    const commBreakdown = await this.commissionsService.calculateCommissions(order);
    const agentDeliveryPay =
      (Number(commBreakdown.baseDeliveryFee?.agent) || 0) +
      (Number(commBreakdown.perKmDeliveryFee?.agent) || 0);
    const merchantCashPaid = resolveOrderMerchantCashAmount(order as any);
    const breakdown = computeCashAtDeliveryBreakdown({
      currency: order.currency || 'XAF',
      totalAmount: Number(order.total_amount) || 0,
      businessNetTotal: merchantCashPaid,
      commissionAmount: Number((order as any).commission_amount) || 0,
      serviceFee: Number((order as any).service_fee) || 0,
      baseDeliveryFee: Number(order.base_delivery_fee) || 0,
      perKmDeliveryFee: Number(order.per_km_delivery_fee) || 0,
      agentDeliveryPay,
      taxAmount: Number(order.tax_amount) || 0,
      itemTaxAmount: Number((order as any).item_tax_amount) || 0,
    });

    if ((order as any).delivery_confirmation_method === 'agent_momo_delivery') {
      throw cashDeliveryMobilePaymentReceivedError();
    }

    if (order.current_status === 'complete') {
      if (this.agentCashLedgerService) {
        await this.agentCashLedgerService.recordDeliveryOwed({
          agentId: agent.id,
          orderId: order.id,
          breakdown,
          recordedByUserId: user.id,
          notes,
        });
      }
      return {
        success: true,
        already_completed: true,
        order,
        breakdown,
        message: 'Cash at Delivery order already completed',
      };
    }

    const completableStatuses = ['out_for_delivery', AWAITING_CLIENT_CONFIRMATION];
    if (!completableStatuses.includes(order.current_status)) {
      throw new HttpException(
        `Cannot collect cash and complete delivery in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }

    const nowIso = new Date().toISOString();
    let stampResult: any;
    try {
      stampResult = await this.hasuraSystemService.executeMutation(
        `mutation StampCashAtDeliveryCollected($id: uuid!, $at: timestamptz!, $userId: uuid!) {
          update_orders(
            where: { id: { _eq: $id }, current_status: { _in: [out_for_delivery, awaiting_client_confirmation] } }
            _set: {
              current_status: complete
              payment_status: "paid"
              cash_collected_at: $at
              cash_collected_by_user_id: $userId
              delivery_confirmation_method: "agent_cash_delivery"
              delivered_at: $at
              completed_at: $at
              client_confirmed_at: $at
            }
          ) { affected_rows }
        }`,
        {
          id: order.id,
          at: nowIso,
          userId: user.id,
        }
      );
    } catch (error: any) {
      if (String(error?.message ?? error).includes('CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED')) {
        throw cashDeliveryMobilePaymentReceivedError();
      }
      throw error;
    }
    const affectedRows = Number(stampResult?.update_orders?.affected_rows ?? 0);
    const lostCompletionRace = affectedRows === 0;
    const refreshedOrder = await this.getOrderDetails(order.id);
    if (
      lostCompletionRace &&
      (!refreshedOrder ||
        refreshedOrder.current_status !== 'complete' ||
        (refreshedOrder as any).delivery_confirmation_method !== 'agent_cash_delivery')
    ) {
      if ((refreshedOrder as any)?.delivery_confirmation_method === 'agent_momo_delivery') {
        throw cashDeliveryMobilePaymentReceivedError();
      }
      throw new HttpException(
        'The order changed before cash collection was confirmed. Refresh the order and try again.',
        HttpStatus.CONFLICT
      );
    }
    const updatedOrder = refreshedOrder ?? {
      ...order,
      current_status: 'complete',
      payment_status: 'paid',
    };

    if (this.agentCashLedgerService) {
      await this.agentCashLedgerService.recordDeliveryOwed({
        agentId: agent.id,
        orderId: order.id,
        breakdown,
        recordedByUserId: user.id,
        notes,
      });
    }

    if (!lostCompletionRace) {
      await this.runCashDeliverySettlementSideEffects(order);
    }

    if (lostCompletionRace) {
      return {
        success: true,
        already_completed: true,
        order: updatedOrder,
        breakdown,
        message: 'Delivery already completed',
      };
    }

    await this.createStatusHistoryEntry(
      order.id,
      'complete',
      `Order completed by internal agent — collected ${breakdown.clientCashCollected} ${breakdown.currency} in cash`,
      'agent',
      user.id,
      notes
    );

    try {
      await this.updateInventoryOnCompletion(order.order_items || []);
    } catch (error: any) {
      this.logger.error(
        `Failed to update inventory after Cash at Delivery completion: ${error.message}`
      );
    }
    try {
      if (order.client?.user_id) {
        await this.pdfService.generateReceipt(order.id, order.client.user_id);
      }
    } catch (error: any) {
      this.logger.error(
        `Failed to generate receipt after Cash at Delivery completion: ${error.message}`
      );
    }

    return {
      success: true,
      already_completed: false,
      order: updatedOrder,
      breakdown,
      message: 'Cash at Delivery completed successfully',
    };
  }


  async processOrderPayment(
    orderId: string,
    options?: { skipClientLedgerMovements?: boolean; isRetry?: boolean }
  ): Promise<SettlementOutcome> {
    const order = await this.getOrderDetails(orderId);
    if (
      !order ||
      !order.business?.user_id ||
      !order.client_id ||
      !order.client?.user_id
    ) {
      throw new HttpException(
        'Order, business user, or client not found',
        HttpStatus.BAD_REQUEST
      );
    }

    if (isCashAtDeliveryOrder(order)) {
      return 'settled';
    }

    const preHold = await this.getOrCreateOrderHold(orderId);
    if (preHold.item_settlement_completed_at) {
      return 'settled';
    }

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | 'pay_at_pickup'
      | undefined;
    const fulfillment = (order as any).fulfillment_method as string | undefined;
    const itemStatuses =
      paymentTiming === 'pay_at_delivery'
        ? [
            'assigned_to_agent',
            'picked_up',
            'out_for_delivery',
            AWAITING_CLIENT_CONFIRMATION,
            PENDING_AUTO_COMPLETE,
            'complete',
          ]
        : paymentTiming === 'pay_at_pickup' || fulfillment === 'pickup'
          ? ['ready_for_pickup', 'complete']
          : fulfillment === 'shipping'
            ? ['shipped', 'in_delivery', 'complete']
            : [
                'assigned_to_agent',
                'picked_up',
                'out_for_delivery',
                AWAITING_CLIENT_CONFIRMATION,
                PENDING_AUTO_COMPLETE,
                'complete',
              ];
    if (options?.isRetry === true) {
      // A queued retry runs after the order has moved on, so it may see later statuses,
      // but never a cancelled / failed / refunded order (no merchant payout then).
      if (!this.isRetrySettleableStatus(order.current_status, itemStatuses)) {
        return this.dropRetryForUnsettleableOrder(preHold.id, 'item', order);
      }
    } else if (!itemStatuses.includes(order.current_status)) {
      throw new HttpException(
        `Item settlement requires ${itemStatuses.join(' or ')}; got ${order.current_status}`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (!(await this.claimSettlementStage(preHold.id, 'item'))) {
      this.logger.warn(
        `settlement_in_progress stage=item order=${order.order_number} orderId=${orderId}: another worker holds the lease`
      );
      return 'in_progress';
    }

    let finished = false;
    try {
      // Re-read after winning the claim so we act on the freshest hold amounts.
      const orderHold = await this.getOrCreateOrderHold(orderId);
      if (orderHold.item_settlement_completed_at) {
        finished = true;
        return 'settled';
      }

      const subtotalPortion = Number(orderHold.client_hold_amount);
      const skipClient = options?.skipClientLedgerMovements === true;
      if (skipClient) {
        await this.applyPaidDepositForExternalSettlement(order);
      }

      if (subtotalPortion > 0 && !skipClient) {
        const clientAccount = await this.hasuraSystemService.getAccount(
          order.client.user_id,
          order.currency
        );
        if (!clientAccount) {
          throw new HttpException(
            'Client account not found',
            HttpStatus.NOT_FOUND
          );
        }
        try {
          if (this.settlesViaClientHoldRelease(order as any)) {
            this.assertLedgerMove(
              await this.releaseClientSettlementHold({
                accountId: clientAccount.id,
                orderId,
                amount: subtotalPortion,
                memo: `Hold released for order ${order.order_number} (items)`,
                idempotencyKey: this.settlementKey('item', 'release', orderId),
              }),
              'item hold release',
              order
            );
            this.assertLedgerMove(
              await this.accountsService.registerTransaction({
                accountId: clientAccount.id,
                amount: subtotalPortion,
                transactionType: 'payment',
                memo: `Order item payment for order ${order.order_number}`,
                referenceId: orderId,
                idempotencyKey: this.settlementKey('item', 'payment', orderId),
              }),
              'item payment',
              order
            );
          } else {
            // Classic PAD/PAP: release deposit hold, then debit full GMV.
            await this.releasePaidDepositHoldIfNeeded(order, clientAccount.id);
            this.assertLedgerMove(
              await this.accountsService.registerTransaction({
                accountId: clientAccount.id,
                amount: subtotalPortion,
                transactionType: 'payment',
                memo: `Order item payment for order ${order.order_number} (${remainderTimingLabel(order)})`,
                referenceId: orderId,
                idempotencyKey: this.settlementKey('item', 'payment', orderId),
              }),
              'item payment',
              order
            );
          }
        } catch (error: any) {
          // Never pay the merchant when the client side did not move.
          return this.queueSettlementRetryOrRethrow(
            orderHold.id,
            'item',
            order,
            error
          );
        }
      }

      // Client movements are done-once: persist that they are done *before*
      // distributing commissions so a retry after a distribution failure does not
      // release/debit the client a second time (the idempotency keys back this up).
      if (subtotalPortion > 0) {
        await this.updateOrderHold(orderHold.id, { client_hold_amount: 0 });
      }

      try {
        await this.commissionsService.distributeItemCommissions(order);
      } catch (error: any) {
        // The client side is already settled (hold zeroed above). Do not stamp
        // item_settlement_completed_at; queue a retry instead of failing the request.
        // payCommission is once-only per recipient (idempotency key), so a retry is safe.
        return this.queueSettlementRetryOrRethrow(
          orderHold.id,
          'item',
          order,
          error
        );
      }

      await this.updateOrderHold(orderHold.id, {
        client_hold_amount: 0,
        item_settlement_completed_at: new Date().toISOString(),
      });
      finished = true;
      return 'settled';
    } finally {
      if (!finished) await this.releaseSettlementClaim(preHold.id, 'item');
    }
  }

  /**
   * Release agent hold and delivery client hold, record delivery payment, distribute delivery commissions.
   * Idempotent via order_holds.delivery_settlement_completed_at. Call while out_for_delivery (before complete) or complete (retry).
   * Same lease + idempotency-key + retry status-gate guarantees as processOrderPayment.
   */
  async processOrderDeliveryPayment(
    orderId: string,
    options?: { skipClientLedgerMovements?: boolean; isRetry?: boolean }
  ): Promise<SettlementOutcome> {
    const order = await this.getOrderDetails(orderId);
    if (
      !order ||
      !order.business?.user_id ||
      !order.client_id ||
      !order.client?.user_id
    ) {
      throw new HttpException(
        'Order, business user, or client not found',
        HttpStatus.BAD_REQUEST
      );
    }

    if (isCashAtDeliveryOrder(order)) {
      return 'settled';
    }

    const preHold = await this.getOrCreateOrderHold(orderId);
    if (preHold.delivery_settlement_completed_at) {
      return 'settled';
    }

    if (!preHold.item_settlement_completed_at) {
      if (await this.isSettlementStageQueued(preHold.id, 'item')) {
        // Item payout is queued for retry; the retry job runs delivery settlement
        // once it succeeds. Do not block order completion on it.
        this.logger.warn(
          `settlement_deferred stage=delivery order=${order.order_number} orderId=${orderId}: item settlement is queued for retry`
        );
        return 'queued_for_retry';
      }
      throw new HttpException(
        'Item settlement must complete before delivery settlement',
        HttpStatus.BAD_REQUEST
      );
    }

    const paymentTiming = (order as any).payment_timing as
      | 'pay_now'
      | 'pay_at_delivery'
      | 'pay_at_pickup'
      | undefined;

    const fulfillment = (order as any).fulfillment_method as string | undefined;
    const deliveryStatuses =
      paymentTiming === 'pay_at_pickup' || fulfillment === 'pickup'
        ? ['ready_for_pickup', 'complete']
        : fulfillment === 'shipping'
          ? ['shipped', 'in_delivery', 'complete']
          : [
              'out_for_delivery',
              AWAITING_CLIENT_CONFIRMATION,
              PENDING_AUTO_COMPLETE,
              'complete',
            ];
    if (options?.isRetry === true) {
      if (
        !this.isRetrySettleableStatus(order.current_status, deliveryStatuses)
      ) {
        return this.dropRetryForUnsettleableOrder(
          preHold.id,
          'delivery',
          order
        );
      }
    } else if (!deliveryStatuses.includes(order.current_status)) {
      throw new HttpException(
        `Delivery settlement requires out_for_delivery or complete; got ${order.current_status}`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (!(await this.claimSettlementStage(preHold.id, 'delivery'))) {
      this.logger.warn(
        `settlement_in_progress stage=delivery order=${order.order_number} orderId=${orderId}: another worker holds the lease`
      );
      return 'in_progress';
    }

    let finished = false;
    try {
      const orderHold = await this.getOrCreateOrderHold(orderId);
      if (orderHold.delivery_settlement_completed_at) {
        finished = true;
        return 'settled';
      }

      try {
        await this.moveDeliveryLedger(order, orderHold, options);
      } catch (error: any) {
        if (error instanceof HttpException) throw error;
        return this.queueSettlementRetryOrRethrow(
          orderHold.id,
          'delivery',
          order,
          error
        );
      }

      if ((order as any).fulfillment_method === 'shipping') {
        await this.payMerchantShippingFee(order, Number(orderHold.delivery_fees));
      } else {
        // Agent hold release and client delivery movements are done-once: persist that
        // they are done before distributing delivery commissions so a retry does not
        // release/debit twice. (Shipping keeps its previous flow: it needs
        // delivery_fees to pay the merchant.)
        await this.updateOrderHold(orderHold.id, {
          agent_hold_amount: 0,
          delivery_fees: 0,
        });
        try {
          await this.commissionsService.distributeDeliveryCommissions(order);
        } catch (error: any) {
          // delivery_settlement_completed_at stays unset; queue a retry instead of
          // failing the delivery completion.
          return this.queueSettlementRetryOrRethrow(
            orderHold.id,
            'delivery',
            order,
            error
          );
        }
      }

      await this.updateOrderHold(orderHold.id, {
        delivery_fees: 0,
        status: 'completed',
        delivery_settlement_completed_at: new Date().toISOString(),
      });
      finished = true;
      return 'settled';
    } finally {
      if (!finished) await this.releaseSettlementClaim(preHold.id, 'delivery');
    }
  }

  /** Agent hold release + client delivery-fee release/payment, each once-only and result-checked. */
  private async moveDeliveryLedger(
    order: Orders,
    orderHold: OrderHoldWithSettlement,
    options?: { skipClientLedgerMovements?: boolean }
  ): Promise<void> {
    const orderId = order.id;
    if (order.assigned_agent) {
      const agentAccount = await this.hasuraSystemService.getAccount(
        order.assigned_agent.user_id,
        order.currency
      );
      const agentHoldAmt = Number(orderHold.agent_hold_amount);
      if (agentAccount && agentHoldAmt > 0) {
        // Atomic: min(net held, agent_hold_amount) under the account row lock; a
        // settlement retry (or a racing reconciler) finds the net at 0 and credits
        // nothing. Replaces the settlement-keyed full-amount release.
        this.assertLedgerMove(
          await releaseAgentOrderHold(this.hasuraSystemService, {
            accountId: agentAccount.id,
            orderId,
            cap: agentHoldAmt,
            memo: `Hold released for order ${order.order_number}`,
          }),
          'agent hold release',
          order
        );
      }
    }

    const skipClient = options?.skipClientLedgerMovements === true;
    const deliveryAmt = Number(orderHold.delivery_fees);
    if (deliveryAmt <= 0) return;

    const viaHoldRelease = this.settlesViaClientHoldRelease(order as any);
    if (!viaHoldRelease && skipClient) return;
    const clientAccount = await this.hasuraSystemService.getAccount(
      order.client!.user_id,
      order.currency
    );
    if (!clientAccount) {
      throw new HttpException('Client account not found', HttpStatus.NOT_FOUND);
    }
    if (viaHoldRelease) {
      this.assertLedgerMove(
        await this.releaseClientSettlementHold({
          accountId: clientAccount.id,
          orderId,
          amount: deliveryAmt,
          memo: `Hold released for order ${order.order_number} delivery fee`,
          idempotencyKey: this.settlementKey(
            'delivery',
            'client-release',
            orderId
          ),
        }),
        'delivery hold release',
        order
      );
    }
    this.assertLedgerMove(
      await this.accountsService.registerTransaction({
        accountId: clientAccount.id,
        amount: deliveryAmt,
        transactionType: 'payment',
        memo: viaHoldRelease
          ? `Order delivery payment for order ${order.order_number}`
          : `Order delivery payment for order ${order.order_number} (pay at delivery)`,
        referenceId: orderId,
        idempotencyKey: this.settlementKey('delivery', 'client-payment', orderId),
      }),
      'delivery payment',
      order
    );
  }

  private settlementKey(
    stage: SettlementStage,
    step: string,
    orderId: string
  ): string {
    return `settle:${stage}:${step}:${orderId}`;
  }

  /**
   * Agent drop: release the agent's hold for this order through release_agent_order_hold
   * (min(net held, agent_hold_amount), atomic under the account row lock). The old write
   * had no idempotency key and released the full agent_hold_amount, so it could
   * double-release against the reconciler or a retried drop. A failure is a money alert;
   * the drop itself still succeeds, as before.
   */
  private async releaseDroppedAgentHold(
    order: { id: string; order_number: string },
    accountId: string,
    amount: number
  ): Promise<void> {
    const dropRelease = await releaseAgentOrderHold(this.hasuraSystemService, {
      accountId,
      orderId: order.id,
      cap: Number(amount || 0),
      memo: `Hold released for order ${order.order_number}. Order dropped by agent and made available for other agents.`,
    });
    if (!dropRelease.success) {
      reportMoneyAnomaly(
        this.logger,
        AGENT_HOLD_RELEASE_FAILED_MARKER,
        `Agent hold not released on drop of order ${order.order_number}: ${dropRelease.error}`,
        { orderId: order.id, accountId, path: 'drop' }
      );
    }
  }

  /** A ledger move that did not succeed must stop settlement (never pay the merchant on top of it). */
  private assertLedgerMove(
    result: { success?: boolean; error?: string } | undefined,
    label: string,
    order: { order_number: string }
  ): void {
    if (!result?.success) {
      throw new Error(
        `Settlement ${label} failed for order ${order.order_number}: ${result?.error ?? 'unknown error'}`
      );
    }
  }

  /**
   * Release the requested amount, or only what is still withheld for this order.
   * Shared withheld can already have been consumed by another release.
   */
  private async releaseClientSettlementHold(params: {
    accountId: string;
    orderId: string;
    amount: number;
    memo: string;
    idempotencyKey: string;
  }): Promise<{ success?: boolean; error?: string }> {
    // QA B2: the first attempt used to release the full requested amount and only
    // checked this order's own outstanding hold after an insufficient-funds failure,
    // so an order whose hold is missing or short silently took other orders' withheld
    // whenever the shared pool covered it. Cap the first attempt at the order's own net.
    // A short hold goes straight to the #509 short-hold path, which only releases
    // when available + this order's net covers the payment and otherwise keeps it locked.
    const netHeld = await this.netHoldAmountForOrder(
      params.accountId,
      params.orderId
    );
    if (netHeld <= 0) return this.skipUnheldRelease(params);
    if (netHeld < Number(params.amount.toFixed(2))) {
      return this.releaseRemainingOrderHold(params);
    }
    const attempted = await this.registerHoldRelease(params, params.amount);
    if (attempted?.success || !this.isInsufficientFundsError(attempted?.error)) {
      return attempted;
    }
    try {
      return await this.releaseRemainingOrderHold(params);
    } catch {
      return attempted;
    }
  }

  private isInsufficientFundsError(error?: string): boolean {
    return (error ?? '').toLowerCase().includes('insufficient funds');
  }

  private async releaseRemainingOrderHold(params: {
    accountId: string;
    orderId: string;
    amount: number;
    memo: string;
    idempotencyKey: string;
  }): Promise<{ success?: boolean; error?: string }> {
    const netHeld = await this.netHoldAmountForOrder(
      params.accountId,
      params.orderId
    );
    if (netHeld <= 0) return this.skipUnheldRelease(params);
    const balance = await this.accountsService.getAccountBalance(params.accountId);
    if (!balance) throw new Error('account balance unavailable');
    return this.settleShortClientHold(params, {
      netHeld,
      available: Number(balance.availableBalance ?? 0),
      withheld: Number(balance.withheldBalance ?? 0),
    });
  }

  private settleShortClientHold(
    params: {
      orderId: string;
      amount: number;
      accountId: string;
      memo: string;
      idempotencyKey: string;
    },
    balances: { netHeld: number; available: number; withheld: number }
  ): Promise<{ success?: boolean; error?: string }> | { success?: boolean; error?: string } {
    const needed = Number(
      Math.min(params.amount, Math.max(balances.netHeld, 0)).toFixed(2)
    );
    if (needed <= 0 || balances.withheld <= 0) {
      return this.skipUnheldRelease(params);
    }
    if (balances.withheld < needed) {
      // The leftover withheld may belong to other orders: never use it here.
      return balances.available >= params.amount
        ? this.skipConsumedHoldRelease(params, balances.withheld)
        : this.keepShortHoldLocked(params, balances.netHeld);
    }
    return this.releaseCollectableHold(params, balances, needed);
  }

  private releaseCollectableHold(
    params: {
      orderId: string;
      amount: number;
      accountId: string;
      memo: string;
      idempotencyKey: string;
    },
    balances: { netHeld: number; available: number; withheld: number },
    needed: number
  ): Promise<{ success?: boolean; error?: string }> | { success?: boolean; error?: string } {
    const releasable = Number(Math.min(needed, balances.withheld).toFixed(2));
    const covered = Number((balances.available + releasable).toFixed(2));
    if (covered >= Number(params.amount.toFixed(2))) {
      return this.registerHoldRelease(params, releasable);
    }
    return this.keepShortHoldLocked(params, balances.netHeld);
  }

  /** No ledger hold: the following payment debits whatever is in available. */
  private skipUnheldRelease(params: {
    orderId: string;
    amount: number;
  }): { success: true } {
    this.logger.warn(
      `settlement_skip_unheld_release orderId=${params.orderId} requested=${params.amount}: debiting available`
    );
    return { success: true };
  }

  /**
   * This order still has a ledger hold, but another release already spent the
   * shared withheld pool. Do not take leftover withheld that belongs elsewhere.
   */
  private skipConsumedHoldRelease(
    params: { orderId: string; amount: number },
    withheld: number
  ): { success: true } {
    this.logger.warn(
      `settlement_skip_consumed_hold orderId=${params.orderId} requested=${params.amount} withheld=${withheld}: debiting available`
    );
    return { success: true };
  }

  /**
   * A short ledger hold must stay withheld when available cannot cover the
   * payment after the release. Otherwise the customer can withdraw it and
   * the queued retry never collects.
   */
  private keepShortHoldLocked(
    params: { orderId: string; amount: number },
    netHeld: number
  ): { success: false; error: string } {
    this.logger.warn(
      `settlement_keep_short_hold orderId=${params.orderId} netHeld=${netHeld} requested=${params.amount}`
    );
    return {
      success: false,
      error: 'Insufficient funds for this transaction',
    };
  }

  private async registerHoldRelease(
    params: {
      accountId: string;
      orderId: string;
      memo: string;
      idempotencyKey: string;
    },
    amount: number
  ): Promise<{ success?: boolean; error?: string }> {
    return this.accountsService.registerTransaction({
      accountId: params.accountId,
      amount,
      transactionType: 'release',
      memo: params.memo,
      referenceId: params.orderId,
      idempotencyKey: params.idempotencyKey,
    });
  }

  private async netHoldAmountForOrder(
    accountId: string,
    orderId: string
  ): Promise<number> {
    const held = await this.sumHoldAmountForOrder(accountId, orderId);
    const released = await this.sumHoldAmountForOrder(
      accountId,
      orderId,
      'release'
    );
    return Number((held - released).toFixed(2));
  }

  /** Retries may see post-completion statuses, but never cancelled/failed/refunded orders. */
  private isRetrySettleableStatus(
    status: string,
    gateStatuses: string[]
  ): boolean {
    return (
      gateStatuses.includes(status) || RETRY_SETTLEABLE_STATUSES.includes(status)
    );
  }

  /**
   * Compare-and-set lease on the settlement stage. Only one caller wins; a lease older
   * than SETTLEMENT_CLAIM_LEASE_MINUTES is treated as abandoned and can be re-claimed
   * (the ledger idempotency keys keep a re-claim safe).
   */
  private async claimSettlementStage(
    orderHoldId: string,
    stage: SettlementStage
  ): Promise<boolean> {
    const column = `${stage}_settlement_claimed_at`;
    const completed = `${stage}_settlement_completed_at`;
    const now = new Date();
    const staleBefore = new Date(
      now.getTime() - SETTLEMENT_CLAIM_LEASE_MINUTES * 60_000
    ).toISOString();
    const result = await this.hasuraSystemService.executeMutation(
      `mutation ClaimSettlementStage($id: uuid!, $now: timestamptz!, $staleBefore: timestamptz!) {
        update_order_holds(
          where: {
            id: { _eq: $id }
            ${completed}: { _is_null: true }
            _or: [
              { ${column}: { _is_null: true } }
              { ${column}: { _lt: $staleBefore } }
            ]
          }
          _set: { ${column}: $now }
        ) { affected_rows }
      }`,
      { id: orderHoldId, now: now.toISOString(), staleBefore }
    );
    return (result?.update_order_holds?.affected_rows ?? 0) === 1;
  }

  private async releaseSettlementClaim(
    orderHoldId: string,
    stage: SettlementStage
  ): Promise<void> {
    const column = `${stage}_settlement_claimed_at`;
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation ReleaseSettlementClaim($id: uuid!) {
          update_order_holds_by_pk(pk_columns: { id: $id }, _set: { ${column}: null }) { id }
        }`,
        { id: orderHoldId }
      );
    } catch (error: any) {
      // The lease expires on its own; just make it visible.
      this.logger.warn(
        `Could not release settlement claim stage=${stage} hold=${orderHoldId}: ${error?.message}`
      );
    }
  }

  /**
   * A queued retry found the order cancelled/failed/refunded: do not pay anyone,
   * clear the retry row so it does not loop, and alert for manual review.
   */
  private async dropRetryForUnsettleableOrder(
    orderHoldId: string,
    stage: SettlementStage,
    order: { id: string; order_number: string; current_status: string }
  ): Promise<SettlementOutcome> {
    reportMoneyAnomaly(
      this.logger,
      'settlement_retry_dropped_unsettleable_order',
      `stage=${stage} order=${order.order_number} orderId=${order.id} status=${order.current_status}: retry refused, no payout made; reconcile manually`,
      { orderId: order.id, stage, status: order.current_status }
    );
    await this.clearSettlementFailure(orderHoldId);
    return 'not_settleable';
  }

  /**
   * Record a failed commission distribution on the order hold and schedule a retry
   * (see OrderSettlementRetryService). The order itself keeps progressing/completing.
   * If the failure cannot be recorded we rethrow the original error (fail loud) rather
   * than lose track of an unpaid settlement.
   */
  private async queueSettlementRetryOrRethrow(
    orderHoldId: string,
    stage: SettlementStage,
    order: { id: string; order_number: string },
    error: any
  ): Promise<SettlementOutcome> {
    try {
      const recorded = await this.recordSettlementFailure(
        orderHoldId,
        stage,
        order,
        error
      );
      this.reportQueuedSettlementFailure(stage, order, error, recorded);
    } catch (recordError: any) {
      this.reportSettlementQueueWriteFailure(stage, order, error, recordError);
      throw error;
    }
    return 'queued_for_retry';
  }

  private reportQueuedSettlementFailure(
    stage: SettlementStage,
    order: { id: string; order_number: string },
    error: any,
    recorded: { alreadyExhausted: boolean }
  ): void {
    const detail = `stage=${stage} order=${order.order_number} orderId=${order.id}: ${error?.message}`;
    if (recorded.alreadyExhausted) {
      this.logger.warn(`settlement_failed_after_exhaustion ${detail}`);
      return;
    }
    reportMoneyAnomaly(this.logger, 'settlement_failed', detail, {
      orderId: order.id,
      stage,
    });
  }

  private reportSettlementQueueWriteFailure(
    stage: SettlementStage,
    order: { id: string; order_number: string },
    error: any,
    recordError: any
  ): void {
    reportMoneyAnomaly(
      this.logger,
      'settlement_failed',
      `stage=${stage} order=${order.order_number} orderId=${order.id}: ${error?.message}`,
      { orderId: order.id, stage }
    );
    reportMoneyAnomaly(
      this.logger,
      'settlement_retry_queue_failed',
      `stage=${stage} order=${order.order_number} orderId=${order.id}: could not queue retry (${recordError?.message}); failing the request`,
      { orderId: order.id, stage }
    );
  }

  /** Persist a settlement failure + next retry time on order_holds (retry queue). */
  async recordSettlementFailure(
    orderHoldId: string,
    stage: SettlementStage,
    order: { id: string; order_number: string },
    error: any
  ): Promise<{ alreadyExhausted: boolean }> {
    const previousCount = await this.readSettlementRetryCount(orderHoldId);
    const failedAttempts = previousCount + 1;
    await this.updateOrderHold(orderHoldId, {
      settlement_failed_stage: stage,
      settlement_last_error: String(error?.message ?? error).slice(0, 500),
      settlement_retry_count: failedAttempts,
      settlement_failed_at: new Date().toISOString(),
      settlement_next_retry_at: nextSettlementRetryAtIso(failedAttempts),
    });
    this.alertIfSettlementJustExhausted(
      previousCount,
      failedAttempts,
      stage,
      order
    );
    return { alreadyExhausted: isSettlementRetryExhausted(previousCount) };
  }

  private async readSettlementRetryCount(orderHoldId: string): Promise<number> {
    const current = await this.hasuraSystemService.executeQuery(
      `query SettlementRetryCount($id: uuid!) {
        order_holds_by_pk(id: $id) { settlement_retry_count }
      }`,
      { id: orderHoldId }
    );
    return Number(current?.order_holds_by_pk?.settlement_retry_count ?? 0);
  }

  private alertIfSettlementJustExhausted(
    previousCount: number,
    failedAttempts: number,
    stage: SettlementStage,
    order: { id: string; order_number: string }
  ): void {
    if (!justExhaustedSettlementRetry(previousCount, failedAttempts)) return;
    reportMoneyAnomaly(
      this.logger,
      'settlement_retry_exhausted',
      `stage=${stage} order=${order.order_number} orderId=${order.id} attempts=${failedAttempts}: short retry wave ended, next attempt after 24h cooldown`,
      { orderId: order.id, stage, attempts: failedAttempts }
    );
  }

  /** Clear the retry-queue marker after a settlement stage succeeds. */
  async clearSettlementFailure(orderHoldId: string): Promise<void> {
    await this.updateOrderHold(orderHoldId, {
      settlement_failed_stage: null,
      settlement_last_error: null,
      settlement_retry_count: 0,
      settlement_failed_at: null,
      settlement_next_retry_at: null,
    });
  }

  private async isSettlementStageQueued(
    orderHoldId: string,
    stage: SettlementStage
  ): Promise<boolean> {
    try {
      const result = await this.hasuraSystemService.executeQuery(
        `query SettlementQueued($id: uuid!) {
          order_holds_by_pk(id: $id) { settlement_failed_stage }
        }`,
        { id: orderHoldId }
      );
      return result?.order_holds_by_pk?.settlement_failed_stage === stage;
    } catch (error: any) {
      this.logger.warn(
        `Could not read settlement retry state for hold ${orderHoldId}: ${error?.message}`
      );
      return false;
    }
  }

  private async payMerchantShippingFee(
    order: Orders,
    amount: number
  ): Promise<void> {
    if (amount <= 0) return;
    const userId = order.business?.user_id;
    if (!userId) {
      throw new HttpException('Business user not found', HttpStatus.BAD_REQUEST);
    }
    const locationId =
      (order as any).business_location_id ?? order.business_location?.id;
    const account = await this.hasuraSystemService.getAccount(
      userId,
      order.currency,
      locationId
    );
    if (!account) {
      throw new HttpException('Business account not found', HttpStatus.NOT_FOUND);
    }
    const result = await this.accountsService.registerTransaction({
      accountId: account.id,
      amount,
      transactionType: 'deposit',
      memo: `Carrier shipping fee for order ${order.order_number}`,
      referenceId: order.id,
      idempotencyKey: this.settlementKey('delivery', 'shipping-fee', order.id),
    });
    this.assertLedgerMove(result, 'carrier shipping fee', order);
  }

  private roundCurrency(amount: number): number {
    return Math.round(amount * 100) / 100;
  }

  /** Sum of the delivery fee the customer was charged. */
  private orderDeliveryFeesTotal(order: {
    base_delivery_fee?: number | string | null;
    per_km_delivery_fee?: number | string | null;
    delivery_fee_waived?: boolean | null;
  }): number {
    return collectedDeliveryFee(order);
  }

  /** Order subtotal for holds/settlement (never NaN). */
  private orderSubtotal(order: { subtotal?: number | null }): number {
    return this.finiteHoldNumeric(order.subtotal);
  }

  /**
   * Client wallet holds/debits must match `total_amount` (post credit/discount),
   * not raw merchandise subtotal. Credits are consumed separately at create.
   */
  private clientLedgerPortions(order: {
    subtotal?: number | null;
    total_amount?: number | string | null;
    base_delivery_fee?: number | null;
    per_km_delivery_fee?: number | null;
    delivery_fee_waived?: boolean | null;
  }): { itemAmount: number; deliveryAmount: number } {
    const delivery = this.orderDeliveryFeesTotal(order);
    const netDue = this.clientNetDue(order, this.orderSubtotal(order) + delivery);
    const itemAmount = this.finiteHoldNumeric(Math.max(0, netDue - delivery));
    return {
      itemAmount,
      deliveryAmount: this.finiteHoldNumeric(Math.max(0, netDue - itemAmount)),
    };
  }

  private clientNetDue(
    order: { total_amount?: number | string | null },
    fallback: number
  ): number {
    if (order.total_amount == null || order.total_amount === '') {
      return this.finiteHoldNumeric(fallback);
    }
    return this.finiteHoldNumeric(Number(order.total_amount));
  }

  /** Coerce hold/payment numerics; GraphQL numeric rejects null/NaN. */
  private finiteHoldNumeric(value: number | null | undefined): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private async requireOrderDetailsByNumber(
    orderNumber: string
  ): Promise<Orders> {
    const order = await this.getOrderDetailsByNumber(orderNumber);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    return order;
  }

  private async clientHasAnyOrders(clientId: string): Promise<boolean> {
    const query = `
      query ClientHasOrders($clientId: uuid!) {
        orders_aggregate(where: { client_id: { _eq: $clientId } }) {
          aggregate {
            count
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      clientId,
    });
    const count = result.orders_aggregate?.aggregate?.count ?? 0;
    return count > 0;
  }

  private applyFirstOrderBasePromo(
    baseFeeBefore: number,
    perKmFee: number,
    applyPromo: boolean
  ): {
    baseDeliveryFee: number;
    perKmDeliveryFee: number;
    deliveryFee: number;
    firstOrderDeliveryFeePromo: boolean;
    firstOrderBaseDeliveryDiscountAmount: number;
    baseDeliveryFeeBeforeDiscount: number;
  } {
    const baseDeliveryFeeBeforeDiscount = this.roundCurrency(baseFeeBefore);
    if (!applyPromo || baseFeeBefore <= 0) {
      const baseDeliveryFee = baseDeliveryFeeBeforeDiscount;
      const perKmDeliveryFee = this.roundCurrency(perKmFee);
      return {
        baseDeliveryFee,
        perKmDeliveryFee,
        deliveryFee: this.roundCurrency(baseDeliveryFee + perKmDeliveryFee),
        firstOrderDeliveryFeePromo: false,
        firstOrderBaseDeliveryDiscountAmount: 0,
        baseDeliveryFeeBeforeDiscount,
      };
    }
    const discount = this.roundCurrency(baseFeeBefore / 2);
    const baseDeliveryFee = this.roundCurrency(baseFeeBefore - discount);
    const perKmDeliveryFee = this.roundCurrency(perKmFee);
    return {
      baseDeliveryFee,
      perKmDeliveryFee,
      deliveryFee: this.roundCurrency(baseDeliveryFee + perKmDeliveryFee),
      firstOrderDeliveryFeePromo: true,
      firstOrderBaseDeliveryDiscountAmount: discount,
      baseDeliveryFeeBeforeDiscount,
    };
  }

  private resolveDeliveryFeeTargetAddressId(
    explicitId: string | undefined,
    addresses?: Array<Pick<Addresses, 'id' | 'is_primary' | 'status'>>
  ): string {
    if (explicitId?.trim()) {
      return explicitId.trim();
    }
    const active = (addresses ?? []).filter(
      (a) => (a.status ?? 'active') === 'active'
    );
    const primaryActive = active.find((a) => a.is_primary === true);
    return primaryActive?.id ?? active[0]?.id ?? '';
  }

  private requireDeliveryAddressId(
    addressId: string | undefined,
    notFoundMessage: string
  ): string {
    const trimmed = addressId?.trim() ?? '';
    if (!trimmed) {
      throw new HttpException(notFoundMessage, HttpStatus.NOT_FOUND);
    }
    return trimmed;
  }

  /**
   * Calculate delivery fee for a given item based on distance
   * Uses tiered pricing model with fallback to delivery_fees table
   */
  async calculateItemDeliveryFee(
    itemId: string,
    addressId?: string,
    requiresFastDelivery = false,
    totalWeight?: number
  ): Promise<OrderDeliveryFeeInfo> {
    try {
      // Get user for authorization
      const user = await this.hasuraUserService.getUser();
      if (!user) {
        throw new HttpException('User not found', HttpStatus.NOT_FOUND);
      }

      const isFirstOrderClient = !!(
        user.client?.id &&
        !(await this.clientHasAnyOrders(user.client.id))
      );
      const applyPromo = isFirstOrderClient;

      // Get item details
      const item = await this.getItemDetails(itemId);
      if (!item) {
        throw new HttpException('Item not found', HttpStatus.NOT_FOUND);
      }

      // Use explicit address, else first active primary, else first active
      const targetAddressId = this.requireDeliveryAddressId(
        this.resolveDeliveryFeeTargetAddressId(addressId, user.addresses),
        'User address not found'
      );
      const userAddresses = await this.addressesService.getAddressesByIds([
        targetAddressId,
      ]);
      const userAddress = userAddresses[0];
      if (!userAddress) {
        throw new HttpException('User address not found', HttpStatus.NOT_FOUND);
      }

      // Get business location address
      const businessAddressId = this.requireDeliveryAddressId(
        item.business_location?.address_id,
        'Business address not found'
      );
      const businessAddresses = await this.addressesService.getAddressesByIds([
        businessAddressId,
      ]);
      const businessAddress = businessAddresses[0];
      if (!businessAddress) {
        throw new HttpException(
          'Business address not found',
          HttpStatus.NOT_FOUND
        );
      }

      // Create formatted addresses
      const userFormattedAddress =
        this.formatAddressForDistanceMatrix(userAddress);
      const businessFormattedAddress =
        this.formatAddressForDistanceMatrix(businessAddress);

      // Try to calculate distance-based fee
      try {
        const distanceMatrix =
          await this.googleDistanceService.getDistanceMatrixWithCaching(
            userAddress.id,
            userFormattedAddress,
            [
              {
                id: businessAddress.id,
                formatted: businessFormattedAddress,
              },
            ],
            this.nearbyOriginCacheOptions(this.matrixPoint(userAddress))
          );

        if (
          distanceMatrix.rows?.[0]?.elements?.[0]?.status === 'OK' &&
          distanceMatrix.rows[0].elements[0].distance
        ) {
          const distanceKm = Math.round(
            distanceMatrix.rows[0].elements[0].distance.value / 1000
          ); // Convert meters to km and round to nearest integer

          this.logger.log(`Distance-based delivery fee calculated: ${distanceKm}`);

          // Calculate fee using tiered pricing model
          const sellerCountry = normalizeDeliveryCountryCode(
            businessAddress.country
          );
          const feeComponents = await this.calculateTieredDeliveryFee(
            distanceKm,
            sellerCountry,
            requiresFastDelivery
          );

          this.logger.log(`Tiered delivery fee calculated: ${distanceKm}km`);
          this.logger.log(`Base delivery fee: ${feeComponents.baseFee}`);
          this.logger.log(`Per km delivery fee: ${feeComponents.perKmFee}`);
          this.logger.log(`Total delivery fee: ${feeComponents.totalFee}`);
          this.logger.log(`Currency: ${item.item.currency}`);
          this.logger.log(`Country: ${businessAddress.country}`);

          const promo = this.applyFirstOrderBasePromo(
            feeComponents.baseFee,
            feeComponents.perKmFee,
            applyPromo
          );
          return {
            deliveryFee: promo.deliveryFee,
            baseDeliveryFee: promo.baseDeliveryFee,
            perKmDeliveryFee: promo.perKmDeliveryFee,
            distance: distanceKm,
            method: 'distance_based',
            currency: item.item.currency,
            country: sellerCountry,
            isFirstOrderClient,
            firstOrderDeliveryFeePromo: promo.firstOrderDeliveryFeePromo,
            firstOrderBaseDeliveryDiscountAmount:
              promo.firstOrderBaseDeliveryDiscountAmount,
            baseDeliveryFeeBeforeDiscount: promo.baseDeliveryFeeBeforeDiscount,
            itemSubtotal: Number(item.selling_price) || 0,
            businessId: item.business_location?.business_id,
            businessLocationId: item.business_location?.id,
          };
        }
      } catch (distanceError) {
        console.warn('Failed to calculate distance-based fee:', distanceError);
      }

      // Fallback (distance lookup failed): flat base fee only. Fast delivery REPLACES the normal
      // base (same as the distance path via calculateTieredDeliveryFee); it is never added on top.
      const countryCode = this.extractCountryCode(
        businessAddress as unknown as Addresses
      );
      let flatFee = await this.deliveryConfigService.getNormalDeliveryBaseFee(
        countryCode
      );

      if (requiresFastDelivery) {
        const fastDeliveryConfig = await this.getFastDeliveryFee(
          userAddress.state || '',
          userAddress.country || ''
        );
        if (fastDeliveryConfig.enabled && fastDeliveryConfig.fee > 0) {
          flatFee = fastDeliveryConfig.fee;
        }
      }

      const promo = this.applyFirstOrderBasePromo(flatFee, 0, applyPromo);
      const finalDeliveryFee = this.roundCurrency(promo.deliveryFee);

      this.logger.log(`Flat fee calculated: ${finalDeliveryFee}`);
      this.logger.log(`Currency: ${item.item.currency}`);
      this.logger.log(`Country: ${businessAddress.country}`);
      this.logger.log(`Base delivery fee: ${promo.baseDeliveryFee}`);
      this.logger.log(`Per km delivery fee: 0`);
      this.logger.log(`Total delivery fee: ${finalDeliveryFee}`);

      return {
        deliveryFee: finalDeliveryFee,
        method: 'flat_fee',
        currency: item.item.currency,
        country: normalizeDeliveryCountryCode(businessAddress.country),
        baseDeliveryFee: promo.baseDeliveryFee,
        perKmDeliveryFee: 0,
        isFirstOrderClient,
        firstOrderDeliveryFeePromo: promo.firstOrderDeliveryFeePromo,
        firstOrderBaseDeliveryDiscountAmount:
          promo.firstOrderBaseDeliveryDiscountAmount,
        baseDeliveryFeeBeforeDiscount: promo.baseDeliveryFeeBeforeDiscount,
        itemSubtotal: Number(item.selling_price) || 0,
        businessId: item.business_location?.business_id,
        businessLocationId: item.business_location?.id,
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        `Failed to calculate delivery fee: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * Calculate delivery fee for a given order based on distance
   * Uses tiered pricing model with fallback to delivery_fees table
   */
  async calculateDeliveryFee(orderId: string): Promise<{
    deliveryFee: number;
    distance?: number;
    method: 'distance_based' | 'flat_fee';
    currency: string;
  }> {
    try {
      // Get order details
      const order = await this.getOrderDetails(orderId);
      if (!order) {
        throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
      }

      // Get user for authorization
      const user = await this.hasuraUserService.getUser();
      if (!user) {
        throw new HttpException('User not found', HttpStatus.NOT_FOUND);
      }

      // Check if user has access to this order
      const isClient = order.client_id === user.id;
      const isBusiness = order.business?.user_id === user.id;
      const isAgent = order.assigned_agent?.user_id === user.id;

      if (!isClient && !isBusiness && !isAgent) {
        throw new HttpException(
          'Unauthorized to access this order',
          HttpStatus.FORBIDDEN
        );
      }

      if (
        (order as any).fulfillment_method === 'pickup' ||
        !order.delivery_address_id
      ) {
        return {
          deliveryFee: 0,
          method: 'flat_fee',
          currency: order.currency,
        };
      }

      // Order may reference addresses later soft-deleted; still use snapshot IDs for distance
      const clientAddresses = await this.addressesService.getAddressesByIds(
        [order.delivery_address_id as string],
        { includeInactive: true }
      );
      const clientAddress = clientAddresses[0];
      if (!clientAddress) {
        throw new HttpException(
          'Client address not found',
          HttpStatus.NOT_FOUND
        );
      }

      const businessAddresses = await this.addressesService.getAddressesByIds(
        [order.business_location.address_id],
        { includeInactive: true }
      );
      const businessAddress = businessAddresses[0];
      if (!businessAddress) {
        throw new HttpException(
          'Business address not found',
          HttpStatus.NOT_FOUND
        );
      }

      // Create formatted addresses
      const clientFormattedAddress =
        this.formatAddressForDistanceMatrix(clientAddress);
      const businessFormattedAddress =
        this.formatAddressForDistanceMatrix(businessAddress);

      // Try to calculate distance-based fee
      try {
        const distanceMatrix =
          await this.googleDistanceService.getDistanceMatrixWithCaching(
            clientAddress.id,
            clientFormattedAddress,
            [
              {
                id: businessAddress.id,
                formatted: businessFormattedAddress,
              },
            ],
            this.nearbyOriginCacheOptions(this.matrixPoint(clientAddress))
          );

        if (
          distanceMatrix.rows?.[0]?.elements?.[0]?.status === 'OK' &&
          distanceMatrix.rows[0].elements[0].distance
        ) {
          const distanceKm =
            distanceMatrix.rows[0].elements[0].distance.value / 1000; // Convert meters to km

          // Calculate fee using tiered pricing model
          const feeComponents = await this.calculateTieredDeliveryFee(
            distanceKm,
            this.extractCountryCode(clientAddress as Addresses, order) ?? 'GA'
          );

          return {
            deliveryFee: feeComponents.totalFee,
            distance: distanceKm,
            method: 'distance_based',
            currency: order.currency,
          };
        }
      } catch (distanceError) {
        console.warn('Failed to calculate distance-based fee:', distanceError);
      }

      // Fallback to normal delivery base fee
      const countryCode =
        this.extractCountryCode(clientAddress as Addresses, order) ?? 'GA';
      const flatFee = await this.deliveryConfigService.getNormalDeliveryBaseFee(
        countryCode
      );

      return {
        deliveryFee: flatFee,
        method: 'flat_fee',
        currency: order.currency,
      };
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        `Failed to calculate delivery fee: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * Extract country code from address or order context
   */
  extractCountryCode(address?: Addresses, order?: Orders): string {
    // Try to get country from address first
    if (address?.country) {
      // Convert full country name to ISO 3166-1 alpha-2 code
      const countryMap: { [key: string]: string } = {
        Cameroon: 'CM',
        Gabon: 'GA',
        Canada: 'CA',
        'United States': 'US',
        USA: 'US',
        // Add more mappings as needed
      };

      const countryCode = countryMap[address.country] || address.country;
      if (countryCode.length === 2) {
        return countryCode.toUpperCase();
      }
    }

    // Try to get country from order context
    if (order?.delivery_address?.country) {
      return this.extractCountryCode(order.delivery_address);
    }

    // Default to GA (Gabon)
    return 'GA';
  }

  /**
   * Delivery fee createOrder charges for one seller group: the same distance
   * lookup, tiered fee, first-order base promo and free-delivery waiver. Used
   * by checkout preflight so its delivery_fee and total match the order.
   * Read-only apart from the distance cache.
   */
  async quoteDeliveryFeeForCheckout(params: {
    businessInventoryId: string;
    addressId: string;
    requiresFastDelivery: boolean;
    businessId?: string;
    subtotal: number;
    commissionPricingMode?: CommissionPricingMode;
  }): Promise<OrderDeliveryFeeInfo> {
    const info = await this.calculateItemDeliveryFee(
      params.businessInventoryId,
      params.addressId,
      params.requiresFastDelivery
    );
    return this.applyDeliveryWaiver(
      info,
      params.businessId,
      params.subtotal,
      null,
      params.commissionPricingMode
    );
  }

  /**
   * Calculate delivery fee using tiered pricing model based on country_delivery_configs
   * Returns base fee and per-km fee components separately
   */
  async applyDeliveryWaiver(
    info: OrderDeliveryFeeInfo,
    businessId: string | undefined,
    subtotal: number,
    resolvedCheckoutCommission?: {
      commissionRateBps: number;
      promoApplied: boolean;
    } | null,
    commissionPricingMode?: CommissionPricingMode
  ): Promise<OrderDeliveryFeeInfo> {
    if (info.distance == null || !info.country) {
      return { ...info, deliveryFeeWaived: false };
    }
    const waived = await this.qualifiesForFreeDelivery(
      info.country,
      info.distance,
      businessId,
      subtotal,
      info.businessLocationId,
      resolvedCheckoutCommission,
      commissionPricingMode
    );
    if (!waived) return { ...info, deliveryFeeWaived: false };
    return {
      ...info,
      ...waivedCustomerDeliveryFee(info),
      deliveryFeeWaived: true,
    };
  }

  private async qualifiesForFreeDelivery(
    countryCode: string,
    distanceKm: number,
    businessId: string | undefined,
    subtotal: number,
    businessLocationId?: string,
    resolvedCheckoutCommission?: {
      commissionRateBps: number;
      promoApplied: boolean;
    } | null,
    commissionPricingMode?: CommissionPricingMode
  ): Promise<boolean> {
    const country = normalizeDeliveryCountryCode(countryCode);
    const [threshold, normalBase, perKm, maxFee] = await Promise.all([
      this.deliveryConfigService.getFreeDeliveryCommissionThreshold(country),
      this.deliveryConfigService.getNormalDeliveryBaseFee(country),
      this.deliveryConfigService.getPerKmDeliveryFee(country),
      this.deliveryConfigService.getMaxDeliveryFee(country),
    ]);
    const commission = await this.platformCommissionAmount(
      businessId,
      businessLocationId,
      subtotal,
      country,
      resolvedCheckoutCommission,
      commissionPricingMode
    );
    return shouldWaiveDeliveryFee({
      distanceKm,
      maxClientKm: maxClientDistanceKm(normalBase, perKm, maxFee),
      commissionAmount: commission,
      threshold,
    });
  }

  private async platformCommissionAmount(
    businessId: string | undefined,
    businessLocationId: string | undefined,
    subtotal: number,
    countryCode: string,
    resolvedCheckoutCommission?: {
      commissionRateBps: number;
      promoApplied: boolean;
    } | null,
    commissionPricingMode?: CommissionPricingMode
  ): Promise<number> {
    if (!businessId || subtotal <= 0) return 0;
    // Same location-aware rate checkout snapshots on the order (restaurant vs shop).
    // A missing location falls back to the market rate for the delivery country.
    const checkout =
      await this.commissionsService.resolveDeliveryWaiverCommission({
        businessLocationId: businessLocationId ?? null,
        businessId,
        countryCode,
        resolvedCheckoutCommission,
      });
    const percent = checkout.promoApplied
      ? 0
      : checkout.commissionRateBps / 100;
    // In added_to_price mode (flat), buyer subtotal = merchant * (1 + r); in included_in_price,
    // commission is r% of buyer subtotal directly.
    return platformCommissionFromBuyerSubtotal(
      subtotal,
      percent,
      COMMISSION_FORMULA,
      normalizeCommissionPricingMode(commissionPricingMode)
    );
  }

  private async calculateTieredDeliveryFee(
    distanceKm: number,
    countryCode = 'GA',
    requiresFastDelivery = false
  ): Promise<{ baseFee: number; perKmFee: number; totalFee: number }> {
    const country = normalizeDeliveryCountryCode(countryCode);
    try {
      const [baseFee, ratePerKm, maxPerKmFee, maxDeliveryFee] =
        await Promise.all([
          requiresFastDelivery
            ? this.deliveryConfigService.getFastDeliveryBaseFee(country)
            : this.deliveryConfigService.getNormalDeliveryBaseFee(country),
          this.deliveryConfigService.getPerKmDeliveryFee(country),
          this.deliveryConfigService.getMaxPerKmDeliveryFee(country),
          this.deliveryConfigService.getMaxDeliveryFee(country),
        ]);
      const finalBaseFee = baseFee || (requiresFastDelivery ? 1500 : 1000);
      const finalRatePerKm = ratePerKm || 200;
      return capDeliveryFee({
        baseFee: finalBaseFee,
        perKmRate: finalRatePerKm,
        distanceKm,
        maxDeliveryFee,
        maxPerKmFee: maxPerKmFee || 0,
      });
    } catch (error: any) {
      this.logger.error(
        `Failed to calculate tiered delivery fee for country ${country}:`,
        safeErrorMessage(error)
      );

      return calculateDeliveryFeeFallback({
        distanceKm,
        countryCode: country,
        requiresFastDelivery,
      });
    }
  }

  private matrixPoint(address: {
    latitude?: number | null;
    longitude?: number | null;
  }): { lat: number; lng: number } | undefined {
    const lat = Number(address.latitude);
    const lng = Number(address.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return undefined;
    return { lat, lng };
  }

  private nearbyOriginCacheOptions(origin?: { lat: number; lng: number }) {
    if (!origin) return undefined;
    return {
      nearbyOriginMeters: DELIVERY_DISTANCE_NEARBY_ORIGIN_METERS,
      origin,
    };
  }

  /** Coordinate string when known, so Google routes from the actual point. */
  private formatAddressForDistanceMatrix(address: {
    latitude?: number | null;
    longitude?: number | null;
    address_line_1?: string | null;
    address_line_2?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    country?: string | null;
  }): string {
    const point = this.matrixPoint(address);
    if (point) return `${point.lat},${point.lng}`;
    return [
      address.address_line_1,
      address.address_line_2,
      address.city,
      address.state,
      address.postal_code,
      address.country,
    ]
      .filter(Boolean)
      .join(', ');
  }

  /**
   * Format address for Google Distance Matrix API
   */
  private formatAddress(address: Addresses): string {
    const parts = [
      address.address_line_1,
      address.address_line_2,
      address.city,
      address.state,
      address.postal_code,
      address.country,
    ].filter(Boolean);

    return parts.join(', ');
  }

  /**
   * Get item details by ID
   */
  private async getItemDetails(
    itemId: string
  ): Promise<Business_Inventory | null> {
    const query = `
      query GetItem($itemId: uuid!) {
        business_inventory_by_pk(id: $itemId) {
          id
          computed_available_quantity
          selling_price
          item {
            id
            name
            description
            currency
            brand {
              name
            }
          }
          business_location {
            id
            address_id
            business_id
            business {
              account_type
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      itemId,
    });
    return result.business_inventory_by_pk;
  }

  /**
   * Update reserved quantities for business inventory items using atomic
   * try_reserve / try_release SQL functions (no read-modify-write races).
   */
  async updateReservedQuantities(
    orderItems: any[],
    operation: 'increment' | 'decrement'
  ): Promise<void> {
    const validItems = orderItems.filter(
      (item) => item.business_inventory_id && item.quantity
    );
    if (validItems.length === 0) {
      this.logger.warn('No valid items to update reserved quantities for');
      return;
    }
    const skipped = orderItems.length - validItems.length;
    if (skipped > 0) {
      this.logger.warn(
        `Skipping ${skipped} items with missing reserved-quantity data`
      );
    }
    const quantityChanges = await this.filterStockTrackedQuantityChanges(
      this.getRequestedQuantitiesByInventory(validItems)
    );
    if (quantityChanges.size === 0) return;
    if (operation === 'increment') {
      await this.reserveInventoryAtomically(quantityChanges);
      return;
    }
    await this.applyAtomicInventoryMap(
      'try_release_business_inventory',
      quantityChanges,
      'decrement'
    );
  }

  /** Drops cooked-food inventory ids; their quantity is a visibility sentinel. */
  private async filterStockTrackedQuantityChanges(
    quantityChanges: Map<string, number>
  ): Promise<Map<string, number>> {
    if (quantityChanges.size === 0) return quantityChanges;
    const stockedIds = await this.loadStockTrackedInventoryIds([
      ...quantityChanges.keys(),
    ]);
    const filtered = new Map<string, number>();
    for (const [id, qty] of quantityChanges) {
      if (stockedIds.has(id)) filtered.set(id, qty);
    }
    return filtered;
  }

  private async loadStockTrackedInventoryIds(
    inventoryIds: string[]
  ): Promise<Set<string>> {
    const result = await this.hasuraSystemService.executeQuery<{
      business_inventory: Array<{
        id: string;
        item?: {
          is_cooked_food?: boolean | null;
          item_sub_category?: {
            item_category?: { name?: string | null } | null;
          } | null;
        } | null;
      }>;
    }>(
      `query StockTrackedInventories($ids: [uuid!]!) {
        business_inventory(where: { id: { _in: $ids } }) {
          id
          item {
            is_cooked_food
            item_sub_category {
              item_category { name }
            }
          }
        }
      }`,
      { ids: inventoryIds }
    );
    const stocked = new Set<string>();
    for (const row of result.business_inventory ?? []) {
      if (
        !cookedFoodIgnoresStock(
          row.item?.item_sub_category?.item_category?.name,
          row.item?.is_cooked_food
        )
      ) {
        stocked.add(row.id);
      }
    }
    return stocked;
  }

  private async reserveInventoryAtomically(
    quantityChanges: Map<string, number>
  ): Promise<void> {
    const reserved: Array<[string, number]> = [];
    try {
      for (const [inventoryId, quantity] of quantityChanges) {
        await this.applyAtomicInventoryChange(
          'try_reserve_business_inventory',
          inventoryId,
          quantity,
          'increment'
        );
        reserved.push([inventoryId, quantity]);
      }
    } catch (error: any) {
      await this.releaseReservedAfterPartialFailure(reserved);
      throw error;
    }
  }

  private async releaseReservedAfterPartialFailure(
    reserved: Array<[string, number]>
  ): Promise<void> {
    for (const [inventoryId, quantity] of reserved) {
      try {
        await this.applyAtomicInventoryChange(
          'try_release_business_inventory',
          inventoryId,
          quantity,
          'decrement'
        );
      } catch (error: any) {
        this.logger.error(
          `Failed to roll back reserve for ${inventoryId}: ${error?.message}`
        );
      }
    }
  }

  private async applyAtomicInventoryMap(
    fn: string,
    quantityChanges: Map<string, number>,
    operation: 'increment' | 'decrement'
  ): Promise<void> {
    for (const [inventoryId, quantity] of quantityChanges) {
      await this.applyAtomicInventoryChange(fn, inventoryId, quantity, operation);
    }
  }

  private async applyAtomicInventoryChange(
    fn: string,
    inventoryId: string,
    quantity: number,
    operation: 'increment' | 'decrement'
  ): Promise<void> {
    const result = await this.hasuraSystemService.executeMutation<{
      [key: string]: Array<{ id: string }>;
    }>(
      `mutation AtomicReserve($inventoryId: uuid!, $qty: Int!) {
        ${fn}(args: { p_inventory_id: $inventoryId, p_qty: $qty }) {
          id
        }
      }`,
      { inventoryId, qty: quantity }
    );
    if (!result[fn]?.length) {
      throw this.reservationFailure(operation);
    }
    this.logger.log(
      `${operation === 'increment' ? 'Reserved' : 'Released'} ${quantity} for inventory ${inventoryId}`
    );
  }

  private reservationFailure(
    operation: 'increment' | 'decrement'
  ): HttpException {
    return new HttpException(
      {
        success: false,
        message:
          operation === 'increment'
            ? 'Insufficient stock to reserve for this order'
            : 'Could not release reserved inventory',
        error: 'INVENTORY_RESERVATION_FAILED',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  /**
   * Update inventory quantities when an order is completed
   * Decrements both reserved_quantity and total quantity
   */
  private async updateInventoryOnCompletion(
    orderItems: Order_Items[]
  ): Promise<void> {
    try {
      const quantityChanges = await this.filterStockTrackedQuantityChanges(
        this.getRequestedQuantitiesByInventory(
          orderItems.filter(
            (item) => item.business_inventory_id && item.quantity
          )
        )
      );
      for (const [businessInventoryId, quantity] of quantityChanges) {
        const updateMutation = `
          mutation UpdateInventoryOnCompletion($id: uuid!, $quantity: Int!, $reservedQuantity: Int!) {
            update_business_inventory_by_pk(
              pk_columns: { id: $id }
              _inc: { 
                reserved_quantity: $reservedQuantity
                quantity: $quantity
              }
            ) {
              id
              reserved_quantity
              quantity
            }
          }
        `;

        await this.hasuraSystemService.executeQuery(updateMutation, {
          id: businessInventoryId,
          reservedQuantity: -quantity,
          quantity: -quantity,
        });

        this.logger.log(
          `Updated inventory on completion for ${businessInventoryId}: decremented reserved_quantity and quantity by ${quantity}`
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to update inventory on completion: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Carrier Shipping Methods
  // ---------------------------------------------------------------------------

  private async insertOrderStatusHistory(
    orderId: string,
    status: string,
    userId: string,
    changedByType: string
  ): Promise<void> {
    await writeOrderStatusHistory(this.hasuraSystemService, {
      orderId,
      status,
      changedByType,
      changedByUserId: userId,
    });
  }

  private isCarrierShipping(order: any): boolean {
    return order?.fulfillment_method === 'shipping';
  }

  private isStorePickup(order: any): boolean {
    return order?.fulfillment_method === 'pickup';
  }

  private assertNotCarrierShipping(order: any, message: string): void {
    if (this.isCarrierShipping(order)) {
      throw new HttpException(message, HttpStatus.BAD_REQUEST);
    }
  }

  private assertClaimableFulfillment(order: any): void {
    if (!this.isStorePickup(order) && !this.isCarrierShipping(order)) return;
    const shipping = this.isCarrierShipping(order);
    throw new HttpException(
      {
        message: shipping
          ? 'This order ships by carrier and cannot be claimed for delivery.'
          : 'This order is for customer pickup at the store and cannot be claimed for delivery.',
        error: shipping
          ? 'SHIPPING_ORDER_NOT_CLAIMABLE'
          : 'PICKUP_ORDER_NOT_CLAIMABLE',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  private assertShippingFulfillment(order: any, message: string): void {
    if (order.fulfillment_method !== 'shipping') {
      throw new HttpException(message, HttpStatus.BAD_REQUEST);
    }
  }

  /**
   * Mark a shipping order as shipped with optional tracking number
   * Business only, updates status to 'shipped'
   */
  async markOrderAsShipped(
    orderId: string,
    trackingNumber?: string,
    carrier?: string,
    actor?: AuthorizedBusinessActor
  ): Promise<any> {
    const userId = await this.requireBusinessOrderAccess(
      orderId,
      'Only businesses can mark orders as shipped',
      'Unauthorized to mark this order as shipped',
      actor
    );

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    this.assertShippingFulfillment(
      order,
      'Only shipping orders can be marked as shipped'
    );

    const validStatuses = [
      'confirmed',
      'preparing',
      'awaiting_shipment',
      'ready_for_pickup',
    ];
    if (!validStatuses.includes(order.current_status)) {
      throw new HttpException(
        `Order must be in ${validStatuses.join(' or ')} status to mark as shipped`,
        HttpStatus.BAD_REQUEST
      );
    }

    const now = new Date().toISOString();

    // Update order
    const mutation = `
      mutation MarkOrderAsShipped(
        $orderId: uuid!,
        $shippedAt: timestamptz!,
        $trackingNumber: String,
        $carrier: String
      ) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            current_status: shipped,
            shipped_at: $shippedAt,
            shipping_tracking_number: $trackingNumber,
            shipping_carrier: $carrier
          }
        ) {
          id
          order_number
          current_status
          shipped_at
          shipping_tracking_number
          shipping_carrier
        }
      }
    `;

    const result = await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      shippedAt: now,
      trackingNumber: trackingNumber || null,
      carrier: carrier || null,
    });

    const updatedOrder = result.update_orders_by_pk;
    if (!updatedOrder) {
      throw new HttpException(
        'Failed to update order',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }

    // Record status change in history
    await this.insertOrderStatusHistory(orderId, 'shipped', userId, 'business');

    // TODO: Send notification to client (will be implemented in notifications step)
    // await this.notificationsService.sendOrderShippedNotification(order, trackingNumber, carrier);

    return {
      success: true,
      order: updatedOrder,
      message: 'Order marked as shipped',
    };
  }

  /**
   * Update tracking information for a shipped order
   * Business only
   */
  async updateTrackingNumber(
    orderId: string,
    trackingNumber: string,
    carrier?: string,
    actor?: AuthorizedBusinessActor
  ): Promise<any> {
    await this.requireBusinessOrderAccess(
      orderId,
      'Only businesses can update tracking',
      'Unauthorized to update this order',
      actor
    );

    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    this.assertShippingFulfillment(
      order,
      'Only shipping orders have tracking numbers'
    );

    const mutation = `
      mutation UpdateTrackingNumber(
        $orderId: uuid!,
        $trackingNumber: String!,
        $carrier: String
      ) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            shipping_tracking_number: $trackingNumber,
            shipping_carrier: $carrier
          }
        ) {
          id
          order_number
          shipping_tracking_number
          shipping_carrier
        }
      }
    `;

    const result = await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      trackingNumber,
      carrier: carrier || null,
    });

    return {
      success: true,
      order: result.update_orders_by_pk,
      message: 'Tracking information updated',
    };
  }

  /**
   * Client confirms receipt of a shipped order.
   * Captures authorized card payment, settles holds, then completes.
   */
  async confirmOrderReceipt(orderId: string): Promise<any> {
    const user = await this.hasuraUserService.getUser();
    this.requireActivePersona(user, 'client', 'Only clients can confirm receipt');
    const order = await this.requireShippingReceiptOrder(orderId, user.id);
    if (order.current_status !== 'complete') {
      await this.settleAndCompleteShippingReceipt(orderId, order);
    }
    return {
      success: true,
      order: await this.getOrderDetails(orderId),
      message: 'Receipt confirmed; order complete',
    };
  }

  private async settleAndCompleteShippingReceipt(
    orderId: string,
    order: Orders
  ): Promise<void> {
    const orderForCapture = (await this.getOrderDetails(orderId)) ?? order;
    await this.captureStripeAuthorizedOrderIfNeeded(orderForCapture);
    await this.processOrderPayment(orderId);
    await this.processOrderDeliveryPayment(orderId);
    await this.completeOrderWithSideEffects(
      order,
      'Order completed after client confirmed receipt'
    );
    await this.stampOrderReceivedAt(orderId);
  }

  private async requireShippingReceiptOrder(
    orderId: string,
    userId: string
  ): Promise<Orders> {
    const order = await this.getOrderDetails(orderId);
    if (!order) {
      throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    }
    if (order.client?.user_id !== userId) {
      throw new HttpException(
        'Unauthorized to confirm receipt for this order',
        HttpStatus.FORBIDDEN
      );
    }
    this.assertShippingReceiptAllowed(order);
    return order;
  }

  private assertShippingReceiptAllowed(order: Orders): void {
    if ((order as any).fulfillment_method !== 'shipping') {
      throw new HttpException(
        'Only shipping orders can have receipt confirmed',
        HttpStatus.BAD_REQUEST
      );
    }
    if (
      order.current_status !== 'complete' &&
      !['shipped', 'in_delivery'].includes(order.current_status)
    ) {
      throw new HttpException(
        'Order must be in shipped or in_delivery status to confirm receipt',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async stampOrderReceivedAt(orderId: string): Promise<void> {
    try {
      const at = new Date().toISOString();
      await this.hasuraSystemService.executeMutation(
        `mutation StampOrderReceived($orderId: uuid!, $at: timestamptz!) {
          update_orders_by_pk(
            pk_columns: { id: $orderId }
            _set: { received_at: $at }
          ) { id }
        }`,
        { orderId, at }
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to stamp received_at for ${orderId}: ${error.message}`
      );
    }
  }
}

/**
 * #594: `reason` on an offer decline. Absent or blank -> null (unchanged
 * behaviour); anything else must be one of OFFER_DECLINE_REASONS (400).
 */
/** Error codes of a refused dedicated release (AC-A6b). */
export const DEDICATED_RELEASE_ERRORS = {
  unavailable: 'DEDICATED_RELEASE_UNAVAILABLE',
  dedicated_disabled: 'DEDICATED_DISABLED',
  not_assigned: 'DEDICATED_RELEASE_NOT_ASSIGNED',
  not_auto_assigned: 'DEDICATED_RELEASE_NOT_AUTO_ASSIGNED',
  window_closed: 'DEDICATED_RELEASE_WINDOW_CLOSED',
  release_failed: 'DEDICATED_RELEASE_FAILED',
  release_lost: 'DEDICATED_RELEASE_LOST',
  not_designated: 'DESIGNATED_RELEASE_NOT_DESIGNATED',
} as const;

export function parseOfferDeclineReason(raw: unknown): OfferDeclineReason | null {
  if (raw == null || (typeof raw === 'string' && raw.trim() === '')) return null;
  const value = typeof raw === 'string' ? raw.trim() : '';
  if ((OFFER_DECLINE_REASONS as readonly string[]).includes(value)) {
    return value as OfferDeclineReason;
  }
  throw new HttpException(
    {
      success: false,
      error: 'INVALID_DECLINE_REASON',
      message: `reason must be one of: ${OFFER_DECLINE_REASONS.join(', ')}`,
    },
    HttpStatus.BAD_REQUEST
  );
}

/** Slot key the dedicated pass covered, stored as `orders.coverage_slot_key` (#594 AC-E1). */
function dedicatedCoverageSlotKey(
  result: DeliveryAvailabilityResult | undefined
): string | null {
  if (result?.metadata?.coverage !== 'dedicated') return null;
  const key = result.metadata.coverageSlotKey;
  return typeof key === 'string' && key ? key : null;

}
