import { formatClockTime } from './readyAt';

/**
 * Eat-in "I'm here". Mirrors backend `order-arrived.util.ts`: the customer can
 * signal arrival while the order is confirmed, preparing or ready, unless the
 * kitchen said there is no table. It is only a signal: payment is untouched.
 */
const ACTIVE_STATUSES = new Set(['confirmed', 'preparing', 'ready_for_pickup']);

export type OrderArrivedLike = {
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
  current_status?: string | null;
  client_arrived_at?: string | null;
};

function isActiveEatIn(order: OrderArrivedLike | null | undefined): boolean {
  return (
    order?.eat_in === true &&
    order.eat_in_unavailable !== true &&
    ACTIVE_STATUSES.has(order.current_status ?? '')
  );
}

/** Show the "I'm here" button. */
export function canSignalArrival(order: OrderArrivedLike | null | undefined): boolean {
  return isActiveEatIn(order) && !order?.client_arrived_at;
}

/** Customer has checked in and the order is still open. */
export function hasArrived(order: OrderArrivedLike | null | undefined): boolean {
  return isActiveEatIn(order) && Boolean(order?.client_arrived_at);
}

/** Arrival time as the app shows it: "12:52 PM" (EN) / "12 h 52" (FR), or null. */
export function arrivedTimeLabel(iso: string | null | undefined, locale: string): string | null {
  return iso ? formatClockTime(iso, locale) : null;
}

const ARRIVED_ERRORS: Record<string, { key: string; fallback: string }> = {
  ARRIVED_NOT_EAT_IN: {
    key: 'orders.arrived.errors.notEatIn',
    fallback: 'Check-in is only for orders you eat in.',
  },
  ARRIVED_EAT_IN_UNAVAILABLE: {
    key: 'orders.arrived.errors.noTable',
    fallback: 'The restaurant has no table for this order, so there is nothing to check in to.',
  },
  ARRIVED_ORDER_NOT_ACTIVE: {
    key: 'orders.arrived.errors.closed',
    fallback: 'This order is no longer open, so check-in is closed.',
  },
};

/** i18n key + fallback for a backend check-in error code. Unknown codes get the generic copy. */
export function arrivedErrorCopy(code: string | null | undefined): { key: string; fallback: string } {
  return (
    (code ? ARRIVED_ERRORS[code] : undefined) ?? {
      key: 'orders.arrived.errors.generic',
      fallback: 'Could not reach the restaurant. Check your connection and try again.',
    }
  );
}
