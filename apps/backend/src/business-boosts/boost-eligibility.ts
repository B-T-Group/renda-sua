import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NON_SALE_ORDER_STATUSES } from '../dashboard/dashboard-today.util';
import type { HasuraSystemService } from '../hasura/hasura-system.service';
import { isoCountryCode } from '../orders/delivery-pricing.util';
import type { PaymentRoutingService, PaymentSystemRow } from '../stripe-payments/payment-routing.service';

/** Samuel, 2026-12-27: a business needs at least 5 items and a country with online payments. */
export const BOOST_MIN_ITEMS = 5;
export const BOOST_NO_SALES_DAYS = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

export type BoostIneligibleReason = 'not_enough_items' | 'payment_country_unsupported';

export interface BoostEligibility {
  eligible: boolean;
  /** First reason the business cannot boost; null when eligible. */
  reason: BoostIneligibleReason | null;
  reasons: BoostIneligibleReason[];
  itemCount: number;
  minItemsRequired: number;
  country: string | null;
  paymentSupported: boolean;
  /** Dashboard only: latest sale, or null when the business has never sold. */
  lastSaleAt?: string | null;
  daysSinceLastSale?: number | null;
  /** Dashboard only: eligible and no sale in the last 15 days (including never sold). */
  suggestPromoteNoRecentSales?: boolean;
  /** Dashboard only: the business has boost history it may still need to view, pause or refund. */
  hasExistingBoosts?: boolean;
}

// One Hasura request.
// - businesses_by_pk / users: primary keys.
// - business_locations(business_id): idx_business_locations_business.
// - items(business_id, status): idx_items_business_id.
// - orders(business_id) ordered by created_at desc limit 1: idx_orders_business_created.
// - business_boosts(business_id): idx_business_boosts_business_created.
// - supported_payment_systems(active): idx_supported_payment_systems_active (small config table).
// Country resolution matches PaymentRoutingService.getBusinessCountryCode.
export const BOOST_ELIGIBILITY_GQL = `
  query BoostEligibility($businessId: uuid!, $includeDashboard: Boolean!, $nonSale: [order_status!]!) {
    businesses_by_pk(id: $businessId) {
      id
      user { country }
      business_locations(
        where: { is_active: { _eq: true } }
        order_by: { is_primary: desc }
        limit: 1
      ) {
        address { country }
      }
    }
    items_aggregate(where: { business_id: { _eq: $businessId }, status: { _eq: active } }) {
      aggregate { count }
    }
    supported_payment_systems(where: { active: { _eq: true } }) {
      name
      country
    }
    orders(
      where: { business_id: { _eq: $businessId }, current_status: { _nin: $nonSale } }
      order_by: [{ created_at: desc }]
      limit: 1
    ) @include(if: $includeDashboard) {
      created_at
    }
    business_boosts(
      where: { business_id: { _eq: $businessId } }
      limit: 1
    ) @include(if: $includeDashboard) {
      id
    }
  }
`;

interface EligibilityRows {
  businesses_by_pk: {
    id: string;
    user?: { country?: string | null } | null;
    business_locations?: Array<{ address?: { country?: string | null } | null }>;
  } | null;
  items_aggregate?: { aggregate?: { count?: number | null } | null } | null;
  supported_payment_systems?: PaymentSystemRow[] | null;
  orders?: Array<{ created_at: string | null }> | null;
  business_boosts?: Array<{ id: string }> | null;
}

export async function loadBoostEligibility(
  hasura: Pick<HasuraSystemService, 'executeQuery'>,
  routing: Pick<PaymentRoutingService, 'countrySupportsBoostPayments'>,
  businessId: string,
  options: { includeDashboard?: boolean; now?: Date } = {}
): Promise<BoostEligibility> {
  const includeDashboard = options.includeDashboard === true;
  const res = await hasura.executeQuery<EligibilityRows>(BOOST_ELIGIBILITY_GQL, {
    businessId,
    includeDashboard,
    nonSale: [...NON_SALE_ORDER_STATUSES],
  });
  const business = res?.businesses_by_pk;
  if (!business) throw new NotFoundException('Business not found');

  return evaluateBoostEligibility(
    {
      ownerCountry: business.user?.country ?? null,
      locationCountry: business.business_locations?.[0]?.address?.country ?? null,
      itemCount: Number(res.items_aggregate?.aggregate?.count ?? 0) || 0,
      supportedPaymentSystems: res.supported_payment_systems ?? [],
      lastSaleAt: includeDashboard ? res.orders?.[0]?.created_at ?? null : undefined,
      hasExistingBoosts: includeDashboard ? (res.business_boosts ?? []).length > 0 : undefined,
    },
    routing,
    { includeDashboard, now: options.now }
  );
}

export interface BoostEligibilityInputs {
  /** Owner users.country (first choice). */
  ownerCountry: string | null | undefined;
  /** Primary active location address country (fallback). */
  locationCountry: string | null | undefined;
  itemCount: number;
  supportedPaymentSystems: readonly PaymentSystemRow[];
  /** Dashboard only: latest sale, or null when never sold. */
  lastSaleAt?: string | null;
  hasExistingBoosts?: boolean;
}

/**
 * Pure boost eligibility rules shared by loadBoostEligibility (one business) and the
 * promote-nudge job (batched candidates), so both always apply the same rule.
 */
export function evaluateBoostEligibility(
  input: BoostEligibilityInputs,
  routing: Pick<PaymentRoutingService, 'countrySupportsBoostPayments'>,
  options: { includeDashboard?: boolean; now?: Date } = {}
): BoostEligibility {
  const rawCountry = input.ownerCountry ?? input.locationCountry ?? null;
  const country = isoCountryCode(rawCountry);
  const itemCount = Number(input.itemCount ?? 0) || 0;
  const paymentSupported = routing.countrySupportsBoostPayments(
    country,
    input.supportedPaymentSystems
  );

  const reasons: BoostIneligibleReason[] = [];
  if (!paymentSupported) reasons.push('payment_country_unsupported');
  if (itemCount < BOOST_MIN_ITEMS) reasons.push('not_enough_items');
  const eligible = reasons.length === 0;
  const result: BoostEligibility = {
    eligible,
    reason: reasons[0] ?? null,
    reasons,
    itemCount,
    minItemsRequired: BOOST_MIN_ITEMS,
    country,
    paymentSupported,
  };
  if (options.includeDashboard !== true) return result;

  const rawSale = input.lastSaleAt ?? null;
  const saleTime = rawSale ? Date.parse(rawSale) : NaN;
  const now = (options.now ?? new Date()).getTime();
  const hasSale = Number.isFinite(saleTime);
  const recentSale = hasSale && saleTime >= now - BOOST_NO_SALES_DAYS * DAY_MS;
  return {
    ...result,
    lastSaleAt: hasSale ? rawSale : null,
    daysSinceLastSale: hasSale ? Math.max(0, Math.floor((now - saleTime) / DAY_MS)) : null,
    suggestPromoteNoRecentSales: eligible && !recentSale,
    hasExistingBoosts: input.hasExistingBoosts === true,
  };
}

export function assertBoostEligibility(e: BoostEligibility): void {
  if (e.eligible) return;
  const unsupported = e.reason === 'payment_country_unsupported';
  const code = unsupported ? 'BOOST_PAYMENT_COUNTRY_UNSUPPORTED' : 'BOOST_NOT_ENOUGH_ITEMS';
  const en = unsupported
    ? 'Boosts are not available in your country yet. They are available in countries where online payments are supported.'
    : 'Add at least ' + BOOST_MIN_ITEMS + ' items to boost your business. You currently have ' + e.itemCount + '.';
  const fr = unsupported
    ? 'Les boosts ne sont pas encore disponibles dans votre pays. Ils sont proposés dans les pays où les paiements en ligne sont pris en charge.'
    : 'Ajoutez au moins ' + BOOST_MIN_ITEMS + ' articles pour booster votre activité. Vous en avez actuellement ' + e.itemCount + '.';
  throw new BadRequestException({
    success: false,
    statusCode: 400,
    code,
    errorCode: code,
    error: en,
    message: en,
    messages: { en, fr },
    itemCount: e.itemCount,
    minItemsRequired: BOOST_MIN_ITEMS,
  });
}
