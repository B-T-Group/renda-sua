import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { isActivePersona } from '../users/persona.util';
import {
  HANDOVER_BOOKING_STATUSES,
  NON_SALE_ORDER_STATUSES,
  RETURN_BOOKING_STATUSES,
  finiteAggregate,
  todayWindow,
} from './dashboard-today.util';

/** Orders the owner has to act on (accept, prepare, refund, close out). */
export const OPEN_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'preparing',
  'delivered',
  'refund_requested',
] as const;

/** Rolling sales window shown on the Locations list cards. */
export const LOCATION_SALES_WINDOW_DAYS = 30;

/** Safety cap so the aliased query stays small for unusual accounts. */
const MAX_LOCATIONS = 100;
/** Safety cap on inventory rows scanned for the low-stock count. */
const LOW_STOCK_SCAN_LIMIT = 5000;

export interface LocationAggregateDto {
  locationId: string;
  /** Distinct active items stocked at this location. */
  itemCount: number;
  /**
   * Sales over the last 30 days (rentals excluded): each order's business items
   * amount, never the client service fee (legacy: subtotal; net-priced: merchant_items_subtotal).
   */
  sales30dAmount: number;
  /** Orders behind sales30dAmount. */
  sales30dCount: number;
  /** Same as sales30dAmount, for today in the owner's time zone. */
  salesTodayAmount: number;
  salesTodayCount: number;
  /** Orders needing the owner: confirm, prepare, ready for pickup, refund, close out. */
  openOrderCount: number;
  /** Active stock rows that are out of stock or at/below their reorder point. */
  lowStockCount: number;
  /** Item views in the last 7 days across this location's inventory. */
  views7d: number;
  /** Active rental listings at this location. */
  rentalListingCount: number;
  /** Rental requests waiting for the owner's answer. */
  pendingRentalRequestCount: number;
  /** Bookings currently out (active or awaiting return). */
  activeRentalCount: number;
  /** Rental hand-overs due today. */
  rentalHandoversToday: number;
}

export interface LocationAggregatesDto {
  /** Start of the 30-day window, ISO instant. */
  salesWindowStart: string;
  salesWindowDays: number;
  locations: LocationAggregateDto[];
}

type Agg =
  | {
      aggregate?: {
        count?: number | null;
        sum?: {
          subtotal?: number | string | null;
          merchant_items_subtotal?: number | string | null;
        } | null;
      } | null;
    }
  | null
  | undefined;

function count(agg: Agg): number {
  return finiteAggregate(agg?.aggregate?.count);
}

/** Legacy sales (sum of subtotal) + net-priced sales (sum of merchant_items_subtotal). */
function businessSales(legacy: Agg, net: Agg): number {
  const sum =
    finiteAggregate(legacy?.aggregate?.sum?.subtotal) +
    finiteAggregate(net?.aggregate?.sum?.merchant_items_subtotal);
  return Math.round(sum * 100) / 100;
}

function salesCount(legacy: Agg, net: Agg): number {
  return count(legacy) + count(net);
}

/** Per-location stats for the business Locations tab. Scoped to the caller's business. */
@Injectable()
export class DashboardLocationAggregatesService {
  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService
  ) {}

  async getLocationAggregates(
    now: Date = new Date()
  ): Promise<LocationAggregatesDto> {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException(
        'Location aggregates require a business user',
        HttpStatus.FORBIDDEN
      );
    }
    const businessId = user.business.id;
    const window = todayWindow(user.timezone, now);
    const start30 = new Date(
      new Date(window.startIso).getTime() -
        (LOCATION_SALES_WINDOW_DAYS - 1) * 24 * 60 * 60 * 1000
    ).toISOString();
    // Calendar-day arithmetic can shift by an hour across DST; the rolling
    // window is only a summary, so a fixed offset from today's start is fine.
    const since7 = new Date(
      now.getTime() - 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const ids = await this.listLocationIds(businessId);
    if (ids.length === 0) {
      return {
        salesWindowStart: start30,
        salesWindowDays: LOCATION_SALES_WINDOW_DAYS,
        locations: [],
      };
    }

    const [stats, lowStock] = await Promise.all([
      this.readLocationStats(businessId, ids, {
        start30,
        startToday: window.startIso,
        end: window.endIso,
        since7,
      }),
      this.readLowStock(ids),
    ]);

    return {
      salesWindowStart: start30,
      salesWindowDays: LOCATION_SALES_WINDOW_DAYS,
      locations: ids.map((locationId, i) => ({
        locationId,
        itemCount: count(stats[`items_${i}`]),
        sales30dAmount: businessSales(stats[`s30_${i}`], stats[`s30n_${i}`]),
        sales30dCount: salesCount(stats[`s30_${i}`], stats[`s30n_${i}`]),
        salesTodayAmount: businessSales(stats[`std_${i}`], stats[`stdn_${i}`]),
        salesTodayCount: salesCount(stats[`std_${i}`], stats[`stdn_${i}`]),
        openOrderCount: count(stats[`open_${i}`]),
        lowStockCount: lowStock.get(locationId) ?? 0,
        views7d: count(stats[`views_${i}`]),
        rentalListingCount: count(stats[`listings_${i}`]),
        pendingRentalRequestCount: count(stats[`reqs_${i}`]),
        activeRentalCount: count(stats[`active_${i}`]),
        rentalHandoversToday: count(stats[`hand_${i}`]),
      })),
    };
  }

  /** The caller's own locations, primary first. This is the authorization scope. */
  private async listLocationIds(businessId: string): Promise<string[]> {
    const res = await this.hasuraSystemService.executeQuery<{
      business_locations: Array<{ id: string }>;
    }>(
      `query DashboardLocationIds($businessId: uuid!) {
        business_locations(
          where: { business_id: { _eq: $businessId } }
          order_by: [{ is_primary: desc }, { created_at: asc }]
          limit: ${MAX_LOCATIONS}
        ) { id }
      }`,
      { businessId }
    );
    return (res?.business_locations ?? []).map((row) => row.id);
  }

  private async readLocationStats(
    businessId: string,
    ids: string[],
    w: { start30: string; startToday: string; end: string; since7: string }
  ): Promise<Record<string, Agg>> {
    const varDefs = ids.map((_, i) => `$l${i}: uuid!`).join('\n        ');
    const variables: Record<string, unknown> = {
      businessId,
      start30: w.start30,
      startToday: w.startToday,
      end: w.end,
      since7: w.since7,
      nonSale: [...NON_SALE_ORDER_STATUSES],
      open: [...OPEN_ORDER_STATUSES],
      handover: [...HANDOVER_BOOKING_STATUSES],
      returns: [...RETURN_BOOKING_STATUSES],
      pickup: 'pickup',
      pendingRequest: 'pending',
    };
    const blocks = ids.map((id, i) => {
      variables[`l${i}`] = id;
      const orders = `business_id: { _eq: $businessId }, business_location_id: { _eq: $l${i} }`;
      const listing = `rental_location_listing: { business_location_id: { _eq: $l${i} } }`;
      return `
        items_${i}: business_inventory_aggregate(
          where: { business_location_id: { _eq: $l${i} }, is_active: { _eq: true } }
        ) { aggregate { count(columns: [item_id], distinct: true) } }
        s30_${i}: orders_aggregate(
          where: { ${orders}, created_at: { _gte: $start30, _lt: $end }, current_status: { _nin: $nonSale }, pricing_version: { _lt: 2 } }
        ) { aggregate { count sum { subtotal } } }
        s30n_${i}: orders_aggregate(
          where: { ${orders}, created_at: { _gte: $start30, _lt: $end }, current_status: { _nin: $nonSale }, pricing_version: { _gte: 2 } }
        ) { aggregate { count sum { merchant_items_subtotal } } }
        std_${i}: orders_aggregate(
          where: { ${orders}, created_at: { _gte: $startToday, _lt: $end }, current_status: { _nin: $nonSale }, pricing_version: { _lt: 2 } }
        ) { aggregate { count sum { subtotal } } }
        stdn_${i}: orders_aggregate(
          where: { ${orders}, created_at: { _gte: $startToday, _lt: $end }, current_status: { _nin: $nonSale }, pricing_version: { _gte: 2 } }
        ) { aggregate { count sum { merchant_items_subtotal } } }
        open_${i}: orders_aggregate(
          where: {
            ${orders}
            _or: [
              { current_status: { _in: $open } }
              { current_status: { _eq: ready_for_pickup }, fulfillment_method: { _eq: $pickup } }
            ]
          }
        ) { aggregate { count } }
        views_${i}: item_view_events_aggregate(
          where: {
            last_viewed_at: { _gte: $since7 }
            business_inventory: { business_location_id: { _eq: $l${i} }, is_active: { _eq: true } }
          }
        ) { aggregate { count } }
        listings_${i}: rental_location_listings_aggregate(
          where: { business_location_id: { _eq: $l${i} }, is_active: { _eq: true } }
        ) { aggregate { count } }
        reqs_${i}: rental_requests_aggregate(
          where: { status: { _eq: $pendingRequest }, ${listing} }
        ) { aggregate { count } }
        active_${i}: rental_bookings_aggregate(
          where: { status: { _in: $returns }, ${listing} }
        ) { aggregate { count } }
        hand_${i}: rental_bookings_aggregate(
          where: { status: { _in: $handover }, start_at: { _gte: $startToday, _lt: $end }, ${listing} }
        ) { aggregate { count } }`;
    });
    const query = `
      query DashboardLocationAggregates(
        $businessId: uuid!
        $start30: timestamptz!
        $startToday: timestamptz!
        $end: timestamptz!
        $since7: timestamptz!
        $nonSale: [order_status!]!
        $open: [order_status!]!
        $handover: [rental_booking_status_enum!]!
        $returns: [rental_booking_status_enum!]!
        $pickup: order_fulfillment_method_enum!
        $pendingRequest: rental_request_status_enum!
        ${varDefs}
      ) {${blocks.join('')}
      }
    `;
    return (
      (await this.hasuraSystemService.executeQuery<Record<string, Agg>>(
        query,
        variables
      )) ?? {}
    );
  }

  /** Out of stock, or at/below a reorder point the owner set. */
  private async readLowStock(ids: string[]): Promise<Map<string, number>> {
    const res = await this.hasuraSystemService.executeQuery<{
      business_inventory: Array<{
        business_location_id: string;
        computed_available_quantity?: number | null;
        reorder_point?: number | null;
      }>;
    }>(
      `query DashboardLocationLowStock($ids: [uuid!]!) {
        business_inventory(
          where: {
            business_location_id: { _in: $ids }
            is_active: { _eq: true }
            _or: [
              { computed_available_quantity: { _lte: 0 } }
              { reorder_point: { _gt: 0 } }
            ]
          }
          limit: ${LOW_STOCK_SCAN_LIMIT}
        ) { business_location_id computed_available_quantity reorder_point }
      }`,
      { ids }
    );
    const byLocation = new Map<string, number>();
    for (const row of res?.business_inventory ?? []) {
      const available = Number(row.computed_available_quantity ?? 0);
      const threshold = Math.max(Number(row.reorder_point ?? 0), 0);
      if (available <= threshold) {
        byLocation.set(
          row.business_location_id,
          (byLocation.get(row.business_location_id) ?? 0) + 1
        );
      }
    }
    return byLocation;
  }
}
