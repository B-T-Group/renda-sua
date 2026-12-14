import type {
  BusinessOrderFilters,
  OrdersPageParams,
} from '../types/business/orders';

/** Backend page size for closed-order sections ("Load more" adds this many). */
export const CLOSED_ORDERS_PAGE_SIZE = 20;

/**
 * Query string for GET /orders and GET /delegate/orders: the `filters` JSON
 * (blank values dropped) plus the keyset paging params when a page is asked for.
 */
export function buildOrdersQuery(
  filters?: BusinessOrderFilters,
  page?: Pick<OrdersPageParams, 'pageSize' | 'cursor'>
): string {
  const params: string[] = [];
  const clean = Object.entries(filters ?? {}).reduce(
    (acc, [key, value]) => {
      if (value !== '' && value != null) acc[key] = value;
      return acc;
    },
    {} as Record<string, unknown>
  );
  if (Object.keys(clean).length > 0) {
    params.push(`filters=${encodeURIComponent(JSON.stringify(clean))}`);
  }
  if (page) {
    params.push(`page_size=${page.pageSize ?? CLOSED_ORDERS_PAGE_SIZE}`);
    if (page.cursor) {
      params.push(
        `before_created_at=${encodeURIComponent(page.cursor.created_at)}`,
        `before_id=${encodeURIComponent(page.cursor.id)}`
      );
    }
  }
  return params.length ? `?${params.join('&')}` : '';
}
