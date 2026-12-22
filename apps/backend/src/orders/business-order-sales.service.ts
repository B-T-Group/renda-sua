import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { isActivePersona } from '../users/persona.util';
import { NON_SALE_ORDER_STATUSES } from '../dashboard/dashboard-today.util';
import { ORDER_TERMINAL_STATUSES } from './orders-list-page.util';
import {
  parseSalesPeriod,
  parseSalesStatus,
  salesPeriodWindow,
  SALES_COMPLETED_STATUSES,
  type SalesPeriod,
  type SalesStatusFilter,
} from './business-order-sales.period';
import {
  groupSalesByItem,
  pickSalesCurrency,
  summarizeSales,
  toSalesOrderRow,
  type SalesOrderLike,
} from './business-order-sales.util';

export interface BusinessSalesQuery {
  period?: string;
  location?: string;
  businessLocationId?: string;
  business_location_id?: string;
  status?: string;
}

export interface BusinessSalesScope {
  businessId: string;
  /**
   * Owner's timezone (users.timezone), same as GET /dashboard/aggregates.
   * undefined = look up the business owner's timezone (delegate requests).
   */
  timezone?: string | null;
  /** Restrict to one location (owner filter or the delegate's location). */
  locationId?: string | null;
}

type SalesOrderRow = ReturnType<typeof toSalesOrderRow>;

export interface BusinessSalesResponse {
  success: true;
  period: SalesPeriod;
  status: SalesStatusFilter;
  timezone: string;
  windowStart: string;
  windowEnd: string;
  locationId: string | null;
  currency: string | null;
  summary: {
    orderCount: number;
    totalItemsSold: number;
    merchantRevenue: number;
    itemTaxTotal: number;
  };
  orders: Array<{
    id: string;
    orderNumber: string | null;
    createdAt: string;
    currentStatus: string | null;
    currency: string | null;
    businessLocationId: string | null;
    businessLocationName: string | null;
    clientName: string | null;
    fulfillmentMethod: string | null;
    fulfillmentTiming: string | null;
    paymentTiming: string | null;
    paymentStatus: string | null;
    paymentMethod: string | null;
    reconciliationStatus: string | null;
    eatIn: boolean | null;
    tableLabel: string | null;
    isCookedFoodPickup: boolean | null;
    pricingVersion: number;
    merchantAmount: number;
    itemTaxAmount: number;
    itemCount: number;
    items: Array<{
      id: string | null;
      itemId: string | null;
      itemVariantId: string | null;
      itemName: string | null;
      variantName: string | null;
      quantity: number;
      thumbnailUrl: string | null;
    }>;
  }>;
  items: Array<{
    itemId: string | null;
    itemVariantId: string | null;
    itemName: string;
    variantName: string | null;
    thumbnailUrl: string | null;
    quantitySold: number;
    orderCount: number;
    merchantRevenue: number;
    currency: string | null;
  }>;
}

function toCamelOrder(
  r: SalesOrderRow
): BusinessSalesResponse['orders'][number] {
  return {
    id: r.id,
    orderNumber: r.order_number,
    createdAt: r.created_at,
    currentStatus: r.current_status,
    currency: r.currency,
    businessLocationId: r.business_location_id,
    businessLocationName: r.business_location?.name ?? null,
    clientName: r.client_name,
    fulfillmentMethod: r.fulfillment_method,
    fulfillmentTiming: r.fulfillment_timing,
    paymentTiming: r.payment_timing,
    paymentStatus: r.payment_status,
    paymentMethod: r.payment_method,
    reconciliationStatus: r.reconciliation_status,
    eatIn: r.eat_in,
    tableLabel: r.table_label,
    isCookedFoodPickup: r.is_cooked_food_pickup,
    pricingVersion: r.pricing_version,
    merchantAmount: r.merchant_amount,
    itemTaxAmount: r.item_tax_amount,
    itemCount: r.item_count,
    items: r.items.map((l) => ({
      id: l.id,
      itemId: l.item_id,
      itemVariantId: l.item_variant_id,
      itemName: l.item_name,
      variantName: l.variant_name,
      quantity: l.quantity,
      thumbnailUrl: l.thumbnail_url,
    })),
  };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every sale order in the window with its lines, in one Hasura request.
 * Orders are read through idx_orders_business_created (business) or
 * idx_orders_business_location_id (location); lines through
 * idx_order_items_order_id. No per-order queries.
 *
 * Only the columns the Orders row and the item breakdown render are selected:
 * no service_fee, commission, delivery fee or buyer totals.
 */
export const BUSINESS_SALES_QUERY = `
  query BusinessOrderSales($where: orders_bool_exp!) {
    orders(
      where: $where
      order_by: [{ created_at: desc }, { id: desc }]
    ) {
      id
      order_number
      created_at
      current_status
      currency
      business_location_id
      pricing_version
      subtotal
      merchant_items_subtotal
      item_tax_amount
      fulfillment_method
      fulfillment_timing
      payment_timing
      payment_status
      payment_method
      reconciliation_status
      eat_in
      table_label
      is_cooked_food_pickup
      client { user { first_name last_name } }
      business_location { id name }
      order_items {
        id
        item_id
        item_variant_id
        item_name
        variant_name
        quantity
        unit_price
        total_price
        merchant_unit_price
        variant_snapshot
        item {
          item_images(order_by: { display_order: asc }, limit: 3) {
            image_url
            display_url
            image_type
          }
        }
      }
    }
  }
`;

@Injectable()
export class BusinessOrderSalesService {
  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly hasuraUserService: HasuraUserService
  ) {}

  /** GET /orders/sales for the signed-in business owner. */
  async getForBusinessOwner(
    query: BusinessSalesQuery,
    now: Date = new Date()
  ): Promise<BusinessSalesResponse> {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException(
        'Order sales are only available to businesses',
        HttpStatus.FORBIDDEN
      );
    }
    const locationId = this.readLocation(query);
    if (locationId) {
      await this.assertLocationOwned(user.business.id, locationId);
    }
    return this.getSales(
      {
        businessId: user.business.id,
        timezone: (user as { timezone?: string | null }).timezone ?? null,
        locationId,
      },
      query,
      now
    );
  }

  /** Shared by the owner route and GET /delegate/orders/sales. */
  async getSales(
    scope: BusinessSalesScope,
    query: BusinessSalesQuery,
    now: Date = new Date()
  ): Promise<BusinessSalesResponse> {
    const period = parseSalesPeriod(query.period);
    if (!period) {
      throw new HttpException(
        'period must be one of today, yesterday, 7d, 30d',
        HttpStatus.BAD_REQUEST
      );
    }
    const status = parseSalesStatus(query.status);
    if (!status) {
      throw new HttpException(
        'status must be one of all, active, completed',
        HttpStatus.BAD_REQUEST
      );
    }
    const timezone =
      scope.timezone !== undefined
        ? scope.timezone
        : await this.ownerTimezone(scope.businessId);
    const window = salesPeriodWindow(period, timezone, now);

    const and: Record<string, unknown>[] = [
      { business_id: { _eq: scope.businessId } },
      { created_at: { _gte: window.startIso, _lt: window.endIso } },
      { current_status: { _nin: [...NON_SALE_ORDER_STATUSES] } },
    ];
    if (scope.locationId) {
      and.push({ business_location_id: { _eq: scope.locationId } });
    }
    if (status === 'completed') {
      and.push({ current_status: { _in: [...SALES_COMPLETED_STATUSES] } });
    } else if (status === 'active') {
      and.push({ current_status: { _nin: [...ORDER_TERMINAL_STATUSES] } });
    }

    const res = await this.hasuraSystemService.executeQuery<{
      orders: SalesOrderLike[];
    }>(BUSINESS_SALES_QUERY, { where: { _and: and } });
    const orders = res?.orders ?? [];
    const currency = pickSalesCurrency(orders, null);
    const summary = summarizeSales(orders);
    return {
      success: true,
      period,
      status,
      timezone: window.zone,
      windowStart: window.startIso,
      windowEnd: window.endIso,
      locationId: scope.locationId ?? null,
      currency,
      summary: {
        orderCount: summary.order_count,
        totalItemsSold: summary.total_items_sold,
        merchantRevenue: summary.merchant_revenue,
        itemTaxTotal: summary.item_tax_total,
      },
      orders: orders.map((o) => toCamelOrder(toSalesOrderRow(o))),
      items: groupSalesByItem(orders, currency).map((g) => ({
        itemId: g.item_id,
        itemVariantId: g.item_variant_id,
        itemName: g.item_name,
        variantName: g.variant_name,
        thumbnailUrl: g.thumbnail_url,
        quantitySold: g.quantity_sold,
        orderCount: g.order_count,
        merchantRevenue: g.merchant_revenue,
        currency: g.currency,
      })),
    };
  }

  private async ownerTimezone(businessId: string): Promise<string | null> {
    const res = await this.hasuraSystemService.executeQuery<{
      businesses_by_pk: { user?: { timezone?: string | null } | null } | null;
    }>(
      `query BusinessOwnerTimezone($id: uuid!) {
        businesses_by_pk(id: $id) { user { timezone } }
      }`,
      { id: businessId }
    );
    return res?.businesses_by_pk?.user?.timezone ?? null;
  }

  private readLocation(query: BusinessSalesQuery): string | null {
    const raw =
      query.businessLocationId ?? query.business_location_id ?? query.location;
    if (raw === undefined || raw === null || raw === '') return null;
    if (!UUID_RE.test(String(raw))) {
      throw new HttpException('Invalid location id', HttpStatus.BAD_REQUEST);
    }
    return String(raw);
  }

  private async assertLocationOwned(businessId: string, locationId: string) {
    const res = await this.hasuraSystemService.executeQuery<{
      business_locations_by_pk: { business_id: string } | null;
    }>(
      `query SalesLocationOwner($id: uuid!) {
        business_locations_by_pk(id: $id) { business_id }
      }`,
      { id: locationId }
    );
    if (res?.business_locations_by_pk?.business_id !== businessId) {
      throw new HttpException('Location not found', HttpStatus.NOT_FOUND);
    }
  }
}
