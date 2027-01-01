/** Client-initiated Mobile Money payment for orders that are paid after confirm or agent assignment. */
export interface DeferredPaymentOrder {
  id: string;
  current_status?: string | null;
  payment_status?: string | null;
  payment_source?: string | null;
  pay_after_merchant_confirm?: boolean | null;
  pay_after_agent_assigned?: boolean | null;
  payment_requested_at?: string | null;
  assigned_agent_id?: string | null;
  client_payment_phone?: string | null;
  client?: { user?: { phone_number?: string | null } | null } | null;
  order_status_history?: Array<{
    status?: string | null;
    created_at: string;
  }> | null;
}

export function isDeferredPaymentOrder(order: DeferredPaymentOrder): boolean {
  return (
    order.payment_source !== 'credit_card' &&
    (order.pay_after_agent_assigned === true ||
      order.pay_after_merchant_confirm === true)
  );
}

/** True while the order is unpaid and waiting for the client, including after the deadline. */
export function isAwaitingDeferredPayment(
  order: DeferredPaymentOrder
): boolean {
  if (!isDeferredPaymentOrder(order)) return false;
  const payment = String(order.payment_status ?? '').toLowerCase();
  if (['paid', 'authorized', 'cancelled', 'refunded'].includes(payment))
    return false;
  if (order.pay_after_agent_assigned === true) {
    return (
      order.current_status === 'assigned_to_agent' &&
      !!order.assigned_agent_id &&
      !!order.payment_requested_at
    );
  }
  return order.current_status === 'confirmed';
}

export function deferredPaymentDeadline(
  order: DeferredPaymentOrder,
  existingDeadline: Date | null
): Date | null {
  if (existingDeadline) return existingDeadline;
  if (order.pay_after_merchant_confirm !== true) return null;
  // Cooked food: three hours after confirmation (backend default).
  const confirmed = (order.order_status_history ?? [])
    .filter((h) => h.status === 'confirmed')
    .map((h) => Date.parse(h.created_at))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => b - a)[0];
  return confirmed == null ? null : new Date(confirmed + 3 * 60 * 60 * 1000);
}

export function deferredPaymentPhone(order: DeferredPaymentOrder): string {
  if (order.client_payment_phone !== undefined) {
    return order.client_payment_phone?.trim() || '';
  }
  return order.client?.user?.phone_number?.trim() || '';
}

export type DeferredRetryErrorKey =
  | 'expired'
  | 'notPayable'
  | 'notReady'
  | 'invalidPhone'
  | 'rateLimited'
  | 'uncertain'
  | 'providerRejected';

export function deferredRetryError(e: unknown): {
  key: DeferredRetryErrorKey | null;
  refresh: boolean;
} {
  const err = (e ?? {}) as { code?: string; error?: string };
  switch (err.code || err.error) {
    case 'PAYMENT_WINDOW_EXPIRED':
      return { key: 'expired', refresh: true };
    case 'ORDER_NOT_PAYABLE':
      return { key: 'notPayable', refresh: true };
    case 'ORDER_NOT_READY_FOR_PAYMENT':
    case 'ORDER_NOT_CONFIRMED':
      return { key: 'notReady', refresh: true };
    case 'INVALID_MOMO_PHONE':
    case 'INVALID_PHONE_NUMBER':
    case 'PHONE_COUNTRY_MISMATCH':
      return { key: 'invalidPhone', refresh: false };
    case 'RETRY_RATE_LIMITED':
      return { key: 'rateLimited', refresh: false };
    case 'PAYMENT_STATE_UNCERTAIN':
      return { key: 'uncertain', refresh: true };
    case 'PROVIDER_REJECTED':
      return { key: 'providerRejected', refresh: false };
    default:
      return { key: null, refresh: false };
  }
}
