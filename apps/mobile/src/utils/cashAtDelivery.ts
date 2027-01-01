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
