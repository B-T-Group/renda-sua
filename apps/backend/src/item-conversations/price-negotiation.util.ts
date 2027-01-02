import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { fromMinor, toMinor } from '../commissions/money-rounding';
import {
  buildNetPricing,
  clientUnitPrice,
  COMMISSION_PRICING_MODE_INCLUDED,
  merchantMinorFromBuyerMinor,
  normalizeCommissionPricingMode,
  type CommissionPricingMode,
} from '../order-pricing/order-pricing.util';
import type {
  ItemOfferStatus,
  NegotiationEligibilityReason,
  NegotiationEligibilityResult,
} from './item-conversations.types';

export const PRICE_NEGOTIATION_MARKET_CONFIG_KEY = 'price_negotiation_enabled';
export const MAX_NEGOTIATION_COUNTERS = 3;
export const OFFER_EXPIRY_HOURS = 24;
export const NEGOTIATED_PRICE_HOLD_HOURS = 24;
export const MAX_DAILY_OFFERS_PER_CLIENT = 20;

export interface NegotiationEligibilityInput {
  isRestaurant: boolean;
  marketEnabled: boolean;
  locationNegotiationEnabled: boolean;
  /** null or undefined means inherit from business location. */
  itemNegotiationEnabled: boolean | null | undefined;
}

/**
 * Resolves whether an item is eligible for price negotiation.
 *
 * Strict precedence (Samuel Besong, 2027-01-02):
 * 1. Restaurant / cooked-food items are NEVER negotiable.
 * 2. Market (country) switch MUST be enabled; if off, nothing is negotiable
 *    regardless of business location or item settings.
 * 3. Per-item explicit override (true/false) overrides the location default.
 * 4. Business location default (true => all non-restaurant items negotiable by default).
 */
export function resolveNegotiationEligibility(
  input: NegotiationEligibilityInput
): NegotiationEligibilityResult {
  if (input.isRestaurant) {
    return { eligible: false, reason: 'restaurant_excluded' };
  }
  if (!input.marketEnabled) {
    return { eligible: false, reason: 'market_disabled' };
  }
  if (input.itemNegotiationEnabled === false) {
    return { eligible: false, reason: 'item_disabled' };
  }
  if (input.itemNegotiationEnabled === true) {
    return { eligible: true, reason: 'item_enabled' };
  }
  if (input.locationNegotiationEnabled === true) {
    return { eligible: true, reason: 'location_default' };
  }
  return { eligible: false, reason: 'location_disabled' };
}

/**
 * Normalizes and validates an offered unit price in the item's currency.
 * Must be strictly positive and cannot exceed the listed buyer unit price.
 */
export function validateOfferAmount(params: {
  amount: unknown;
  listedUnitPrice: number;
  currency: string;
}): number {
  const raw = Number(params.amount);
  if (!Number.isFinite(raw) || raw <= 0) {
    throw new BadRequestException('Offer amount must be a positive number');
  }
  const normalized = fromMinor(toMinor(raw, params.currency), params.currency);
  if (normalized <= 0) {
    throw new BadRequestException('Offer amount must be greater than zero');
  }
  const listedMinor = toMinor(params.listedUnitPrice, params.currency);
  const offeredMinor = toMinor(normalized, params.currency);
  if (offeredMinor > listedMinor) {
    throw new BadRequestException('Offer amount cannot exceed the listed price');
  }
  return normalized;
}

/**
 * Converts a merchant's optional minimum acceptable price (stored in the same unit as
 * item.price / business_inventory.selling_price) into buyer-price terms so it can be
 * compared consistently against client offers under both commission pricing modes.
 */
export function computeMinAcceptableBuyerPrice(params: {
  minNegotiablePrice: number | string | null | undefined;
  commissionRateBps: number;
  currency: string;
  pricingMode?: CommissionPricingMode | string | null;
}): number | null {
  if (params.minNegotiablePrice == null || params.minNegotiablePrice === '') {
    return null;
  }
  const parsed = Number(params.minNegotiablePrice);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  const mode = normalizeCommissionPricingMode(params.pricingMode);
  return clientUnitPrice(parsed, params.commissionRateBps, params.currency, null, mode);
}

/**
 * Checks whether an offered buyer unit price is strictly below the merchant's
 * configured minimum acceptable price (in minor units).
 */
export function isOfferBelowMinimum(params: {
  offeredBuyerPrice: number;
  minNegotiablePrice: number | string | null | undefined;
  commissionRateBps: number;
  currency: string;
  pricingMode?: CommissionPricingMode | string | null;
}): boolean {
  const minBuyer = computeMinAcceptableBuyerPrice({
    minNegotiablePrice: params.minNegotiablePrice,
    commissionRateBps: params.commissionRateBps,
    currency: params.currency,
    pricingMode: params.pricingMode,
  });
  if (minBuyer == null) return false;
  return (
    toMinor(params.offeredBuyerPrice, params.currency) <
    toMinor(minBuyer, params.currency)
  );
}

/**
 * Computes the merchant's net unit price for a given buyer offer amount by delegating
 * directly to the canonical buildNetPricing pipeline (no forked money math).
 */

/**
 * Converts a buyer-basis offer amount into the merchant's own listed-price basis
 * (same basis as business_inventory.selling_price — before commission in included_in_price,
 * and net before commission add-on in added_to_price; never includes client service fee).
 */
export function computeMerchantBasisForBuyerOffer(params: {
  offeredBuyerPrice: number;
  commissionRateBps: number;
  currency: string;
  pricingMode?: CommissionPricingMode | string | null;
}): number {
  const mode = normalizeCommissionPricingMode(params.pricingMode);
  const buyerMinor = Math.max(0, toMinor(params.offeredBuyerPrice, params.currency));
  if (mode === COMMISSION_PRICING_MODE_INCLUDED) {
    return fromMinor(buyerMinor, params.currency);
  }
  const merchantMinor = merchantMinorFromBuyerMinor(
    buyerMinor,
    Math.max(0, params.commissionRateBps || 0),
    mode
  );
  return fromMinor(merchantMinor, params.currency);
}

/**
 * Converts a merchant-basis counter-offer (entered in the same basis as selling_price)
 * into buyer-price terms using the canonical clientUnitPrice function, capped at listedBuyerPrice
 * to prevent rounding overshoot.
 */
export function computeBuyerPriceFromMerchantOffer(params: {
  merchantAmount: number;
  commissionRateBps: number;
  currency: string;
  pricingMode?: CommissionPricingMode | string | null;
  listedBuyerPrice: number;
}): number {
  const mode = normalizeCommissionPricingMode(params.pricingMode);
  const converted = clientUnitPrice(
    params.merchantAmount,
    Math.max(0, params.commissionRateBps || 0),
    params.currency,
    null,
    mode
  );
  const convertedMinor = toMinor(converted, params.currency);
  const listedMinor = toMinor(params.listedBuyerPrice, params.currency);
  if (listedMinor > 0 && convertedMinor > listedMinor) {
    return fromMinor(listedMinor, params.currency);
  }
  return fromMinor(convertedMinor, params.currency);
}

export function computeMerchantNetForOffer(params: {
  offeredBuyerPrice: number;
  commissionRateBps: number;
  currency: string;
  pricingMode?: CommissionPricingMode | string | null;
}): number {
  const net = buildNetPricing({
    lines: [
      {
        merchantUnitPrice: params.offeredBuyerPrice,
        quantity: 1,
        buyerUnitPrice: params.offeredBuyerPrice,
      },
    ],
    commissionRateBps: params.commissionRateBps,
    promoApplied: false,
    currency: params.currency,
    pricingMode: normalizeCommissionPricingMode(params.pricingMode),
  });
  return net.lines[0]?.merchantUnitPrice ?? params.offeredBuyerPrice;
}

export interface OfferTransitionState {
  status: ItemOfferStatus;
  lastActorRole: 'client' | 'merchant';
  counterCount: number;
  expiresAt: string;
}

/**
 * Pure state-machine guard for counter / accept / decline transitions.
 */
export function assertValidOfferTransition(params: {
  offer: OfferTransitionState;
  actorRole: 'client' | 'merchant';
  action: 'counter' | 'accept' | 'decline';
  now: Date;
}): void {
  const { offer, actorRole, action, now } = params;
  if (offer.status !== 'pending' && offer.status !== 'countered') {
    throw new ConflictException(`Offer is no longer open (status: ${offer.status})`);
  }
  const expiresMs = Date.parse(offer.expiresAt);
  if (Number.isFinite(expiresMs) && expiresMs <= now.getTime()) {
    throw new ConflictException('This offer has expired');
  }
  if (action === 'accept' || action === 'counter') {
    if (offer.lastActorRole === actorRole) {
      throw new ForbiddenException(
        'Waiting for the other party to respond to the latest offer'
      );
    }
  }
  if (action === 'counter' && offer.counterCount >= MAX_NEGOTIATION_COUNTERS) {
    throw new BadRequestException(
      `Maximum of ${MAX_NEGOTIATION_COUNTERS} counter-offers reached. Please accept or decline.`
    );
  }
}

export interface NegotiatedLineIdentity {
  businessInventoryId: string;
  itemVariantId: string | null;
}

export function negotiatedLineMatches(
  hold: {
    negotiatedInventoryId?: string | null;
    itemVariantId?: string | null;
  } | null | undefined,
  line: NegotiatedLineIdentity | null | undefined
): boolean {
  if (!hold?.negotiatedInventoryId || !line?.businessInventoryId) return false;
  return (
    hold.negotiatedInventoryId === line.businessInventoryId &&
    (hold.itemVariantId ?? null) === (line.itemVariantId ?? null)
  );
}

export function negotiatedLineIdentity(
  inventoryId: string,
  variant: { id?: string | null } | null | undefined
): NegotiatedLineIdentity {
  return { businessInventoryId: inventoryId, itemVariantId: variant?.id ?? null };
}

export interface ActiveNegotiatedPriceCheckInput {
  hold: {
    negotiatedInventoryId?: string | null;
    itemVariantId?: string | null;
    status: string;
    agreedUnitPrice: number;
    currency: string;
    quantity: number;
    expiresAt: string;
  } | null | undefined;
  requestedQuantity: number;
  currency: string;
  listedBuyerPrice: number;
  now: Date;
  /** Exact inventory row and resolved variant of this checkout line. */
  line: NegotiatedLineIdentity;
}

/**
 * Server-side checkout validation for an active negotiated price hold.
 * Returns the agreed buyer unit price when valid, or null to fall back to listed pricing.
 *
 * Security invariants:
 * - Hold must be active and strictly unexpired.
 * - Currency must match the order currency.
 * - Requested quantity must not exceed the negotiated quantity (prevents negotiating qty 1
 *   and applying the discount to bulk orders).
 * - Agreed price never exceeds the current listed buyer price (protects buyer if merchant
 *   later lowered the price).
 * - The checkout line must be the exact inventory row and variant that was negotiated.
 *   Matching prices or the same item do not make another variant eligible.
 */
export function resolveApplicableNegotiatedPrice(
  input: ActiveNegotiatedPriceCheckInput
): number | null {
  const { hold, requestedQuantity, currency, listedBuyerPrice, now } = input;
  if (!hold || hold.status !== 'active') return null;
  const expiresMs = Date.parse(hold.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) return null;
  if (
    (hold.currency || '').trim().toUpperCase() !==
    (currency || '').trim().toUpperCase()
  ) {
    return null;
  }
  if (
    !Number.isInteger(requestedQuantity) ||
    requestedQuantity < 1 ||
    requestedQuantity > hold.quantity
  ) {
    return null;
  }
  if (!negotiatedLineMatches(hold, input.line)) {
    return null;
  }
  const agreed = Number(hold.agreedUnitPrice);
  if (!Number.isFinite(agreed) || agreed <= 0) return null;
  if (toMinor(agreed, currency) > toMinor(listedBuyerPrice, currency)) {
    return null;
  }
  return fromMinor(toMinor(agreed, currency), currency);
}

export function normalizeEligibilityReason(
  reason: NegotiationEligibilityReason
): NegotiationEligibilityReason {
  return reason;
}
