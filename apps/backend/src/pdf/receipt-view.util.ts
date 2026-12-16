import { resolveReceiptTax, ReceiptTaxInput } from './receipt-tax.util';

/**
 * Receipt and business statement views (net pricing, Samuel 2026-12-12).
 * Pure functions: the templates only print what these return.
 *
 * Buyer receipt: items, delivery, service fee, then taxes in two groups: taxes on items
 * (collected for the business, with the business's own GST/QST numbers) and taxes on
 * Rendasua fees (commission + service fee, with Rendasua's numbers). A number line is only
 * printed when set. A tax-exempt business (or a zero item tax) has no item-tax group.
 * Business statement: item cost (its price), item tax, payout = item cost + item tax.
 */

export type ReceiptLang = 'en' | 'fr';

const ZERO_DECIMAL = new Set(['XAF', 'XOF']);

/**
 * Same style as the apps (money.ts): EN "100.00 CAD", "2,500 FCFA"; FR "100,00 $CA", "2 500 FCFA".
 * Every space is non-breaking so an amount never wraps.
 */
export function formatReceiptMoney(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
  lang: ReceiptLang
): string {
  const cur = String(currency || 'XAF').trim().toUpperCase();
  const n = Number(amount) || 0;
  const fcfa = ZERO_DECIMAL.has(cur);
  const fixed = Math.abs(n).toFixed(fcfa ? 0 : 2);
  const [int, dec] = fixed.split('.');
  const fr = lang === 'fr';
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, fr ? '\u00a0' : ',');
  const num = (n < 0 ? '-' : '') + grouped + (dec ? (fr ? ',' : '.') + dec : '');
  if (fcfa) return num + '\u00a0FCFA';
  if (fr && cur === 'CAD') return num + '\u00a0$CA';
  if (fr && cur === 'USD') return num + '\u00a0$';
  return num + '\u00a0' + cur;
}

export interface TaxLine {
  label: string;
  rate: number;
  amount: number;
}

/** Federal + provincial sales-tax components per Canadian province (2026 rates). */
const PROVINCE_TAXES: Record<string, Array<{ en: string; fr: string; rate: number }>> = {
  QC: [
    { en: 'GST', fr: 'TPS', rate: 5 },
    { en: 'QST', fr: 'TVQ', rate: 9.975 },
  ],
  ON: [{ en: 'HST', fr: 'TVH', rate: 13 }],
  NB: [{ en: 'HST', fr: 'TVH', rate: 15 }],
  NS: [{ en: 'HST', fr: 'TVH', rate: 14 }],
  NL: [{ en: 'HST', fr: 'TVH', rate: 15 }],
  PE: [{ en: 'HST', fr: 'TVH', rate: 15 }],
  BC: [
    { en: 'GST', fr: 'TPS', rate: 5 },
    { en: 'PST', fr: 'TVP', rate: 7 },
  ],
  MB: [
    { en: 'GST', fr: 'TPS', rate: 5 },
    { en: 'RST', fr: 'TVD', rate: 7 },
  ],
  SK: [
    { en: 'GST', fr: 'TPS', rate: 5 },
    { en: 'PST', fr: 'TVP', rate: 6 },
  ],
};
const GST_ONLY = [{ en: 'GST', fr: 'TPS', rate: 5 }];

function minorFactor(currency: string | null | undefined): number {
  return ZERO_DECIMAL.has(String(currency || '').toUpperCase()) ? 1 : 100;
}

/**
 * Split a tax amount into its GST/QST (or HST, PST...) lines by rate share. The last
 * line takes the rounding remainder, so the lines always add up to the amount.
 */
export function canadianTaxLines(
  amount: number,
  province: string | null | undefined,
  currency: string | null | undefined,
  lang: ReceiptLang
): TaxLine[] {
  const factor = minorFactor(currency);
  const totalMinor = Math.round((Number(amount) || 0) * factor);
  if (totalMinor <= 0) return [];
  const parts = PROVINCE_TAXES[String(province || '').trim().toUpperCase()] ?? GST_ONLY;
  const rateSum = parts.reduce((s, p) => s + p.rate, 0);
  let used = 0;
  return parts.map((p, i) => {
    const minor =
      i === parts.length - 1 ? totalMinor - used : Math.round((totalMinor * p.rate) / rateSum);
    used += minor;
    return { label: lang === 'fr' ? p.fr : p.en, rate: p.rate, amount: minor / factor };
  });
}

/** "GST (5%)" / "TPS (5 %)". */
export function taxLineLabel(line: TaxLine, lang: ReceiptLang): string {
  const rate = lang === 'fr' ? String(line.rate).replace('.', ',') + '\u00a0%' : line.rate + '%';
  return line.label + ' (' + rate + ')';
}

/** "GST: 123 · QST: 456" with only the numbers that are set; null when none. */
export function registrationLine(
  numbers: { gst?: string | null; qst?: string | null },
  lang: ReceiptLang
): string | null {
  const parts: string[] = [];
  const gst = numbers.gst?.trim();
  const qst = numbers.qst?.trim();
  if (gst) parts.push((lang === 'fr' ? 'TPS' : 'GST') + (lang === 'fr' ? '\u00a0: ' : ': ') + gst);
  if (qst) parts.push((lang === 'fr' ? 'TVQ' : 'QST') + (lang === 'fr' ? '\u00a0: ' : ': ') + qst);
  return parts.length ? parts.join(' · ') : null;
}

export interface ReceiptOrderInput extends ReceiptTaxInput {
  order_number: string;
  created_at: string;
  current_status?: string | null;
  currency: string;
  subtotal: number | string;
  base_delivery_fee?: number | string | null;
  per_km_delivery_fee?: number | string | null;
  service_fee?: number | string | null;
  discount_amount?: number | string | null;
  payment_source?: string | null;
  pricing_version?: number | null;
  merchant_items_subtotal?: number | string | null;
  item_tax_amount?: number | string | null;
  commission_tax_amount?: number | string | null;
  service_fee_tax_amount?: number | string | null;
  client_charged_total?: number | string | null;
  business_net_total?: number | string | null;
  items_tax_exempt?: boolean | null;
  client?: { user?: { first_name?: string | null; last_name?: string | null } | null } | null;
  business?: {
    name?: string | null;
    gst_number?: string | null;
    qst_number?: string | null;
  } | null;
  business_location?: { address?: AddressLike | null } | null;
  delivery_address?: AddressLike | null;
  order_items: Array<{
    item_name: string;
    variant_name?: string | null;
    quantity: number;
    unit_price: number | string;
    total_price: number | string;
    merchant_unit_price?: number | string | null;
  }>;
}

interface AddressLike {
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export interface ViewRow {
  label: string;
  value: string;
}
export interface TaxGroupView {
  title: string;
  lines: ViewRow[];
  registration: string | null;
}

const COPY = {
  en: {
    receipt: 'Receipt',
    statement: 'Order statement',
    order: 'Order',
    soldBy: 'Sold by',
    business: 'Business',
    date: 'Date',
    payment: 'Payment',
    client: 'Client',
    status: 'Status',
    item: 'Item',
    qty: 'Qty',
    unitPrice: 'Unit price',
    yourPrice: 'Your price',
    amount: 'Amount',
    items: 'Items',
    delivery: 'Delivery fee',
    serviceFee: 'Service fee',
    discount: 'Discount',
    tax: 'Tax',
    itemTaxes: 'Taxes on items (collected for the business)',
    feeTaxes: 'Taxes on Rendasua fees',
    totalPaid: 'Total paid',
    itemCost: 'Item cost (your price)',
    itemTax: 'Item tax',
    taxExempt: 'Tax exempt: no tax on items',
    payout: 'Payout amount',
    payoutSub: 'Item cost + Item tax',
    payoutSubExempt: 'Item cost',
    card: 'card (Stripe)',
    momo: 'Mobile Money',
    wallet: 'Rendasua wallet',
    thanks: 'Thank you for choosing Rendasua!',
    statementFoot: 'Item tax is paid to you together with the item cost.',
    orderNo: 'Order',
    colon: ': ',
  },
  fr: {
    receipt: 'Reçu',
    statement: 'Relevé de commande',
    order: 'Commande',
    soldBy: 'Vendu par',
    business: 'Commerce',
    date: 'Date',
    payment: 'Paiement',
    client: 'Client',
    status: 'Statut',
    item: 'Article',
    qty: 'Qté',
    unitPrice: 'Prix unitaire',
    yourPrice: 'Votre prix',
    amount: 'Montant',
    items: 'Articles',
    delivery: 'Frais de livraison',
    serviceFee: 'Frais de service',
    discount: 'Réduction',
    tax: 'Taxes',
    itemTaxes: 'Taxes sur les articles (perçues pour le commerce)',
    feeTaxes: 'Taxes sur les frais Rendasua',
    totalPaid: 'Total payé',
    itemCost: 'Coût des articles (votre prix)',
    itemTax: 'Taxes sur les articles',
    taxExempt: 'Exonéré de taxes : aucune taxe sur les articles',
    payout: 'Montant versé',
    payoutSub: 'Coût des articles + taxes sur les articles',
    payoutSubExempt: 'Coût des articles',
    card: 'carte (Stripe)',
    momo: 'Mobile Money',
    wallet: 'portefeuille Rendasua',
    thanks: 'Merci d’avoir choisi Rendasua !',
    statementFoot: 'Les taxes sur les articles vous sont versées avec le coût des articles.',
    orderNo: 'Commande',
    colon: '\u00a0: ',
  },
};

export function receiptCopy(lang: ReceiptLang) {
  return COPY[lang];
}

function place(a?: AddressLike | null): string {
  return [a?.city, a?.state, a?.country].filter((x) => x && String(x).trim()).join(', ');
}

function dateLabel(iso: string, lang: ReceiptLang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'America/Toronto',
  });
}

function paymentLabel(source: string | null | undefined, lang: ReceiptLang): string {
  const c = COPY[lang];
  const s = String(source || '').toLowerCase();
  if (s.includes('mobile') || s.includes('momo') || s === 'mtn' || s === 'airtel' || s === 'orange') return c.momo;
  if (s.includes('wallet') || s === 'account') return c.wallet;
  return c.card;
}

function taxProvince(order: ReceiptOrderInput): string | null {
  return (
    order.tax_jurisdiction?.state ||
    order.delivery_address?.state ||
    order.business_location?.address?.state ||
    null
  );
}

const num = (v: unknown) => Number(v) || 0;

export function buildClientReceiptView(
  order: ReceiptOrderInput,
  rendasuaNumbers: { gst?: string | null; qst?: string | null },
  lang: ReceiptLang
) {
  const c = COPY[lang];
  const cur = order.currency;
  const money = (v: unknown) => formatReceiptMoney(num(v), cur, lang);
  const province = taxProvince(order);
  const net = num(order.pricing_version) >= 2;
  const delivery = num(order.base_delivery_fee) + num(order.per_km_delivery_fee);
  const summary: ViewRow[] = [{ label: c.items, value: money(order.subtotal) }];
  if (delivery > 0) summary.push({ label: c.delivery, value: money(delivery) });
  if (num(order.service_fee) > 0) summary.push({ label: c.serviceFee, value: money(order.service_fee) });
  if (num(order.discount_amount) > 0) summary.push({ label: c.discount, value: '-' + money(order.discount_amount) });

  const taxGroups: TaxGroupView[] = [];
  let total: number;
  if (net) {
    const itemTax = order.items_tax_exempt ? 0 : num(order.item_tax_amount);
    const feeTax = num(order.commission_tax_amount) + num(order.service_fee_tax_amount);
    if (itemTax > 0) {
      taxGroups.push({
        title: c.itemTaxes,
        lines: canadianTaxLines(itemTax, province, cur, lang).map((l) => ({ label: taxLineLabel(l, lang), value: money(l.amount) })),
        registration: registrationLine({ gst: order.business?.gst_number, qst: order.business?.qst_number }, lang),
      });
    }
    if (feeTax > 0) {
      taxGroups.push({
        title: c.feeTaxes,
        lines: canadianTaxLines(feeTax, province, cur, lang).map((l) => ({ label: taxLineLabel(l, lang), value: money(l.amount) })),
        registration: registrationLine(rendasuaNumbers, lang),
      });
    }
    total = num(order.client_charged_total) || resolveReceiptTax(order).totalAmount;
  } else {
    const legacy = resolveReceiptTax(order);
    if (legacy.taxAmount > 0) summary.push({ label: c.tax, value: money(legacy.taxAmount) });
    total = legacy.totalAmount;
  }

  const client = order.client?.user;
  return {
    lang,
    copy: c,
    orderNumber: order.order_number,
    orderDate: dateLabel(order.created_at, lang),
    payment: paymentLabel(order.payment_source, lang),
    clientName: [client?.first_name, client?.last_name ? client.last_name.charAt(0) + '.' : '']
      .filter(Boolean)
      .join(' '),
    businessName: order.business?.name ?? '',
    businessPlace: place(order.business_location?.address),
    items: order.order_items.map((i) => ({
      name: i.variant_name && i.variant_name !== 'Default' ? i.item_name + ' · ' + i.variant_name : i.item_name,
      quantity: i.quantity,
      unitPrice: money(i.unit_price),
      total: money(i.total_price),
    })),
    summary,
    taxGroups,
    hasTaxGroups: taxGroups.length > 0,
    total: money(total),
  };
}

const FR_STATUS: Record<string, string> = {
  delivered: 'livrée',
  complete: 'terminée',
  completed: 'terminée',
  cancelled: 'annulée',
  refunded: 'remboursée',
  failed: 'échouée',
};

function statusLabel(status: string | null | undefined, lang: ReceiptLang): string {
  const s = String(status || '');
  return (lang === 'fr' && FR_STATUS[s]) || s.replace(/_/g, ' ');
}

export function buildBusinessStatementView(order: ReceiptOrderInput, lang: ReceiptLang) {
  const c = COPY[lang];
  const cur = order.currency;
  const money = (v: unknown) => formatReceiptMoney(num(v), cur, lang);
  const net = num(order.pricing_version) >= 2;
  const exempt = order.items_tax_exempt === true;
  const itemCost = net ? num(order.merchant_items_subtotal) : num(order.subtotal);
  const itemTax = exempt ? 0 : num(order.item_tax_amount);
  const payout = net ? num(order.business_net_total) || itemCost + itemTax : itemCost + itemTax;
  return {
    lang,
    copy: c,
    orderNumber: order.order_number,
    orderDate: dateLabel(order.created_at, lang),
    status: statusLabel(order.current_status, lang),
    businessName: order.business?.name ?? '',
    businessPlace: place(order.business_location?.address),
    items: order.order_items.map((i) => {
      const unit = net && i.merchant_unit_price != null ? num(i.merchant_unit_price) : num(i.unit_price);
      return {
        name: i.variant_name && i.variant_name !== 'Default' ? i.item_name + ' · ' + i.variant_name : i.item_name,
        quantity: i.quantity,
        unitPrice: money(unit),
        total: money(unit * i.quantity),
      };
    }),
    itemCost: money(itemCost),
    itemTax: itemTax > 0 ? money(itemTax) : null,
    itemTaxLines: canadianTaxLines(itemTax, taxProvince(order), cur, lang).map((l) => ({ label: taxLineLabel(l, lang), value: money(l.amount) })),
    exemptNote: exempt ? c.taxExempt : null,
    payout: money(payout),
    payoutSub: itemTax > 0 ? c.payoutSub : c.payoutSubExempt,
  };
}
