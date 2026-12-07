/**
 * Whether the client profile activation checklist may render.
 *
 * `useClientOrders` starts with an empty list, so "Place your first order"
 * looks unfinished until the list arrives — then the card can flip or
 * disappear. Do not trust that default until the request has settled.
 */

export type CustomerActivationOrdersState = {
  /** True when the caller already passed `hasPlacedOrder` and no fetch is needed. */
  ordersProvided: boolean;
  ordersLoading: boolean;
  ordersError: string | null;
};

export type CustomerActivationVisibility = 'loading' | 'error' | 'hidden' | 'visible';

export function hasClientPlacedOrder(
  orders: Array<{ current_status?: string | null }>
): boolean {
  return orders.some((o) => o.current_status !== 'cancelled');
}

export function customerActivationVisibility(
  s: CustomerActivationOrdersState & { allStepsComplete: boolean }
): CustomerActivationVisibility {
  if (!s.ordersProvided && s.ordersLoading) return 'loading';
  if (!s.ordersProvided && s.ordersError) return 'error';
  return s.allStepsComplete ? 'hidden' : 'visible';
}
