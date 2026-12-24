import { isPayAtPickupPending } from './orderPhase';

/**
 * What the pinned bar on the client order screen shows for the Complete order step.
 * - locked: store pickup that is not ready yet (greyed, so the step is visible early)
 * - slide: ready and paid (or authorised): the slide-to-complete bar
 * - pay: ready but the remainder is still due at pickup: a normal "Pay now" tap
 * - none: the bar shows whatever else applies today
 */
export type CompleteBarMode = 'none' | 'locked' | 'slide' | 'pay';

export interface CompleteBarOrder {
  current_status?: string | null;
  fulfillment_method?: string | null;
  payment_timing?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
}

const NOT_READY_STATUSES = new Set(['pending', 'confirmed', 'preparing']);

function isPickupOrder(order: CompleteBarOrder): boolean {
  return (
    order.fulfillment_method === 'pickup' ||
    order.payment_timing === 'pay_at_pickup'
  );
}

export function resolveCompleteBarMode(
  order: CompleteBarOrder,
  primaryActionId: string
): CompleteBarMode {
  if (primaryActionId === 'complete') {
    // Cash at Pickup: the store collects cash and completes (or reports a no-show).
    // The client never pays online and never completes the order.
    if (order.payment_method === 'cash_at_pickup') {
      return 'none';
    }
    return isPayAtPickupPending({
      paymentTiming: order.payment_timing,
      paymentStatus: order.payment_status,
    })
      ? 'pay'
      : 'slide';
  }
  if (
    primaryActionId === 'none' &&
    isPickupOrder(order) &&
    NOT_READY_STATUSES.has(order.current_status ?? '')
  ) {
    return 'locked';
  }
  return 'none';
}
