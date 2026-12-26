export const COMPLETED_ORDER_STATUSES = [
  'delivered',
  'complete',
  'completed',
] as const;

export const CANCELLED_ORDER_STATUSES = [
  'cancelled',
  'failed',
  'refunded',
] as const;

export const isCompletedOrderStatus = (
  status: string | undefined | null
): boolean =>
  COMPLETED_ORDER_STATUSES.includes(
    status as (typeof COMPLETED_ORDER_STATUSES)[number]
  );

export const isCancelledOrderStatus = (
  status: string | undefined | null
): boolean =>
  CANCELLED_ORDER_STATUSES.includes(
    status as (typeof CANCELLED_ORDER_STATUSES)[number]
  );

/**
 * Refund outcomes that need nothing more from the client home.
 * Valid Hasura `order_status` enum values only — do not include `completed`.
 */
export const RESOLVED_REFUND_ORDER_STATUSES = [
  'refund_approved_full',
  'refund_approved_partial',
  'refund_approved_replace',
  'refund_processing',
  'refund_rejected',
  'refund_failed',
] as const;

/**
 * Closed statuses the shop home does not render. `delivered` stays in:
 * the "Orders Requiring Action" banner still needs those rows.
 */
export const CLIENT_SHOP_HOME_CLOSED_STATUSES = [
  'complete',
  'cancelled',
  'failed',
  'refunded',
  ...RESOLVED_REFUND_ORDER_STATUSES,
] as const;

/** GET /orders filter for web shop home: live orders plus delivered. */
export const CLIENT_SHOP_HOME_ORDERS_FILTER = {
  current_status: { _nin: [...CLIENT_SHOP_HOME_CLOSED_STATUSES] },
};

export function partitionOrdersByActivity<
  T extends { current_status?: string | null },
>(orders: T[]): { active: T[]; completed: T[]; cancelled: T[] } {
  const active: T[] = [];
  const completed: T[] = [];
  const cancelled: T[] = [];

  orders.forEach((order) => {
    const status = order.current_status || '';
    if (isCancelledOrderStatus(status)) {
      cancelled.push(order);
    } else if (isCompletedOrderStatus(status)) {
      completed.push(order);
    } else {
      active.push(order);
    }
  });

  return { active, completed, cancelled };
}
