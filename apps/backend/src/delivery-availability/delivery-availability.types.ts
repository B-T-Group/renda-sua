/**
 * Internal reason a delivery availability rule failed. NEVER sent to clients:
 * customers always see the fixed "Delivery is currently unavailable." copy.
 * Reasons exist for logging, analytics, and internal workflows only.
 */
export enum DeliveryUnavailableReason {
  NO_ELIGIBLE_AGENT = 'NO_ELIGIBLE_AGENT',
  DELIVERY_RADIUS_EXCEEDED = 'DELIVERY_RADIUS_EXCEEDED',
  MERCHANT_DELIVERY_PAUSED = 'MERCHANT_DELIVERY_PAUSED',
  MERCHANT_CLOSED = 'MERCHANT_CLOSED',
  CAPACITY_EXCEEDED = 'CAPACITY_EXCEEDED',
  MANUAL_OVERRIDE = 'MANUAL_OVERRIDE',
  SERVICE_AREA_DISABLED = 'SERVICE_AREA_DISABLED',
  MISSING_PICKUP_COORDS = 'MISSING_PICKUP_COORDS',
  EVALUATION_ERROR = 'EVALUATION_ERROR',
}

/**
 * #594 AC-E1: a scheduled delivery order's chosen window, with what the
 * dedicated eligibility check needs. Only set for orders with
 * `fulfillment_timing='scheduled'` and a `delivery_time_windows` slot, and only
 * when `dedicated_agents_enabled` is on for the seller's country. ASAP orders
 * never carry it.
 */
export interface DedicatedDeliveryRequest {
  slotId: string;
  preferredDate: string;
  rail: 'mobile_money' | 'stripe';
  /** Cart subtotal: the hold base for an independent dedicated agent. */
  subtotal: number;
  currency: string;
}

/** Everything a rule may need to decide whether delivery can be offered. */
export interface DeliveryAvailabilityContext {
  businessId: string;
  businessLocationId?: string;
  sellerCountry: string;
  sellerState: string;
  sellerCity?: string;
  /** Business pickup coordinates — the anchor for agent proximity. */
  pickupLat: number | null;
  pickupLon: number | null;
  deliveryAddressId?: string;
  deliveryLat?: number | null;
  deliveryLon?: number | null;
  deliveryCountry?: string;
  deliveryState?: string;
  itemIds?: string[];
  inventoryIds?: string[];
  requiresFastDelivery?: boolean;
  verifiedAgentDelivery?: boolean;
  clientId?: string;
  evaluatedAt: Date;
  stage?: 'preflight' | 'place_order';
  /** Scheduled window that dedicated coverage may serve (AgentInRegionRule). */
  dedicated?: DedicatedDeliveryRequest;
}

/** Internal evaluation result (service + logs). */
export interface DeliveryAvailabilityResult {
  available: boolean;
  estimatedDeliveryMinutes: number | null;
  /** Internal only — never returned to API clients. */
  reason: DeliveryUnavailableReason | null;
  /** Id of the rule that failed, for analytics. */
  ruleId: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Client-safe category for why delivery is unavailable for the checked address.
 * Coarse on purpose: internal reasons and rule ids are never sent to clients.
 * - out_of_range: the address is outside the store's delivery zone.
 * - no_agent: no delivery agent is available near the store right now.
 * - unavailable: anything else.
 */
export type DeliveryUnavailableCategory =
  | 'out_of_range'
  | 'no_agent'
  | 'unavailable';

export function toDeliveryUnavailableCategory(
  reason: DeliveryUnavailableReason | null | undefined
): DeliveryUnavailableCategory {
  switch (reason) {
    case DeliveryUnavailableReason.DELIVERY_RADIUS_EXCEEDED:
      return 'out_of_range';
    case DeliveryUnavailableReason.NO_ELIGIBLE_AGENT:
      return 'no_agent';
    default:
      return 'unavailable';
  }
}

/** Client-safe shape. Carries no internal reason or rule id. */
export interface DeliveryAvailabilityPublicDto {
  available: boolean;
  estimated_delivery_minutes: number | null;
  /** Only when `available` is false. */
  unavailable_category?: DeliveryUnavailableCategory;
}

export type DeliveryAvailabilityRuleOutcome =
  | {
      pass: true;
      estimatedDeliveryMinutes?: number | null;
      /** Analytics-only details (e.g. eligibleAgentCount, nearestDistanceKm). */
      metadata?: Record<string, unknown>;
    }
  | {
      pass: false;
      reason: DeliveryUnavailableReason;
      metadata?: Record<string, unknown>;
    };

/**
 * A single availability rule (Specification pattern). Rules are registered on
 * the DELIVERY_AVAILABILITY_RULES multi-provider token and evaluated in
 * ascending `order`; the first failing rule short-circuits the evaluation.
 */
export interface DeliveryAvailabilityRule {
  readonly id: string;
  /** Lower runs first. */
  readonly order: number;
  evaluate(
    ctx: DeliveryAvailabilityContext
  ): Promise<DeliveryAvailabilityRuleOutcome>;
}

export const DELIVERY_AVAILABILITY_RULES = Symbol(
  'DELIVERY_AVAILABILITY_RULES'
);

export function toPublicDeliveryAvailability(
  result: DeliveryAvailabilityResult
): DeliveryAvailabilityPublicDto {
  const dto: DeliveryAvailabilityPublicDto = {
    available: result.available,
    estimated_delivery_minutes: result.estimatedDeliveryMinutes,
  };
  if (!result.available) {
    dto.unavailable_category = toDeliveryUnavailableCategory(result.reason);
  }
  return dto;
}
