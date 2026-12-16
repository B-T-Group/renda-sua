import { HttpException, HttpStatus } from '@nestjs/common';
import { ORDER_TABLE_EDITABLE_STATUSES } from './order-table.util';

/**
 * Eat-in "I'm here": the client tells the restaurant they have arrived.
 * Only a signal: no GPS or proximity check, and payment is unchanged
 * (Complete order still releases the money).
 */

/** Statuses where "I'm here" means something: confirmed, preparing, ready. */
export const ORDER_ARRIVED_ACTIVE_STATUSES = ORDER_TABLE_EDITABLE_STATUSES;

export type OrderArrivedOrder = {
  current_status?: string | null;
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
};

export type OrderArrivedErrorCode =
  | 'ARRIVED_NOT_EAT_IN'
  | 'ARRIVED_EAT_IN_UNAVAILABLE'
  | 'ARRIVED_ORDER_NOT_ACTIVE';

const MESSAGES: Record<OrderArrivedErrorCode, string> = {
  ARRIVED_NOT_EAT_IN: 'You can only say you are here on an eat-in order.',
  ARRIVED_EAT_IN_UNAVAILABLE:
    'The restaurant could not offer a table for this order, so there is no eat-in to arrive for.',
  ARRIVED_ORDER_NOT_ACTIVE:
    'You can say you are here only while the order is confirmed, preparing or ready.',
};

export function orderArrivedError(code: OrderArrivedErrorCode): HttpException {
  return new HttpException(
    { success: false, error: code, message: MESSAGES[code] },
    HttpStatus.BAD_REQUEST
  );
}

/** Eat-in order, table not refused, still active. Throws a 400 otherwise. */
export function assertCanSignalArrival(order: OrderArrivedOrder): void {
  if (order.eat_in !== true) throw orderArrivedError('ARRIVED_NOT_EAT_IN');
  if (order.eat_in_unavailable === true) {
    throw orderArrivedError('ARRIVED_EAT_IN_UNAVAILABLE');
  }
  const status = order.current_status ?? '';
  if (!(ORDER_ARRIVED_ACTIVE_STATUSES as readonly string[]).includes(status)) {
    throw orderArrivedError('ARRIVED_ORDER_NOT_ACTIVE');
  }
}
