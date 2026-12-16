/**
 * Whether the client profile activation checklist may render.
 *
 * `useClientOrders` starts with an empty list, so "Place your first order"
 * looks unfinished until the list arrives — then the card can flip or
 * disappear. Do not trust that default until the request has settled.
 *
 * "Leave a review" is the same class of bug: it defaults to unchecked.
 * The ratings probe runs only after we know the client has placed an
 * order (the step is otherwise not needed), and the card stays hidden
 * until that probe settles.
 */

/** Client-given rating types. Agent-to-client ratings must not count. */
export const CLIENT_REVIEW_RATING_TYPES = [
  'client_to_agent',
  'client_to_item',
  'client_to_rental_item',
  'client_to_rental_business',
] as const;

export type CustomerActivationOrdersState = {
  /** True when the caller already passed `hasPlacedOrder` and no fetch is needed. */
  ordersProvided: boolean;
  ordersLoading: boolean;
  ordersError: string | null;
};

export type CustomerActivationReviewState = {
  /**
   * True once we know whether the client has placed a (non-cancelled) order.
   * The review probe is skipped until this is true and hasPlacedOrder is true.
   */
  hasPlacedOrder?: boolean;
  /** True when the caller already passed `hasLeftReview` and no fetch is needed. */
  reviewProvided?: boolean;
  reviewLoading?: boolean;
  reviewError?: string | null;
};

export type CustomerActivationVisibility = 'loading' | 'error' | 'hidden' | 'visible';

export function hasClientPlacedOrder(
  orders: Array<{ current_status?: string | null }>
): boolean {
  return orders.some((o) => o.current_status !== 'cancelled');
}

export function hasClientLeftReview(
  ratings: Array<{ id?: string | null }>
): boolean {
  return ratings.some((r) => !!r.id);
}

/**
 * Run the limit-1 ratings probe only after orders have settled and the
 * client has actually placed an order, unless the caller already passed
 * `hasLeftReview`.
 */
export function clientReviewQueryNeeded(
  s: CustomerActivationOrdersState &
    Pick<CustomerActivationReviewState, 'hasPlacedOrder' | 'reviewProvided'>
): boolean {
  if (s.reviewProvided) return false;
  if (!s.hasPlacedOrder) return false;
  if (!s.ordersProvided && (s.ordersLoading || s.ordersError)) return false;
  return true;
}

export function customerActivationVisibility(
  s: CustomerActivationOrdersState &
    CustomerActivationReviewState & { allStepsComplete: boolean }
): CustomerActivationVisibility {
  if (!s.ordersProvided && s.ordersLoading) return 'loading';
  if (!s.ordersProvided && s.ordersError) return 'error';

  if (clientReviewQueryNeeded(s)) {
    if (s.reviewLoading) return 'loading';
    if (s.reviewError) return 'error';
  }

  return s.allStepsComplete ? 'hidden' : 'visible';
}
