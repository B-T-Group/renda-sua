/**
 * Splits an order's total tax into the lines the buyer recognises
 * (one combined GST line and one QST line for Quebec, HST elsewhere).
 * Same as apps/mobile/src/utils/orderTaxLines.ts; mirrors canadianTaxLines in apps/backend/src/pdf/receipt-view.util.ts.
 */
export type OrderTaxLine = { key: 'gst' | 'qst' | 'hst' | 'pst'; rate: number; amount: number };

type TaxableOrder = {
  currency?: string | null;
  tax_jurisdiction?: string | null;
  tax_amount?: number | string | null;
  pricing_version?: number | null;
  item_tax_amount?: number | string | null;
  commission_tax_amount?: number | string | null;
  service_fee_tax_amount?: number | string | null;
  client_charged_total?: number | string | null;
  /** From GET /orders/:id for the client: combined tax and total incl. tax, as on the receipt. */
  client_tax_total?: number | string | null;
  client_total_paid?: number | string | null;
};

const RATES: Record<string, { key: OrderTaxLine['key']; rate: number }[]> = {
  QC: [{ key: 'gst', rate: 5 }, { key: 'qst', rate: 9.975 }],
  ON: [{ key: 'hst', rate: 13 }],
  NB: [{ key: 'hst', rate: 15 }],
  NS: [{ key: 'hst', rate: 14 }],
  NL: [{ key: 'hst', rate: 15 }],
  PE: [{ key: 'hst', rate: 15 }],
  BC: [{ key: 'gst', rate: 5 }, { key: 'pst', rate: 7 }],
  MB: [{ key: 'gst', rate: 5 }, { key: 'pst', rate: 7 }],
  SK: [{ key: 'gst', rate: 5 }, { key: 'pst', rate: 6 }],
};

const num = (v: unknown): number => {
  const n = v == null ? 0 : Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function provinceOf(jurisdiction?: string | null): string | null {
  if (!jurisdiction) return null;
  const parts = String(jurisdiction).toUpperCase().split(/[-_\s]/).filter(Boolean);
  const last = parts[parts.length - 1];
  return last && last.length === 2 ? last : null;
}

export function isNetPricingOrder(order: TaxableOrder): boolean {
  return Number(order.pricing_version) >= 2 && num(order.client_charged_total) > 0;
}

/** Total tax the buyer paid (items + commission + service fee on net-pricing orders). */
export function orderTaxTotal(order: TaxableOrder): number {
  if (order.client_tax_total != null && Number.isFinite(Number(order.client_tax_total))) {
    return num(order.client_tax_total);
  }
  if (isNetPricingOrder(order)) {
    const sum =
      num(order.item_tax_amount) + num(order.commission_tax_amount) + num(order.service_fee_tax_amount);
    return Math.round(sum * 100) / 100;
  }
  return num(order.tax_amount);
}

/** What the client paid, tax included (legacy orders: the receipt's snapshot total). */
export function orderTotalPaid(order: TaxableOrder, fallback: number): number {
  const paid = num(order.client_total_paid);
  if (paid > 0) return paid;
  return isNetPricingOrder(order) ? num(order.client_charged_total) : fallback;
}

/** Tax split by component; empty when the order is not in CAD or has no tax. */
export function orderTaxLines(order: TaxableOrder): OrderTaxLine[] {
  return splitTax(order, orderTaxTotal(order));
}

/** The business's own view: item tax only (what it collects and keeps). */
export function itemTaxLines(order: TaxableOrder): OrderTaxLine[] {
  return splitTax(order, num(order.item_tax_amount));
}

function splitTax(order: TaxableOrder, total: number): OrderTaxLine[] {
  if (total <= 0 || String(order.currency || '').toUpperCase() !== 'CAD') return [];
  const comps = RATES[provinceOf(order.tax_jurisdiction) ?? ''] ?? [{ key: 'gst' as const, rate: 5 }];
  if (comps.length === 1) return [{ ...comps[0], amount: total }];
  const rateSum = comps.reduce((s, c) => s + c.rate, 0);
  const first = Math.round(((total * comps[0].rate) / rateSum) * 100) / 100;
  return [
    { ...comps[0], amount: first },
    { ...comps[1], amount: Math.round((total - first) * 100) / 100 },
  ];
}

export function formatTaxRate(rate: number, locale: string): string {
  const fr = locale.toLowerCase().startsWith('fr');
  const s = String(rate);
  return fr ? `${s.replace('.', ',')}\u00A0%` : `${s}%`;
}
