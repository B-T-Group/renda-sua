import { resolveReceiptTax, type ReceiptTaxInput } from '../pdf/receipt-tax.util';

/**
 * What the client paid, the same way the client receipt PDF computes it
 * (Samuel, 2026-12-13: the client sees combined taxes).
 *
 * - Net pricing (pricing_version 2 with client_charged_total): tax = item tax (0 when the
 *   business is tax exempt) + commission tax + service-fee tax; total = client_charged_total.
 * - Legacy orders: the finalized tax snapshot (charged total - pre-tax ledger), as the receipt
 *   does, else the order's own tax_amount / total_amount.
 */
export interface ClientOrderTotalsInput extends ReceiptTaxInput {
  pricing_version?: number | string | null;
  client_charged_total?: number | string | null;
  item_tax_amount?: number | string | null;
  commission_tax_amount?: number | string | null;
  service_fee_tax_amount?: number | string | null;
  items_tax_exempt?: boolean | null;
}

export interface ClientOrderTotals {
  /** Combined tax the client paid (item + commission + service-fee tax). */
  taxTotal: number;
  /** Total the client paid, tax included. */
  totalPaid: number;
}

const num = (v: unknown): number => {
  const n = v === null || v === undefined || v === '' ? 0 : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

export function clientOrderTotals(order: ClientOrderTotalsInput): ClientOrderTotals {
  const charged = num(order.client_charged_total);
  if (num(order.pricing_version) >= 2 && charged > 0) {
    const itemTax = order.items_tax_exempt ? 0 : num(order.item_tax_amount);
    return {
      taxTotal: round2(itemTax + num(order.commission_tax_amount) + num(order.service_fee_tax_amount)),
      totalPaid: round2(charged),
    };
  }
  const legacy = resolveReceiptTax({ ...order, total_amount: order.total_amount ?? 0 });
  return { taxTotal: round2(legacy.taxAmount), totalPaid: round2(legacy.totalAmount) };
}
