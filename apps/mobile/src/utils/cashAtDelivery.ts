export const CASH_AT_DELIVERY_PAYMENT_METHOD = 'cash_at_delivery' as const;

export interface CashAtDeliveryOrderLike {
  payment_method?: string | null;
  payment_source?: string | null;
  currency?: string | null;
  total_amount?: number | string | null;
  /** Cash at Delivery: client total the agent collects at the door (agent API strips total_amount). */
  client_cash_to_collect?: number | string | null;
  merchant_cash_amount?: number | string | null;
  business_net_total?: number | string | null;
  merchant_items_subtotal?: number | string | null;
  item_tax_amount?: number | string | null;
  subtotal?: number | string | null;
  commission_amount?: number | string | null;
  merchant_cash_paid_at?: string | null;
  merchant_cash_received_at?: string | null;
  cash_collected_at?: string | null;
}

export function isCashAtDeliveryOrder(
  order: { payment_method?: string | null } | null | undefined
): boolean {
  return order?.payment_method === CASH_AT_DELIVERY_PAYMENT_METHOD;
}

/**
 * Exact cash amount the internal agent pays the merchant at pickup (business_net_total).
 * Never includes the client service fee.
 */
export function resolveMerchantCashAmount(
  order: CashAtDeliveryOrderLike | null | undefined
): number {
  if (!order) return 0;
  if (order.merchant_cash_amount != null && Number.isFinite(Number(order.merchant_cash_amount))) {
    return Math.max(0, Number(order.merchant_cash_amount));
  }
  if (order.business_net_total != null && Number.isFinite(Number(order.business_net_total))) {
    return Math.max(0, Number(order.business_net_total));
  }
  if (
    order.merchant_items_subtotal != null &&
    Number.isFinite(Number(order.merchant_items_subtotal))
  ) {
    return Math.max(
      0,
      Number(order.merchant_items_subtotal) + (Number(order.item_tax_amount) || 0)
    );
  }
  const sub = Number(order.subtotal) || 0;
  const comm = Number(order.commission_amount) || 0;
  return Math.max(0, sub - comm);
}

export function formatCashAmount(amount: number, currency = 'XAF', isFr = false): string {
  const code = String(currency || 'XAF').trim().toUpperCase();
  const isZeroDec = code === 'XAF' || code === 'XOF' || code === 'CDF';
  const rounded = isZeroDec ? Math.round(amount) : Number(amount.toFixed(2));
  const formatted = rounded.toLocaleString(isFr ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: isZeroDec ? 0 : 2,
    maximumFractionDigits: isZeroDec ? 0 : 2,
  });
  if (code === 'XAF' || code === 'XOF') return `${formatted}\u00A0FCFA`;
  return `${formatted}\u00A0${code}`;
}

export function getCashAtDeliveryCapReason(
  maxAmount: number,
  currency: string,
  isFr: boolean
): string {
  const formatted = formatCashAmount(maxAmount, currency, isFr);
  return isFr
    ? `Paiement en espèces à la livraison disponible jusqu’à ${formatted}`
    : `Cash at delivery available up to ${formatted}`;
}

/**
 * Cash the internal agent collects from the client at delivery (order total).
 * The agent order API strips total_amount, so it sends client_cash_to_collect instead.
 */
export function resolveClientCashToCollect(
  order: CashAtDeliveryOrderLike | null | undefined
): number {
  if (!order) return 0;
  if (
    order.client_cash_to_collect != null &&
    Number.isFinite(Number(order.client_cash_to_collect))
  ) {
    return Math.max(0, Number(order.client_cash_to_collect));
  }
  return Math.max(0, Number(order.total_amount) || 0);
}

export function cashCollectionCopy(
  order: CashAtDeliveryOrderLike | null | undefined,
  language: string | null | undefined
) {
  const isFr = !(language || 'fr').toLowerCase().startsWith('en');
  const amount = formatCashAmount(resolveClientCashToCollect(order), order?.currency || 'XAF', isFr);
  const known =
    !!order &&
    ((order.client_cash_to_collect != null && Number.isFinite(Number(order.client_cash_to_collect))) ||
      (order.total_amount != null && Number.isFinite(Number(order.total_amount)) && Number(order.total_amount) > 0));
  return {
    known,
    button: isFr ? 'Confirmer l’encaissement en espèces' : 'Confirm cash received',
    mobileMoneyButton: isFr ? 'Envoyer une demande Mobile Money' : 'Send a Mobile Money request',
    mobileMoneyHelp: isFr
      ? 'Demandez ' + amount + ' au client par Mobile Money. La livraison se termine automatiquement dès que le paiement réussit. Si le paiement échoue ou expire, vous pouvez toujours encaisser en espèces.'
      : 'Request ' + amount + ' from the customer by Mobile Money. The delivery completes automatically when the payment succeeds. If the payment fails or expires, you can still collect cash.',
    title: isFr ? 'Confirmer l’encaissement' : 'Confirm cash received',
    question: isFr
      ? 'Avez-vous reçu exactement ' + amount + ' du client ?'
      : 'Did you receive exactly ' + amount + ' from the customer?',
    confirm: isFr ? 'Confirmer' : 'Confirm',
    cancel: isFr ? 'Annuler' : 'Cancel',
    success: isFr ? 'Encaissement confirmé, livraison terminée' : 'Cash collected, delivery completed',
    error: isFr ? 'Erreur lors de la finalisation.' : 'Failed to complete delivery.',
    missingAmount: isFr
      ? 'Le montant à encaisser est indisponible. Actualisez la commande et réessayez.'
      : 'The amount to collect is unavailable. Refresh the order and try again.',
  };
}

/** Secondary doorstep action; the backend decides from the market's active payment systems. */
export function canRequestCashDeliveryMobileMoney(order: unknown): boolean {
  const o = order as {
    payment_method?: string | null;
    current_status?: string | null;
    payment_status?: string | null;
    cash_delivery_mobile_money_available?: boolean | null;
  } | null | undefined;
  return (
    !!o &&
    o.payment_method === 'cash_at_delivery' &&
    o.current_status === 'out_for_delivery' &&
    o.payment_status !== 'paid' &&
    o.cash_delivery_mobile_money_available === true
  );
}

/** Informational pickup note and copy for the existing pickup confirmation. */
export function cashPickupCopy(
  order: CashAtDeliveryOrderLike | null | undefined,
  language: string | null | undefined
) {
  const isFr = (language || 'fr').toLowerCase().startsWith('fr');
  const o = order;
  const hasAmount =
    !!o &&
    [o.merchant_cash_amount, o.business_net_total, o.merchant_items_subtotal].some(
      (v) => v != null && Number.isFinite(Number(v))
    );
  const amount = hasAmount
    ? formatCashAmount(resolveMerchantCashAmount(o), o?.currency || 'XAF', isFr)
    : '';
  if (o?.merchant_cash_paid_at) {
    return {
      title: isFr
        ? (hasAmount
            ? 'Vous avez déjà payé ' + amount + ' en espèces au commerçant'
            : 'Vous avez déjà payé le commerçant en espèces')
      : (hasAmount
            ? 'You already paid the merchant ' + amount + ' in cash'
            : 'You already paid the merchant in cash'),
      description: isFr
        ? 'Ne payez pas une seconde fois. Récupérez les articles.'
        : 'Do not pay again. Collect the items.',
      confirmation: isFr
        ? 'Le paiement en espèces au commerçant est déjà enregistré. Avez-vous récupéré les articles ?'
      : 'The merchant cash payment is already recorded. Have you collected the items?',
    };
  }
  return {
    title: isFr
      ? (hasAmount
          ? 'Payez ' + amount + ' en espèces au commerçant et récupérez les articles'
          : 'Payez le commerçant en espèces et récupérez les articles')
      : (hasAmount
          ? 'Pay the merchant ' + amount + ' in cash and collect the items'
          : 'Pay the merchant in cash and collect the items'),
    description: isFr
      ? 'Remettez le montant exact en espèces. Ce paiement est enregistré lorsque vous marquez la commande comme récupérée.'
      : 'Hand over the exact cash amount. Marking the order as picked up records this payment.',
    confirmation: isFr
      ? (hasAmount
          ? 'Avez-vous payé ' + amount + ' en espèces au commerçant et récupéré les articles ?'
          : 'Avez-vous payé le commerçant en espèces et récupéré les articles ?')
      : (hasAmount
          ? 'Have you paid the merchant ' + amount + ' in cash and collected the items?'
          : 'Have you paid the merchant in cash and collected the items?'),
  };
}
