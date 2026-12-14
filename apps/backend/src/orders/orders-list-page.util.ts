import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Keyset paging and status groups for the business Orders list.
 *
 * Paging is opt-in: GET /orders without before_created_at, before_id or
 * page_size keeps returning the full list exactly as before.
 *
 * The status groups mirror apps/mobile/src/utils/orderListGrouping.ts. Only
 * valid order_status enum values belong here (an alias such as 'completed'
 * would make a Hasura _in/_nin query fail).
 */
export const ORDERS_PAGE_DEFAULT_SIZE = 20;
export const ORDERS_PAGE_MAX_SIZE = 50;

export const ORDER_COMPLETED_STATUSES = ['delivered', 'complete'] as const;
/** Cancelled, refunded and every resolved refund-pipeline status. */
export const ORDER_CANCELLED_STATUSES = [
  'cancelled',
  'refunded',
  'refund_approved_full',
  'refund_approved_partial',
  'refund_approved_replace',
  'refund_processing',
  'refund_rejected',
  'refund_failed',
] as const;
export const ORDER_FAILED_STATUSES = ['failed'] as const;
/** Everything that is no longer an active order. */
export const ORDER_TERMINAL_STATUSES = [
  ...ORDER_COMPLETED_STATUSES,
  ...ORDER_CANCELLED_STATUSES,
  ...ORDER_FAILED_STATUSES,
] as const;

export type OrdersSummaryGroup = 'active' | 'completed' | 'cancelled' | 'failed';

export interface OrdersSummary {
  active: number;
  completed: number;
  cancelled: number;
  failed: number;
}

export interface OrdersPageRequest {
  pageSize: number;
  cursor?: { createdAt: string; id: string };
}

export interface OrdersPageCursor {
  created_at: string;
  id: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Hasura returns timestamptz with microseconds and an offset; keep it verbatim.
const TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

function bad(message: string): never {
  throw new HttpException(message, HttpStatus.BAD_REQUEST);
}

/**
 * Reads the paging query params. Returns undefined (legacy full list) when
 * none is present. A cursor needs both before_created_at and before_id.
 */
export function parseOrdersPage(params: {
  before_created_at?: string;
  before_id?: string;
  page_size?: string;
}): OrdersPageRequest | undefined {
  const { before_created_at, before_id, page_size } = params;
  const hasCreatedAt = before_created_at != null && before_created_at !== '';
  const hasId = before_id != null && before_id !== '';
  const hasSize = page_size != null && page_size !== '';
  if (!hasCreatedAt && !hasId && !hasSize) return undefined;
  if (hasCreatedAt !== hasId) {
    bad('before_created_at and before_id must be sent together');
  }
  let pageSize = ORDERS_PAGE_DEFAULT_SIZE;
  if (hasSize) {
    const n = Number(page_size);
    if (!Number.isFinite(n)) bad('page_size must be a number');
    pageSize = Math.min(ORDERS_PAGE_MAX_SIZE, Math.max(1, Math.floor(n)));
  }
  if (!hasCreatedAt || !hasId) return { pageSize };
  if (!TIMESTAMP_RE.test(before_created_at as string)) {
    bad('before_created_at must be an ISO timestamp');
  }
  if (!UUID_RE.test(before_id as string)) bad('before_id must be a UUID');
  return {
    pageSize,
    cursor: { createdAt: before_created_at as string, id: before_id as string },
  };
}

/** Rows strictly after the cursor in (created_at desc, id desc) order. */
export function buildOrdersCursorWhere(
  cursor?: OrdersPageRequest['cursor']
): Record<string, unknown> | undefined {
  if (!cursor) return undefined;
  return {
    _or: [
      { created_at: { _lt: cursor.createdAt } },
      { created_at: { _eq: cursor.createdAt }, id: { _lt: cursor.id } },
    ],
  };
}

/**
 * Trims the pageSize + 1 rows fetched to one page and derives the next
 * cursor from the last row kept (its created_at string is passed back as is).
 */
export function finishOrdersPage<T extends { id: string; created_at?: string }>(
  rows: T[],
  pageSize: number
): { orders: T[]; has_more: boolean; next_cursor: OrdersPageCursor | null } {
  const has_more = rows.length > pageSize;
  const orders = has_more ? rows.slice(0, pageSize) : rows;
  const last = orders[orders.length - 1];
  return {
    orders,
    has_more,
    next_cursor:
      has_more && last?.created_at
        ? { created_at: last.created_at, id: last.id }
        : null,
  };
}

/** Optional single or list status filter for a summary or page, as a Hasura where. */
export function statusGroupWhere(
  group: OrdersSummaryGroup
): Record<string, unknown> {
  switch (group) {
    case 'active':
      return { current_status: { _nin: [...ORDER_TERMINAL_STATUSES] } };
    case 'completed':
      return { current_status: { _in: [...ORDER_COMPLETED_STATUSES] } };
    case 'cancelled':
      return { current_status: { _in: [...ORDER_CANCELLED_STATUSES] } };
    default:
      return { current_status: { _in: [...ORDER_FAILED_STATUSES] } };
  }
}

const SUMMARY_GROUPS: OrdersSummaryGroup[] = [
  'active',
  'completed',
  'cancelled',
  'failed',
];

/**
 * One Hasura request, four index-backed counts (idx_orders_business_status
 * for a business, idx_orders_business_location_id for a location).
 */
export const ORDERS_SUMMARY_QUERY = `
  query OrdersSummary(
    $active: orders_bool_exp!
    $completed: orders_bool_exp!
    $cancelled: orders_bool_exp!
    $failed: orders_bool_exp!
  ) {
    active: orders_aggregate(where: $active) { aggregate { count } }
    completed: orders_aggregate(where: $completed) { aggregate { count } }
    cancelled: orders_aggregate(where: $cancelled) { aggregate { count } }
    failed: orders_aggregate(where: $failed) { aggregate { count } }
  }
`;

export function buildOrdersSummaryVariables(
  scope: Record<string, unknown>
): Record<OrdersSummaryGroup, Record<string, unknown>> {
  const vars = {} as Record<OrdersSummaryGroup, Record<string, unknown>>;
  for (const group of SUMMARY_GROUPS) {
    vars[group] = { _and: [scope, statusGroupWhere(group)] };
  }
  return vars;
}

export function readOrdersSummary(result: any): OrdersSummary {
  const count = (key: OrdersSummaryGroup) =>
    Number(result?.[key]?.aggregate?.count ?? 0) || 0;
  return {
    active: count('active'),
    completed: count('completed'),
    cancelled: count('cancelled'),
    failed: count('failed'),
  };
}

/**
 * Status-set filter a delegate may send ({ current_status: { _in | _nin: [...] } }).
 * Anything else (a plain string, other operators) is ignored here.
 */
export function statusSetWhere(
  filters: unknown
): Record<string, unknown> | undefined {
  const status = (filters as { current_status?: unknown } | undefined)
    ?.current_status;
  if (!status || typeof status !== 'object') return undefined;
  const out: Record<string, string[]> = {};
  for (const op of ['_in', '_nin'] as const) {
    const list = (status as Record<string, unknown>)[op];
    if (Array.isArray(list) && list.every((s) => typeof s === 'string')) {
      out[op] = list as string[];
    }
  }
  return Object.keys(out).length ? { current_status: out } : undefined;
}
