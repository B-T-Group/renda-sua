import { businessNetTotal } from '../order-pricing/order-pricing.util';
import { splitCalculationTax, type OrderTaxSplit } from './stripe-tax-calculation.service';

export interface CheckoutSessionTaxLine {
  amount_tax?: number | null;
  price?: { product?: unknown } | null;
}

export interface CheckoutV2TaxUpdate {
  itemTax: number;
  commissionTax: number;
  serviceFeeTax: number;
  businessNetTotal: number;
  clientChargedTotal: number;
  itemLineTaxes: Record<string, number>;
}

/** Product metadata reference set on Checkout line items (`rendasua_commission`, inventory id, …). */
export function productReference(product: unknown): string {
  if (!product || typeof product !== 'object') return '';
  const reference = (product as { metadata?: { reference?: string } }).metadata?.reference;
  return typeof reference === 'string' ? reference : '';
}

/**
 * Net-pricing tax split from a hosted Checkout session. Null when the session
 * charged tax we cannot attribute to a line (do not guess; item tax must not
 * be credited as zero).
 */
export function v2TaxUpdateFromSession(params: {
  lines: CheckoutSessionTaxLine[];
  currency: string;
  sessionTaxMinor: number;
  amountTotalMinor: number;
  merchantItemsSubtotal: number;
  fromMinor: (minor: number, currency: string) => number;
}): CheckoutV2TaxUpdate | null {
  const lines = params.lines ?? [];
  const lineTax = lines.reduce((sum, line) => sum + Math.max(0, Number(line.amount_tax) || 0), 0);
  if (params.sessionTaxMinor > lineTax) return null;
  const mapped = lines.map((line) => ({
    reference: productReference(line.price?.product),
    amount_tax: line.amount_tax,
  }));
  const unclassified = mapped.some(
    (line) => Math.max(0, Number(line.amount_tax) || 0) > 0 && !line.reference
  );
  if (unclassified) return null;
  const split: OrderTaxSplit = splitCalculationTax(
    { line_items: { data: mapped } },
    params.currency,
    params.fromMinor
  );
  return {
    itemTax: split.itemTax,
    commissionTax: split.commissionTax,
    serviceFeeTax: split.serviceFeeTax,
    businessNetTotal: businessNetTotal(
      params.merchantItemsSubtotal,
      split.itemTax,
      params.currency
    ),
    clientChargedTotal: params.fromMinor(params.amountTotalMinor, params.currency),
    itemLineTaxes: split.itemLineTaxes,
  };
}
