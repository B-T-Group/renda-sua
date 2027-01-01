/** Unified Pay on delivery: the client pays the courier in cash or by Mobile Money. */
export interface DoorstepOrder {
  payment_method?: string | null;
  payment_status?: string | null;
  current_status?: string | null;
  cash_collected_at?: string | null;
  client_doorstep_mobile_money_available?: boolean | null;
  cash_delivery_pending_mobile_payment?: {
    initiated_by: 'client' | 'agent';
    status: string;
    created_at?: string | null;
  } | null;
  total_amount?: number | string | null;
  client_cash_to_collect?: number | string | null;
  currency?: string | null;
}

export function isUnpaidDoorstepOrder(
  order: DoorstepOrder | null | undefined
): boolean {
  if (
    !order ||
    order.payment_method !== 'cash_at_delivery' ||
    order.cash_collected_at
  )
    return false;
  const payment = String(order.payment_status ?? '').toLowerCase();
  if (['paid', 'cancelled', 'refunded'].includes(payment)) return false;
  return ['picked_up', 'in_transit', 'out_for_delivery'].includes(
    order.current_status ?? ''
  );
}

export function canClientPayDoorstep(
  order: DoorstepOrder | null | undefined
): boolean {
  return (
    isUnpaidDoorstepOrder(order) &&
    order?.client_doorstep_mobile_money_available === true
  );
}

export function formatDoorstepAmount(order: DoorstepOrder): string {
  const raw =
    order.total_amount != null && Number(order.total_amount) > 0
      ? order.total_amount
      : order.client_cash_to_collect;
  const amount = Math.max(0, Number(raw) || 0);
  const currency = String(order.currency || 'XAF')
    .trim()
    .toUpperCase();
  const zeroDecimal =
    currency === 'XAF' || currency === 'XOF' || currency === 'CDF';
  const fixed = zeroDecimal ? String(Math.round(amount)) : amount.toFixed(2);
  const [whole, decimals] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return (
    grouped +
    (decimals ? '.' + decimals : '') +
    '\u00A0' +
    (currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency)
  );
}

export const DOORSTEP_COPY = {
  mobileMoney: {
    key: 'orders.doorstepPayment.next',
    fallback:
      'When they arrive, pay them {{amount}} in cash, or by Mobile Money with the Pay now button.',
  },
  cashOnly: {
    key: 'orders.doorstepPayment.nextCashOnly',
    fallback: 'When they arrive, pay them {{amount}} in cash.',
  },
};

export function doorstepNextCopy(order: DoorstepOrder | null | undefined) {
  if (!order || !isUnpaidDoorstepOrder(order)) return null;
  return canClientPayDoorstep(order)
    ? DOORSTEP_COPY.mobileMoney
    : DOORSTEP_COPY.cashOnly;
}

export function doorstepPendingAgentCopy(
  order: DoorstepOrder | null | undefined,
  language?: string | null
): string | null {
  if (
    !order ||
    order.payment_method !== 'cash_at_delivery' ||
    order.payment_status === 'paid' ||
    order.cash_collected_at ||
    ![
      'picked_up',
      'in_transit',
      'out_for_delivery',
      'awaiting_client_confirmation',
    ].includes(order.current_status ?? '')
  )
    return null;
  const pending = order.cash_delivery_pending_mobile_payment;
  if (!pending) return null;
  const fr = (language || 'fr').toLowerCase().startsWith('fr');
  const amount = formatDoorstepAmount(order);
  if (pending.initiated_by === 'client') {
    return fr
      ? 'Le client a demandé un paiement Mobile Money de ' +
          amount +
          '. En attente de son approbation. La livraison se terminera automatiquement dès que le paiement réussira. Si le paiement échoue, vous pourrez encaisser en espèces.'
      : 'The client started a Mobile Money payment of ' +
          amount +
          '. Waiting for their approval. The delivery will complete automatically when the payment succeeds. If the payment fails, you can collect cash.';
  }
  return fr
    ? 'Une demande Mobile Money de ' +
        amount +
        ' attend l’approbation du client. La livraison se terminera automatiquement dès que le paiement réussira.'
    : 'A Mobile Money request for ' +
        amount +
        ' is waiting for the client’s approval. The delivery will complete automatically when the payment succeeds.';
}
