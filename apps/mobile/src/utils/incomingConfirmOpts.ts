import type { ConfirmOrderPayload } from '../types/business/orders';

/**
 * What the incoming-order overlay forwards from the cooked-food confirm dialog
 * to the store. Everything the kitchen picked must pass through: dropping the
 * table left confirmed eat-in orders with no table (DEV, 2026-12-09).
 */
export function incomingConfirmOpts(payload: ConfirmOrderPayload) {
  return {
    ready_in_minutes: payload.ready_in_minutes,
    eat_in_unavailable: payload.eat_in_unavailable,
    table_label: payload.table_label,
    table_id: payload.table_id,
  };
}
