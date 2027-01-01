/** Delivery statuses in which the client may start a doorstep Mobile Money payment. */
export const CASH_DELIVERY_CLIENT_PAYMENT_STATUSES: readonly string[] = [
  'picked_up',
  'in_transit',
  'out_for_delivery',
];

export const DOORSTEP_CLIENT_COOLDOWN_SECONDS = 30;
export const DOORSTEP_CLIENT_KEY_PREFIX = 'cash-delivery-client:';
