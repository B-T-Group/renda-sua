import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  businessOrderItemsAmount,
  type BusinessAmountOrderLike,
} from '../orders/business-order-amount.util';
import {
  pickSalesCurrency,
  round2,
  salesLineMerchantRevenue,
} from '../orders/business-order-sales.util';

export interface BusinessAnalytics {
  orderCountByStatus: Array<{ status: string; count: number }>;
  totalRevenue: number;
  orderCount: number;
  deliveredCount: number;
  cancelledCount: number;
  topItems: Array<{ itemName: string; quantity: number; totalRevenue: number }>;
  revenueByPeriod: Array<{ period: string; revenue: number; count: number }>;
  /** Currency of the business's orders in range (null when there are none). */
  currency: string | null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * created_at bounds for optional startDate / endDate.
 * - Full ISO timestamps are used as given.
 * - Date-only values (YYYY-MM-DD) cover the whole UTC day: startDate from
 *   00:00:00Z, endDate through 23:59:59.999Z.
 * Invalid values are a 400.
 */
export function analyticsDateBounds(
  startDate?: string,
  endDate?: string
): { _gte?: string; _lte?: string } | undefined {
  const parse = (raw: string | undefined, name: string, endOfDay: boolean) => {
    if (raw === undefined || raw === null || raw === '') return undefined;
    const value = String(raw).trim();
    if (DATE_ONLY.test(value)) {
      const t = Date.parse(`${value}T00:00:00.000Z`);
      if (!Number.isFinite(t)) {
        throw new HttpException(`Invalid ${name}`, HttpStatus.BAD_REQUEST);
      }
      return new Date(endOfDay ? t + 24 * 60 * 60 * 1000 - 1 : t).toISOString();
    }
    const t = Date.parse(value);
    if (!Number.isFinite(t) || !/\d{4}-\d{2}-\d{2}T/.test(value)) {
      throw new HttpException(`Invalid ${name}`, HttpStatus.BAD_REQUEST);
    }
    return new Date(t).toISOString();
  };
  const gte = parse(startDate, 'startDate', false);
  const lte = parse(endDate, 'endDate', true);
  if (!gte && !lte) return undefined;
  if (gte && lte && gte > lte) {
    throw new HttpException(
      'startDate must be before endDate',
      HttpStatus.BAD_REQUEST
    );
  }
  return { ...(gte ? { _gte: gte } : {}), ...(lte ? { _lte: lte } : {}) };
}

interface TopItemLine {
  item_id?: string | null;
  item_variant_id?: string | null;
  item_name: string | null;
  variant_name?: string | null;
  quantity: number | null;
  total_price?: number | null;
  unit_price?: number | null;
  merchant_unit_price?: number | null;
  order: {
    id: string;
    currency?: string | null;
    pricing_version?: number | null;
    subtotal?: number | null;
    merchant_items_subtotal?: number | null;
  };
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  /**
   * Get business analytics for a given business ID. Caller must ensure the user has access to this business.
   * startDate / endDate bound every figure by orders.created_at.
   */
  async getBusinessAnalytics(
    businessId: string,
    startDate?: string,
    endDate?: string
  ): Promise<BusinessAnalytics> {
    const bounds = analyticsDateBounds(startDate, endDate);
    try {
      const orderCountByStatusQuery = `
        query GetOrderCountByStatus($businessId: uuid!, $created: timestamptz_comparison_exp!) {
          orders_aggregate(where: { business_id: { _eq: $businessId }, created_at: $created }) {
            nodes {
              current_status
            }
          }
        }
      `;

      const statusResult = await this.hasuraSystemService.executeQuery(
        orderCountByStatusQuery,
        { businessId, created: bounds ?? {} }
      );
      const nodes =
        (statusResult?.orders_aggregate?.nodes as {
          current_status: string;
        }[]) ?? [];
      const statusCounts = nodes.reduce<Record<string, number>>((acc, n) => {
        acc[n.current_status] = (acc[n.current_status] ?? 0) + 1;
        return acc;
      }, {});
      const orderCountByStatus = Object.entries(statusCounts).map(
        ([status, count]) => ({
          status,
          count,
        })
      );

      const revenueQuery = `
        query GetRevenue($businessId: uuid!, $created: timestamptz_comparison_exp!) {
          orders_aggregate(
            where: {
              business_id: { _eq: $businessId }
              created_at: $created
              current_status: { _in: ["delivered", "complete"] }
            }
          ) {
            aggregate {
              count
            }
            nodes {
              currency
              subtotal
              pricing_version
              merchant_items_subtotal
            }
          }
        }
      `;
      const revenueResult = await this.hasuraSystemService.executeQuery(
        revenueQuery,
        { businessId, created: bounds ?? {} }
      );
      const revenueAgg = revenueResult?.orders_aggregate?.aggregate;
      // nodes sits next to aggregate in orders_aggregate (reading aggregate.nodes
      // always gave undefined, so totalRevenue was always 0).
      const revenueNodes =
        (revenueResult?.orders_aggregate?.nodes as
          | Array<BusinessAmountOrderLike & { currency?: string | null }>
          | undefined) ?? [];
      // Business revenue = item amounts only: never the client service fee or delivery fee.
      const totalRevenue = round2(
        revenueNodes.reduce((sum, o) => sum + businessOrderItemsAmount(o), 0)
      );
      const deliveredCount = Number(revenueAgg?.count ?? 0);

      const totalOrdersQuery = `
        query GetTotalOrders($businessId: uuid!, $created: timestamptz_comparison_exp!) {
          orders_aggregate(where: { business_id: { _eq: $businessId }, created_at: $created }) {
            aggregate {
              count
            }
          }
        }
      `;
      const totalResult = await this.hasuraSystemService.executeQuery(
        totalOrdersQuery,
        { businessId, created: bounds ?? {} }
      );
      const orderCount = Number(
        totalResult?.orders_aggregate?.aggregate?.count ?? 0
      );

      const cancelledQuery = `
        query GetCancelled($businessId: uuid!, $created: timestamptz_comparison_exp!) {
          orders_aggregate(
            where: {
              business_id: { _eq: $businessId }
              created_at: $created
              current_status: { _in: ["cancelled", "failed", "refunded"] }
            }
          ) {
            aggregate {
              count
            }
          }
        }
      `;
      const cancelledResult = await this.hasuraSystemService.executeQuery(
        cancelledQuery,
        { businessId, created: bounds ?? {} }
      );
      const cancelledCount = Number(
        cancelledResult?.orders_aggregate?.aggregate?.count ?? 0
      );

      // Every delivered/complete line in range (no row cap before grouping),
      // read through orders (business_id, created_at) then idx_order_items_order_id.
      const topItemsQuery = `
        query GetTopItems($businessId: uuid!, $created: timestamptz_comparison_exp!) {
          order_items(
            where: { order: { business_id: { _eq: $businessId }, created_at: $created, current_status: { _in: ["delivered", "complete"] } } }
          ) {
            item_id
            item_variant_id
            item_name
            variant_name
            quantity
            total_price
            unit_price
            merchant_unit_price
            order {
              id
              currency
              pricing_version
              subtotal
              merchant_items_subtotal
            }
          }
        }
      `;
      const topItemsResult = await this.hasuraSystemService.executeQuery(
        topItemsQuery,
        { businessId, created: bounds ?? {} }
      );
      const topItemNodes = (topItemsResult?.order_items as TopItemLine[]) ?? [];
      const itemAgg = topItemNodes.reduce<
        Record<
          string,
          { itemName: string; quantity: number; totalRevenue: number }
        >
      >((acc, row) => {
        const key = row.item_id
          ? `${row.item_id}|${row.item_variant_id ?? ''}`
          : `name:${row.item_name ?? 'Unknown'}|${row.variant_name ?? ''}`;
        if (!acc[key]) {
          const base = row.item_name ?? 'Unknown';
          acc[key] = {
            itemName: row.variant_name ? `${base} · ${row.variant_name}` : base,
            quantity: 0,
            totalRevenue: 0,
          };
        }
        acc[key].quantity += row.quantity ?? 0;
        // Business's own price: merchant_unit_price x qty on net-priced orders.
        acc[key].totalRevenue += salesLineMerchantRevenue(row.order ?? {}, row);
        return acc;
      }, {});
      const topItems = Object.values(itemAgg)
        .map((v) => ({ ...v, totalRevenue: round2(v.totalRevenue) }))
        .sort(
          (a, b) => b.totalRevenue - a.totalRevenue || b.quantity - a.quantity
        );

      const revenueByPeriodQuery = `
        query GetRevenueByPeriod($businessId: uuid!, $created: timestamptz_comparison_exp!) {
          orders(
            where: {
              business_id: { _eq: $businessId }
              created_at: $created
              current_status: { _in: ["delivered", "complete"] }
            }
            order_by: { created_at: asc }
          ) {
            created_at
            currency
            subtotal
            pricing_version
            merchant_items_subtotal
          }
        }
      `;
      const periodResult = await this.hasuraSystemService.executeQuery(
        revenueByPeriodQuery,
        { businessId, created: bounds ?? {} }
      );
      const periodOrders =
        (periodResult?.orders as Array<
          BusinessAmountOrderLike & {
            created_at: string;
            currency?: string | null;
          }
        >) ?? [];
      const byMonth: Record<string, { revenue: number; count: number }> = {};
      periodOrders.forEach((o) => {
        const d = new Date(o.created_at);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
          2,
          '0'
        )}`;
        if (!byMonth[key]) byMonth[key] = { revenue: 0, count: 0 };
        byMonth[key].revenue += businessOrderItemsAmount(o);
        byMonth[key].count += 1;
      });
      const revenueByPeriod = Object.entries(byMonth)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-12)
        .map(([period, v]) => ({
          period,
          revenue: round2(v.revenue),
          count: v.count,
        }));

      return {
        orderCountByStatus,
        totalRevenue,
        orderCount,
        deliveredCount,
        cancelledCount,
        topItems,
        revenueByPeriod,
        currency: pickSalesCurrency(
          revenueNodes.length ? revenueNodes : periodOrders,
          null
        ),
      };
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      this.logger.error('getBusinessAnalytics failed', err);
      throw new HttpException(
        err?.message ?? 'Failed to load analytics',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }
}
