import { businessOrderItemsAmount, isNetPricedOrder } from './businessOrderAmount';

/**
 * What a business order card shows about money (Samuel, 2026-12-13): the items at the
 * business's own price, the tax on those items (Canada only) and what the business earns.
 * Never the client's service fee, the delivery fee, or any total that includes them.
 *
 * - Net-priced orders (pricing_version 2): merchant_items_subtotal, item_tax_amount and
 *   business_net_total.
 * - Older orders (pricing_version 1): Items is the subtotal the business listed (same as the
 *   order page). What the business earned is business_items_amount (the payout, from the
 *   backend) plus the item tax derived from tax_breakdown, exactly as the reconcile script
 *   split it: per tax type, round(subtotal x rate). When the backend does not send
 *   business_items_amount the earn row is hidden rather than guessed.
 * - Currencies without sales tax (XAF) show the Items row only.
 */
export type CardTaxKind = 'gst' | 'qst' | 'hst' | 'pst';

export interface BusinessCardAmountsOrder {
  pricing_version?: number | string | null;
  merchant_items_subtotal?: number | string | null;
  subtotal?: number | string | null;
  currency?: string | null;
  item_tax_amount?: number | string | null;
  items_tax_exempt?: boolean | null;
  business_net_total?: number | string | null;
  business_items_amount?: number | string | null;
  tax_breakdown?: unknown;
  tax_jurisdiction?: unknown;
  order_items?: Array<{
    total_price?: number | string | null;
    unit_price?: number | string | null;
    merchant_unit_price?: number | string | null;
    quantity?: number | string | null;
  }> | null;
}

export interface BusinessCardAmounts {
  /** "Items (your price)". */
  itemsAmount: number;
  /** Show the tax and earn rows (Canada). False for XAF and other untaxed currencies. */
  showTax: boolean;
  itemTax: number;
  taxExempt: boolean;
  /** Tax types for the label, e.g. ['gst', 'qst'] -> "GST/QST". Empty: plain "Item tax". */
  taxKinds: CardTaxKind[];
  /** "You earn", or null when it cannot be known without guessing. */
  youEarn: number | null;
}

const KINDS: CardTaxKind[] = ['gst', 'qst', 'hst', 'pst'];

const PROVINCE_KINDS: Record<string, CardTaxKind[]> = {
  QC: ['gst', 'qst'],
  ON: ['hst'],
  NB: ['hst'],
  NS: ['hst'],
  NL: ['hst'],
  PE: ['hst'],
  BC: ['gst', 'pst'],
  MB: ['gst', 'pst'],
  SK: ['gst', 'pst'],
  AB: ['gst'],
  NT: ['gst'],
  NU: ['gst'],
  YT: ['gst'],
};

const PROVINCE_NAMES: Record<string, string> = {
  QUEBEC: 'QC',
  'QUÉBEC': 'QC',
  ONTARIO: 'ON',
  'NEW BRUNSWICK': 'NB',
  'NOVA SCOTIA': 'NS',
  NEWFOUNDLAND: 'NL',
  'NEWFOUNDLAND AND LABRADOR': 'NL',
  'PRINCE EDWARD ISLAND': 'PE',
  'BRITISH COLUMBIA': 'BC',
  MANITOBA: 'MB',
  SASKATCHEWAN: 'SK',
  ALBERTA: 'AB',
};

function num(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

type BreakdownTax = { tax_type?: string; percentage?: number | string; amount_minor?: number | string };

function breakdownTaxes(order: BusinessCardAmountsOrder): BreakdownTax[] {
  const raw = order.tax_breakdown as { taxes?: unknown } | null | undefined;
  return Array.isArray(raw?.taxes) ? (raw?.taxes as BreakdownTax[]) : [];
}

function provinceKinds(jurisdiction: unknown): CardTaxKind[] {
  let state = '';
  if (typeof jurisdiction === 'string') {
    const parts = jurisdiction.toUpperCase().split(/[-_\s]/).filter(Boolean);
    state = parts[parts.length - 1] ?? '';
    if (state.length !== 2) state = jurisdiction;
  } else if (jurisdiction && typeof jurisdiction === 'object') {
    state = String((jurisdiction as { state?: unknown }).state ?? '');
  }
  const key = state.trim().toUpperCase();
  const code = key.length === 2 ? key : PROVINCE_NAMES[key];
  return (code && PROVINCE_KINDS[code]) || [];
}

/** Tax types for the "Item tax (GST/QST)" label: the order's own breakdown, else its province. */
export function cardTaxKinds(order: BusinessCardAmountsOrder): CardTaxKind[] {
  const kinds: CardTaxKind[] = [];
  for (const t of breakdownTaxes(order)) {
    const k = String(t.tax_type ?? '').toLowerCase() as CardTaxKind;
    if (KINDS.includes(k) && !kinds.includes(k)) kinds.push(k);
  }
  return kinds.length > 0 ? kinds : provinceKinds(order.tax_jurisdiction);
}

/**
 * Tax on the items of an order placed before net pricing: each tax type's rate on the item
 * subtotal, half-up per type (same split as the Canada reconcile script). The rest of the
 * stored tax is the service-fee tax, which the business never sees.
 */
export function legacyItemTax(order: BusinessCardAmountsOrder): number {
  const subtotalMinor = Math.round(num(order.subtotal) * 100);
  if (subtotalMinor <= 0) return 0;
  let minor = 0;
  for (const t of breakdownTaxes(order)) {
    const rate = num(t.percentage) / 100;
    if (rate > 0) minor += Math.round(subtotalMinor * rate + 1e-9);
  }
  return round2(minor / 100);
}

export function businessOrderCardAmounts(order: BusinessCardAmountsOrder): BusinessCardAmounts {
  const itemsAmount = businessOrderItemsAmount(order);
  const net = isNetPricedOrder(order);
  const exempt = order.items_tax_exempt === true;
  const currency = String(order.currency ?? '').toUpperCase();

  let itemTax: number;
  let youEarn: number | null;
  if (net) {
    itemTax = exempt ? 0 : round2(num(order.item_tax_amount));
    const netTotal = num(order.business_net_total);
    youEarn = netTotal > 0 ? round2(netTotal) : round2(itemsAmount + itemTax);
  } else {
    const stored = round2(num(order.item_tax_amount));
    itemTax = exempt ? 0 : stored > 0 ? stored : legacyItemTax(order);
    const paid = num(order.business_items_amount);
    youEarn = paid > 0 ? round2(paid + itemTax) : null;
  }

  const showTax = currency === 'CAD' || itemTax > 0;
  return {
    itemsAmount,
    showTax,
    itemTax,
    taxExempt: exempt,
    taxKinds: showTax ? cardTaxKinds(order) : [],
    youEarn: showTax ? youEarn : null,
  };
}
