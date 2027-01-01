import { HttpException, HttpStatus } from '@nestjs/common';
import { fromMinor, toMinor } from '../commissions/money-rounding';

export const CASH_AT_DELIVERY_PAYMENT_METHOD = 'cash_at_delivery';
export const CASH_AT_DELIVERY_PAYMENT_SOURCE = 'cash';

export const CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED =
  'CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED' as const;

export const CASH_AT_DELIVERY_NO_INTERNAL_AGENT =
  'CASH_AT_DELIVERY_NO_INTERNAL_AGENT' as const;

export const AGENT_CASH_OWED_LIMIT_EXCEEDED =
  'AGENT_CASH_OWED_LIMIT_EXCEEDED' as const;

export const CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED =
  'CASH_AT_DELIVERY_MAX_AMOUNT_EXCEEDED' as const;

export const DEFAULT_CASH_AT_DELIVERY_MAX_ORDER_AMOUNT_BY_CURRENCY: Record<string, number> = {
  XAF: 25_000,
  XOF: 25_000,
  CAD: 150,
  USD: 100,
  EUR: 100,
  CDF: 120_000,
};

export const FALLBACK_CASH_AT_DELIVERY_MAX_ORDER_AMOUNT = 25_000;

export function defaultCashAtDeliveryMaxOrderAmount(
  currency: string | null | undefined
): number {
  const code = String(currency ?? 'XAF').trim().toUpperCase();
  return (
    DEFAULT_CASH_AT_DELIVERY_MAX_ORDER_AMOUNT_BY_CURRENCY[code] ??
    FALLBACK_CASH_AT_DELIVERY_MAX_ORDER_AMOUNT
  );
}

export function cashAtDeliveryMaxOrderAmountConfigKey(
  currency: string | null | undefined
): string {
  const code = String(currency ?? 'XAF').trim().toLowerCase();
  return `cash_at_delivery_max_order_amount_${code}`;
}

export function checkCashAtDeliveryMaxOrderAmount(
  orderTotal: number,
  maxOrderAmount: number | null | undefined
): { exceeded: boolean; maxAmount: number | null } {
  if (maxOrderAmount == null || !Number.isFinite(Number(maxOrderAmount)) || Number(maxOrderAmount) <= 0) {
    return { exceeded: false, maxAmount: null };
  }
  const cap = Number(maxOrderAmount);
  return { exceeded: orderTotal > cap, maxAmount: cap };
}

export const DEFAULT_AGENT_CASH_OWED_LIMIT_BY_CURRENCY: Record<string, number> = {
  XAF: 50_000,
  XOF: 50_000,
  CAD: 150,
  USD: 100,
  EUR: 100,
  CDF: 250_000,
};

export const FALLBACK_AGENT_CASH_OWED_LIMIT = 50_000;

export function defaultAgentCashOwedLimit(currency: string | null | undefined): number {
  const code = String(currency ?? 'XAF').trim().toUpperCase();
  return DEFAULT_AGENT_CASH_OWED_LIMIT_BY_CURRENCY[code] ?? FALLBACK_AGENT_CASH_OWED_LIMIT;
}

export function agentCashOwedLimitConfigKey(currency: string | null | undefined): string {
  const code = String(currency ?? 'XAF').trim().toLowerCase();
  return `agent_cash_owed_limit_${code}`;
}

export function isCashAtDeliveryOrder(
  order: { payment_method?: string | null } | null | undefined
): boolean {
  return order?.payment_method === CASH_AT_DELIVERY_PAYMENT_METHOD;
}

export const CASH_AT_DELIVERY_MERCHANT_CASH_PAID =
  'CASH_AT_DELIVERY_MERCHANT_CASH_PAID' as const;

export function isCashDeliveryMerchantCashPaid(
  order:
    | {
        payment_method?: string | null;
        merchant_cash_paid_at?: string | null;
      }
    | null
    | undefined
): boolean {
  return isCashAtDeliveryOrder(order) && !!order?.merchant_cash_paid_at;
}

export function cashDeliveryMerchantCashPaidError(): HttpException {
  return new HttpException(
    {
      success: false,
      error: CASH_AT_DELIVERY_MERCHANT_CASH_PAID,
      message:
        'This Cash at Delivery order cannot be dropped, reassigned, or cancelled after the merchant was paid in cash. Complete pickup or fail the delivery.',
    },
    HttpStatus.CONFLICT
  );
}

export function cashDeliveryDifferentPayingAgentError(): HttpException {
  return new HttpException(
    {
      success: false,
      error: 'CASH_AT_DELIVERY_DIFFERENT_PAYING_AGENT',
      message:
        'Another agent already paid the merchant in cash for this order.',
    },
    HttpStatus.CONFLICT
  );
}

/** Cash at Delivery completes only through the agent's dedicated cash confirmation. */
export const CASH_AT_DELIVERY_CASH_CONFIRMATION_REQUIRED =
  'CASH_AT_DELIVERY_CASH_CONFIRMATION_REQUIRED' as const;

export function cashAtDeliveryConfirmationRequiredError(): HttpException {
  return new HttpException(
    {
      success: false,
      error: CASH_AT_DELIVERY_CASH_CONFIRMATION_REQUIRED,
      message:
        'Confirm that you received the exact cash amount from the customer to complete this Cash at Delivery order.',
    },
    HttpStatus.CONFLICT
  );
}

export function cashDeliveryMobilePaymentReceivedError(): HttpException {
  return new HttpException(
    {
      success: false,
      error: 'CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED',
      message:
        'This order was paid by Mobile Money. Do not collect cash from the customer.',
    },
    HttpStatus.CONFLICT
  );
}

export function assertNotCashAtDeliveryCompletion(
  order: { payment_method?: string | null } | null | undefined
): void {
  if (isCashAtDeliveryOrder(order)) {
    throw cashAtDeliveryConfirmationRequiredError();
  }
}

/**
 * New pay-on-delivery orders all use payment_timing=pay_at_delivery and
 * payment_method=cash_at_delivery. Older clients that send only the timing are
 * mapped here. Stored orders with payment_method=pay_on_delivery stay legacy.
 * Stripe, diaspora, pickup and shipping requests keep their existing validation.
 */
export function isLegacyPayAtDeliveryRequest(params: {
  input: { payment_timing?: string | null; payment_method?: string | null };
  fulfillment: string;
  rail: string;
  isDiaspora: boolean;
  payAfterConfirm: boolean;
}): boolean {
  const method = String(params.input?.payment_method ?? '').trim().toLowerCase();
  return (
    params.fulfillment === 'delivery' &&
    params.rail === 'mobile_money' &&
    !params.isDiaspora &&
    !params.payAfterConfirm &&
    method !== 'cash_at_pickup' &&
    (params.input?.payment_timing === 'pay_at_delivery' ||
      method === 'pay_on_delivery' && params.input?.payment_timing !== 'pay_now')
  );
}

export function isCashAtDeliveryRequested(input: {
  payment_method?: string | null;
}): boolean {
  return (
    String(input?.payment_method ?? '')
      .trim()
      .toLowerCase() === CASH_AT_DELIVERY_PAYMENT_METHOD
  );
}

export function cashAtDeliveryOnlinePaymentNotAllowedError(): {
  success: false;
  error: typeof CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED;
  message: string;
} {
  return {
    success: false,
    error: CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED,
    message:
      'This is a Cash at Delivery order. It is paid in cash to the internal delivery agent at delivery and cannot be paid online.',
  };
}

export interface CashAtDeliveryBreakdownInput {
  currency?: string | null;
  /** Total cash collected from client at delivery (Y). */
  totalAmount: number;
  /** Merchant earnings paid in cash at pickup (X = merchant_items_subtotal + item_tax_amount). */
  businessNetTotal: number;
  /** Item commission snapshotted on order. */
  commissionAmount?: number | null;
  /** Client service fee snapshotted on order. */
  serviceFee?: number | null;
  /** Delivery fees charged to client. */
  baseDeliveryFee?: number | null;
  perKmDeliveryFee?: number | null;
  /** Agent's earned delivery pay (base + per-km agent shares). */
  agentDeliveryPay: number;
  /** Total tax charged to client & item tax owed to merchant. */
  taxAmount?: number | null;
  itemTaxAmount?: number | null;
}

export interface CashAtDeliveryBreakdown {
  currency: string;
  clientCashCollected: number;
  merchantCashPaid: number;
  agentDeliveryPay: number;
  /** Exact net amount the agent owes Rendasua: (Y - X) - A. May be negative if Rendasua-funded discount > share. */
  rendasuaOwed: number;
  rendasuaCommission: number;
  rendasuaServiceFee: number;
  rendasuaDeliveryShare: number;
  platformTaxAmount: number;
}

/**
 * Computes the exact Cash at Delivery money split in currency minor units so there is
 * zero floating-point drift.
 *
 * Identity:
 *   clientCashCollected (Y) = merchantCashPaid (X) + agentDeliveryPay (A) + rendasuaOwed
 *   => rendasuaOwed = (Y - X) - A
 *
 * Neither merchant nor agent receives a wallet payout; the merchant received X in cash
 * at pickup, and the agent keeps A in cash out of Y.
 */
export function computeCashAtDeliveryBreakdown(
  input: CashAtDeliveryBreakdownInput
): CashAtDeliveryBreakdown {
  const currency = String(input.currency ?? 'XAF').trim().toUpperCase();
  const yMinor = Math.max(0, toMinor(Number(input.totalAmount) || 0, currency));
  const xMinor = Math.max(0, toMinor(Number(input.businessNetTotal) || 0, currency));
  const aMinor = Math.max(0, toMinor(Number(input.agentDeliveryPay) || 0, currency));

  const owedMinor = yMinor - xMinor - aMinor;

  const commMinor = Math.max(0, toMinor(Number(input.commissionAmount) || 0, currency));
  const svcMinor = Math.max(0, toMinor(Number(input.serviceFee) || 0, currency));
  const deliveryFeeMinor =
    Math.max(0, toMinor(Number(input.baseDeliveryFee) || 0, currency)) +
    Math.max(0, toMinor(Number(input.perKmDeliveryFee) || 0, currency));
  const rendasuaDeliveryMinor = Math.max(0, deliveryFeeMinor - aMinor);
  const totalTaxMinor = Math.max(0, toMinor(Number(input.taxAmount) || 0, currency));
  const itemTaxMinor = Math.max(0, toMinor(Number(input.itemTaxAmount) || 0, currency));
  const platformTaxMinor = Math.max(0, totalTaxMinor - itemTaxMinor);

  return {
    currency,
    clientCashCollected: fromMinor(yMinor, currency),
    merchantCashPaid: fromMinor(xMinor, currency),
    agentDeliveryPay: fromMinor(aMinor, currency),
    rendasuaOwed: fromMinor(owedMinor, currency),
    rendasuaCommission: fromMinor(commMinor, currency),
    rendasuaServiceFee: fromMinor(svcMinor, currency),
    rendasuaDeliveryShare: fromMinor(rendasuaDeliveryMinor, currency),
    platformTaxAmount: fromMinor(platformTaxMinor, currency),
  };
}

/**
 * Resolves the exact merchant cash payout amount (X) for an order.
 * Prefers snapshotted merchant_cash_amount, then business_net_total, then
 * merchant_items_subtotal + item_tax_amount, and finally subtotal - commission_amount.
 * Never includes service_fee.
 */
export function resolveOrderMerchantCashAmount(order: {
  merchant_cash_amount?: number | string | null;
  business_net_total?: number | string | null;
  merchant_items_subtotal?: number | string | null;
  item_tax_amount?: number | string | null;
  subtotal?: number | string | null;
  commission_amount?: number | string | null;
  currency?: string | null;
}): number {
  const currency = String(order?.currency ?? 'XAF').trim().toUpperCase();
  if (order?.merchant_cash_amount != null && Number.isFinite(Number(order.merchant_cash_amount))) {
    return fromMinor(Math.max(0, toMinor(Number(order.merchant_cash_amount), currency)), currency);
  }
  if (order?.business_net_total != null && Number.isFinite(Number(order.business_net_total))) {
    return fromMinor(Math.max(0, toMinor(Number(order.business_net_total), currency)), currency);
  }
  if (order?.merchant_items_subtotal != null && Number.isFinite(Number(order.merchant_items_subtotal))) {
    const items = toMinor(Number(order.merchant_items_subtotal), currency);
    const itemTax = toMinor(Number(order.item_tax_amount) || 0, currency);
    return fromMinor(Math.max(0, items + itemTax), currency);
  }
  const sub = toMinor(Number(order?.subtotal) || 0, currency);
  const comm = toMinor(Number(order?.commission_amount) || 0, currency);
  return fromMinor(Math.max(0, sub - comm), currency);
}
