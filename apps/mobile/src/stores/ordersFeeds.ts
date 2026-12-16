import type { BusinessOrder, BusinessOrderFilters, OrdersSummary } from '../types/business/orders';
import { CASH_RECONCILIATION_STATUS } from '../utils/businessHomeOrders';
import { ACTIVE_ORDERS_FILTER } from '../utils/orderListGrouping';
import { OrdersFeed } from './OrdersFeed';

/** What a feed needs from an orders API (owner or delegate). */
export interface OrdersFeedApi {
  list: (filters?: BusinessOrderFilters) => Promise<{ success: boolean; orders?: unknown[] }>;
  summary: (filters?: BusinessOrderFilters) => Promise<OrdersSummary>;
}

async function listOrders(
  api: OrdersFeedApi,
  filters?: BusinessOrderFilters
): Promise<BusinessOrder[]> {
  const res = await api.list(filters);
  return res.success && res.orders ? (res.orders as BusinessOrder[]) : [];
}

/** Active (non-terminal) orders plus the summary counts, for one scope. */
export function createActiveOrdersFeed(
  api: OrdersFeedApi,
  scope?: Pick<BusinessOrderFilters, 'business_location_id'>
): OrdersFeed {
  const filters = { ...(scope ?? {}), ...ACTIVE_ORDERS_FILTER } as BusinessOrderFilters;
  return new OrdersFeed({
    fetchOrders: () => listOrders(api, filters),
    fetchSummary: () => api.summary(scope),
  });
}

/**
 * Orders with a pending cash reconciliation. They are usually delivered, so the
 * active feed never returns them, yet Home and the Issues chip must show them.
 * A tiny query (partial index on business_id where reconciliation is pending).
 */
export function createCashOrdersFeed(
  api: OrdersFeedApi,
  scope?: Pick<BusinessOrderFilters, 'business_location_id'>
): OrdersFeed {
  const filters = {
    ...(scope ?? {}),
    reconciliation_status: CASH_RECONCILIATION_STATUS,
  } as BusinessOrderFilters;
  return new OrdersFeed({ fetchOrders: () => listOrders(api, filters) });
}
