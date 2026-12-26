import { fromMinor, toMinor } from '../commissions/money-rounding';
import {
  COMMISSION_FORMULA,
  commissionMinorFor,
  PRICING_VERSION_NET,
} from '../order-pricing/order-pricing.util';

/**
 * Delivery order switched to store pickup after dispatch found no agent (Samuel 2026-12-13):
 * the item commission is recomputed at the pickup rate and the client gets the difference
 * back (commission + the tax on it). The business net (merchant items, item tax,
 * business_net_total) never changes. Pure: the caller persists and moves money.
 */
export interface PickupSwitchOrderLine {
  id: string;
  quantity: number | string;
  unit_price: number | string | null;
  total_price: number | string | null;
  merchant_unit_price: number | string | null;
  commission_amount: number | string | null;
  commission_tax_amount?: number | string | null;
}

export interface PickupSwitchOrder {
  currency: string;
  pricing_version?: number | string | null;
  commission_pricing_mode?: string | null;
  commission_rate_bps?: number | string | null;
  commission_amount?: number | string | null;
  commission_promo_applied?: boolean | null;
  commission_tax_amount?: number | string | null;
  client_charged_total?: number | string | null;
  subtotal?: number | string | null;
  order_items: PickupSwitchOrderLine[];
}

export interface PickupSwitchLine {
  id: string;
  unitPrice: number;
  totalPrice: number;
  commissionAmount: number;
  commissionTaxAmount: number;
}

export interface PickupSwitchRepricing {
  oldRateBps: number;
  newRateBps: number;
  newCommissionAmount: number;
  newCommissionTaxAmount: number;
  /** Commission given back (pre-tax ledger: subtotal and total_amount drop by this). */
  commissionRefund: number;
  /** Commission tax given back (client_charged_total also drops by this). */
  taxRefund: number;
  newSubtotal: number;
  newClientChargedTotal: number | null;
  lines: PickupSwitchLine[];
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Null when nothing is owed: legacy pricing, launch promo, rate not above pickup, or 0 difference. */
export function computePickupSwitchRepricing(
  order: PickupSwitchOrder,
  targetRateBps?: number | null
): PickupSwitchRepricing | null {
  const currency = order.currency;
  if (num(order.pricing_version) < PRICING_VERSION_NET) return null;
  if (order.commission_pricing_mode === 'included_in_price') return null;
  if (order.commission_promo_applied) return null;
  if (order.commission_rate_bps == null || order.commission_rate_bps === '') return null;
  const oldRateBps = num(order.commission_rate_bps);
  // All fulfillment types share the same commission rate; no automatic refund unless a lower targetRateBps is explicitly supplied.
  const newRateBps = targetRateBps != null && Number.isFinite(targetRateBps) ? targetRateBps : oldRateBps;
  if (!(oldRateBps > newRateBps)) return null;
  if (!order.order_items?.length) return null;
  if (order.order_items.some((l) => l.merchant_unit_price == null || l.total_price == null)) {
    return null;
  }

  const oldCommissionMinor = toMinor(num(order.commission_amount), currency);
  let newCommissionMinor = 0;
  const priced = order.order_items.map((line) => {
    const qty = Math.max(1, Math.floor(num(line.quantity)));
    const lineMinor = toMinor(num(line.total_price), currency);
    const oldLineCommission = toMinor(num(line.commission_amount), currency);
    // Exact merchant part of the line (deal lines included); it never changes.
    const merchantLine = Math.max(0, lineMinor - oldLineCommission);
    let commission: number;
    let unitMinor: number | null = null;
    if (merchantLine % qty === 0) {
      const unitCommission = commissionMinorFor(merchantLine / qty, newRateBps, COMMISSION_FORMULA);
      commission = unitCommission * qty;
      unitMinor = merchantLine / qty + unitCommission;
    } else {
      commission = commissionMinorFor(merchantLine, newRateBps, COMMISSION_FORMULA);
    }
    newCommissionMinor += commission;
    return { line, qty, merchantLine, commission, unitMinor, oldLineCommission };
  });
  const refundMinor = oldCommissionMinor - newCommissionMinor;
  if (!(refundMinor > 0)) return null;

  // Commission tax (Stripe Tax markets; 0 for Mobile Money) is proportional to the commission.
  const oldTaxMinor = toMinor(num(order.commission_tax_amount), currency);
  const newTaxMinor =
    oldCommissionMinor > 0 ? Math.round((oldTaxMinor * newCommissionMinor) / oldCommissionMinor) : 0;
  const taxRefundMinor = Math.max(0, oldTaxMinor - newTaxMinor);

  // Spread the new commission tax over the lines; the last line takes the rounding.
  let taxLeft = newTaxMinor;
  const lines = priced.map((p, idx) => {
    const lineTax =
      idx === priced.length - 1
        ? taxLeft
        : newCommissionMinor > 0
          ? Math.round((newTaxMinor * p.commission) / newCommissionMinor)
          : 0;
    taxLeft -= lineTax;
    const totalMinor = p.merchantLine + p.commission;
    return {
      id: p.line.id,
      unitPrice:
        p.unitMinor != null ? fromMinor(p.unitMinor, currency) : fromMinor(totalMinor, currency) / p.qty,
      totalPrice: fromMinor(totalMinor, currency),
      commissionAmount: fromMinor(p.commission, currency),
      commissionTaxAmount: fromMinor(Math.max(0, lineTax), currency),
    };
  });

  const chargedTotal =
    order.client_charged_total == null || order.client_charged_total === ''
      ? null
      : fromMinor(
          toMinor(num(order.client_charged_total), currency) - refundMinor - taxRefundMinor,
          currency
        );

  return {
    oldRateBps,
    newRateBps,
    newCommissionAmount: fromMinor(newCommissionMinor, currency),
    newCommissionTaxAmount: fromMinor(newTaxMinor, currency),
    commissionRefund: fromMinor(refundMinor, currency),
    taxRefund: fromMinor(taxRefundMinor, currency),
    newSubtotal: fromMinor(toMinor(num(order.subtotal), currency) - refundMinor, currency),
    newClientChargedTotal: chargedTotal,
    lines,
  };
}
