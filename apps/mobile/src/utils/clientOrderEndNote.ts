import type { Order } from '../types/agent';

/** One line of buyer copy: an i18n key, its English fallback and optional values. */
export type EndNoteLine = {
  key: string;
  defaultValue: string;
  /** Money placeholders the caller formats: amount + currency. */
  money?: { amount: number; currency: string };
};

export type ClientOrderEndNote = {
  /** Why the order ended. Null when nothing reliable can be said. */
  reason: EndNoteLine | null;
  /** Shown only when the order data proves a refund happened or is pending. */
  refund: EndNoteLine | null;
};

const END_STATUSES = new Set(['cancelled', 'failed', 'refunded']);

type History = NonNullable<Order['order_status_history']>[number];

function lastCancelRow(order: Order): History | null {
  const rows = (order.order_status_history ?? []).filter(
    (row) => row.status === 'cancelled'
  );
  if (rows.length === 0) return null;
  return rows.reduce((latest, row) =>
    Date.parse(row.created_at) >= Date.parse(latest.created_at) ? row : latest
  );
}

function reasonFor(order: Order): EndNoteLine | null {
  const status = order.current_status;
  if (status === 'failed') {
    return {
      key: 'orders.client.end.failed',
      defaultValue: 'The delivery couldn’t be completed.',
    };
  }
  if (status !== 'cancelled') return null;
  const row = lastCancelRow(order);
  const actor = row?.changed_by_type ?? null;
  const before = row?.previous_status ?? null;
  if (actor === 'client') {
    return {
      key: 'orders.client.end.cancelledByYou',
      defaultValue: 'You cancelled this order.',
    };
  }
  if (actor === 'business') {
    return before === 'pending' || before === 'pending_payment'
      ? {
          key: 'orders.client.end.storeDeclined',
          defaultValue: 'The store couldn’t accept your order.',
        }
      : {
          key: 'orders.client.end.storeCancelled',
          defaultValue: 'The store cancelled this order.',
        };
  }
  if (actor === 'system') {
    if (before === 'pending') {
      return {
        key: 'orders.client.end.notAccepted',
        defaultValue: 'The store didn’t accept your order in time.',
      };
    }
    if (before === 'pending_payment') {
      return {
        key: 'orders.client.end.paymentIncomplete',
        defaultValue: 'Payment wasn’t completed, so the order was cancelled.',
      };
    }
  }
  return null;
}

/**
 * A refund line only when the data proves it: a refunded order or payment, a
 * refunded deposit, or a deposit refund still pending. A paid order that was
 * cancelled gets no refund wording until one of those is true.
 */
function refundFor(order: Order): EndNoteLine | null {
  const currency = order.currency || 'XAF';
  const total = Number(order.total_amount ?? 0);
  const deposit = Number(order.deposit_amount ?? 0);
  if (order.payment_status === 'partially_refunded') {
    return {
      key: 'orders.client.end.refundedPartial',
      defaultValue: 'Part of your payment was refunded.',
    };
  }
  if (
    (order.current_status === 'refunded' || order.payment_status === 'refunded') &&
    total > 0
  ) {
    return {
      key: 'orders.client.end.refunded',
      defaultValue: 'Refunded: {{amount}}.',
      money: { amount: total, currency },
    };
  }
  if (order.deposit_refund_status === 'refunded' && deposit > 0) {
    return {
      key: 'orders.client.end.refunded',
      defaultValue: 'Refunded: {{amount}}.',
      money: { amount: deposit, currency },
    };
  }
  if (order.deposit_refund_status === 'pending' && deposit > 0) {
    return {
      key: 'orders.client.end.refundPending',
      defaultValue: 'Your refund of {{amount}} is being processed.',
      money: { amount: deposit, currency },
    };
  }
  return null;
}

export function clientOrderEndNote(order: Order): ClientOrderEndNote | null {
  if (!END_STATUSES.has(order.current_status)) return null;
  const reason = reasonFor(order);
  const refund = refundFor(order);
  return reason || refund ? { reason, refund } : null;
}
