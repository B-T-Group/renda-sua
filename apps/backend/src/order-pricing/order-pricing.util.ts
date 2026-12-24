import { fromMinor, toMinor } from '../commissions/money-rounding';

/**
 * Net pricing (pricing_version 2).
 *
 * The price a business enters is its MERCHANT price, without Rendasua's commission.
 * The buyer item price is merchant price + commission, rounded per unit to the currency
 * minor unit. The commission is built into the buyer item price (no separate buyer line).
 *
 * SQL mirror: public.rendasua_client_price (migration 20261212213000_order_net_pricing_columns).
 */

export const PRICING_VERSION_NET = 2;

/**
 * THE ONE SWITCH POINT for how commission is added to a merchant price (Samuel deciding):
 *  - 'gross_up': commission = net x r / (1 - r). Buyers pay what they paid before the
 *    price migration (net = old x (1 - r)), and Rendasua keeps r of the buyer price.
 *  - 'flat':     commission = net x r. Buyers pay about 1.4-5% less than today.
 * SQL mirror: public.rendasua_commission_formula() (migration
 * 20261212213000_order_net_pricing_columns). order-pricing-sql-parity.spec.ts fails if
 * the two differ.
 */
export type CommissionFormula = 'gross_up' | 'flat';
export const COMMISSION_FORMULA: CommissionFormula = 'flat';

/** Whole-percent commission (12) to basis points (1200). */
export function commissionPercentToBps(percent: number | string | null | undefined): number {
  const n = Number(percent);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(10000, Math.round(n * 100));
}

/** Commission on one unit, in minor units (half-up). */
export function unitCommissionMinor(
  merchantUnitPrice: number | string,
  bps: number,
  currency: string | null | undefined
): number {
  const minor = Math.max(0, toMinor(merchantUnitPrice, currency));
  if (!(bps > 0)) return 0;
  return commissionMinorFor(minor, Math.min(bps, 9999), COMMISSION_FORMULA);
}

/** Commission in minor units for a merchant amount in minor units (half-up). */
export function commissionMinorFor(
  merchantMinor: number,
  bps: number,
  formula: CommissionFormula
): number {
  if (!(bps > 0) || !(merchantMinor > 0)) return 0;
  if (formula === 'gross_up') {
    return Math.round((merchantMinor * bps) / (10000 - bps));
  }
  return Math.round((merchantMinor * bps) / 10000);
}

/** Buyer unit price = merchant unit price + unit commission. */
/**
 * Merchant (net) price from a pre-migration buyer price: old x (1 - r), minor-unit half-up.
 * Mirror of rendasua_merchant_net_price in migration 20261212223000 (tests and tooling only).
 */
export function merchantNetFromLegacyPrice(
  oldPrice: number | string,
  bps: number,
  currency: string | null | undefined
): number {
  const oldMinor = toMinor(oldPrice, currency);
  const b = Math.min(Math.max(bps || 0, 0), 9999);
  return fromMinor(Math.round((oldMinor * (10000 - b)) / 10000), currency);
}

/**
 * Buyer price the row had before the net price migration (20261212223000), kept on the row
 * (legacy_client_price + legacy_commission_bps) until the business edits the price.
 * merchant x r/(1-r) cannot hit every old price exactly after rounding (two old prices can
 * share a net price), so while the row is untouched and the rate is unchanged the buyer
 * keeps paying exactly the old price. Gross-up only: a flat formula is meant to lower prices.
 */
export interface LegacyClientAnchor {
  legacy_client_price?: number | string | null;
  legacy_commission_bps?: number | string | null;
}

/** Commission (minor units) for one unit, honouring the legacy anchor. */
export function anchoredUnitCommissionMinor(
  merchantUnitPrice: number | string,
  bps: number,
  currency: string | null | undefined,
  anchor?: LegacyClientAnchor | null
): number {
  const merchantMinor = Math.max(0, toMinor(merchantUnitPrice, currency));
  const legacy = anchor?.legacy_client_price;
  const legacyBps = anchor?.legacy_commission_bps;
  if (
    COMMISSION_FORMULA === 'gross_up' &&
    bps > 0 &&
    legacy != null &&
    legacy !== '' &&
    legacyBps != null &&
    legacyBps !== '' &&
    Number(legacyBps) === bps
  ) {
    const legacyMinor = toMinor(legacy, currency);
    const commission = legacyMinor - merchantMinor;
    // Only a rounding correction: never more than 1 minor unit from the formula.
    const formula = unitCommissionMinor(merchantUnitPrice, bps, currency);
    if (commission >= 0 && Math.abs(commission - formula) <= 1) return commission;
  }
  return unitCommissionMinor(merchantUnitPrice, bps, currency);
}

export function clientUnitPrice(
  merchantUnitPrice: number | string | null | undefined,
  bps: number,
  currency: string | null | undefined,
  anchor?: LegacyClientAnchor | null
): number {
  if (merchantUnitPrice == null || merchantUnitPrice === '') return 0;
  const minor = Math.max(0, toMinor(merchantUnitPrice, currency));
  return fromMinor(
    minor + anchoredUnitCommissionMinor(merchantUnitPrice, bps, currency, anchor),
    currency
  );
}

/**
 * The price a client sees for one listing row (net + commission, anchored to the legacy buyer
 * price for migrated rows). Rows without a usable rate fall back to the merchant price.
 */
export function listingBuyerPrice(
  row:
    | {
        selling_price?: number | string | null;
        commission_bps?: number | string | null;
        legacy_client_price?: number | string | null;
        legacy_commission_bps?: number | string | null;
        currency?: string | null;
        item?: { currency?: string | null } | null;
      }
    | null
    | undefined
): number | null {
  if (!row || row.selling_price == null || row.selling_price === '') return null;
  const bps =
    row.commission_bps == null || row.commission_bps === '' ? NaN : Number(row.commission_bps);
  if (!Number.isFinite(bps)) return Number(row.selling_price);
  return clientUnitPrice(row.selling_price, bps, row.item?.currency ?? row.currency ?? null, row);
}

export interface NetPricingLineInput {
  merchantUnitPrice: number;
  quantity: number;
  /** Legacy buyer price of the price row this line uses (no deal applied). */
  anchor?: LegacyClientAnchor | null;
  /**
   * Deal lines (decision 2026-12-12): the deal is applied to the BUYER price exactly as
   * before net pricing (percentage or fixed, unrounded), and merchant net + commission are
   * derived from that discounted buyer price, so the buyer's discount and total never drift.
   */
  buyerUnitPrice?: number | null;
  /** Location rate for this line. Falls back to the order rate when omitted. */
  commissionRateBps?: number | null;
}

export interface NetPricingLine {
  merchantUnitPrice: number;
  clientUnitPrice: number;
  quantity: number;
  merchantLineTotal: number;
  clientLineTotal: number;
  commissionAmount: number;
}

export interface NetPricing {
  commissionRateBps: number;
  promoApplied: boolean;
  lines: NetPricingLine[];
  merchantItemsSubtotal: number;
  commissionAmount: number;
  /** Buyer item subtotal (orders.subtotal) = merchant items + commission. */
  clientItemsSubtotal: number;
}

/**
 * Price an order's lines. When the launch promo applies the commission is 0, so the
 * buyer pays the merchant price.
 */
export function buildNetPricing(params: {
  lines: NetPricingLineInput[];
  commissionRateBps: number;
  promoApplied: boolean;
  currency: string | null | undefined;
}): NetPricing {
  const bps = params.promoApplied ? 0 : Math.max(0, params.commissionRateBps || 0);
  const factor = toMinor(1, params.currency);
  let merchantMinor = 0;
  let commissionMinor = 0;
  let roundedLinesMinor = 0;
  let exactLinesMinor = 0;
  const lines = params.lines.map((line) => {
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0));
    const lineBps = lineCommissionBps(line.commissionRateBps, bps, params.promoApplied);
    if (line.buyerUnitPrice != null && Number.isFinite(Number(line.buyerUnitPrice))) {
      const buyerUnit = Math.max(0, Number(line.buyerUnitPrice));
      const exact = buyerUnit * factor * qty;
      const lineMinor = Math.round(exact);
      const merchantLine = merchantMinorFromBuyerMinor(lineMinor, lineBps);
      const commissionLine = lineMinor - merchantLine;
      merchantMinor += merchantLine;
      commissionMinor += commissionLine;
      roundedLinesMinor += lineMinor;
      exactLinesMinor += exact;
      return {
        merchantUnitPrice: fromMinor(qty > 0 ? Math.round(merchantLine / qty) : 0, params.currency),
        clientUnitPrice: buyerUnit,
        quantity: qty,
        merchantLineTotal: fromMinor(merchantLine, params.currency),
        clientLineTotal: buyerUnit * qty,
        commissionAmount: fromMinor(commissionLine, params.currency),
      };
    }
    const unitMinor = Math.max(0, toMinor(line.merchantUnitPrice, params.currency));
    const unitCommission = anchoredUnitCommissionMinor(
      line.merchantUnitPrice,
      lineBps,
      params.currency,
      line.anchor
    );
    merchantMinor += unitMinor * qty;
    commissionMinor += unitCommission * qty;
    roundedLinesMinor += (unitMinor + unitCommission) * qty;
    exactLinesMinor += (unitMinor + unitCommission) * qty;
    return {
      merchantUnitPrice: fromMinor(unitMinor, params.currency),
      clientUnitPrice: fromMinor(unitMinor + unitCommission, params.currency),
      quantity: qty,
      merchantLineTotal: fromMinor(unitMinor * qty, params.currency),
      clientLineTotal: fromMinor((unitMinor + unitCommission) * qty, params.currency),
      commissionAmount: fromMinor(unitCommission * qty, params.currency),
    };
  });
  // Today the buyer subtotal is the unrounded sum of deal lines, rounded once at payment.
  // Any cent that per-line rounding moves is Rendasua's (commission), never the buyer's.
  commissionMinor += Math.round(exactLinesMinor) - roundedLinesMinor;
  return {
    commissionRateBps: params.promoApplied ? 0 : bps,
    promoApplied: params.promoApplied,
    lines,
    merchantItemsSubtotal: fromMinor(merchantMinor, params.currency),
    commissionAmount: fromMinor(commissionMinor, params.currency),
    clientItemsSubtotal: fromMinor(merchantMinor + commissionMinor, params.currency),
  };
}

function lineCommissionBps(
  lineBps: number | null | undefined,
  orderBps: number,
  promoApplied: boolean
): number {
  if (promoApplied) return 0;
  if (lineBps == null || !Number.isFinite(Number(lineBps))) return orderBps;
  return Math.max(0, Number(lineBps));
}

/**
 * Merchant share (minor units) of a buyer amount: the inverse of the commission formula.
 * gross_up: buyer x (1 - r) (same as the price migration); flat: buyer / (1 + r).
 */
export function merchantMinorFromBuyerMinor(buyerMinor: number, bps: number): number {
  const b = Math.min(Math.max(bps || 0, 0), 9999);
  if (b === 0) return buyerMinor;
  return COMMISSION_FORMULA === 'gross_up'
    ? Math.round((buyerMinor * (10000 - b)) / 10000)
    : Math.round((buyerMinor * 10000) / (10000 + b));
}

/** business_net_total = merchant items + item tax (the business owes the item tax). */
export function businessNetTotal(
  merchantItemsSubtotal: number,
  itemTaxAmount: number,
  currency: string | null | undefined
): number {
  return fromMinor(
    Math.max(0, toMinor(merchantItemsSubtotal, currency)) +
      Math.max(0, toMinor(itemTaxAmount || 0, currency)),
    currency
  );
}

/** client_charged_total = pre-tax ledger total + every tax. */
export function clientChargedTotal(
  preTaxTotal: number,
  taxes: { item: number; commission: number; serviceFee: number },
  currency: string | null | undefined
): number {
  return fromMinor(
    toMinor(preTaxTotal, currency) +
      toMinor(taxes.item || 0, currency) +
      toMinor(taxes.commission || 0, currency) +
      toMinor(taxes.serviceFee || 0, currency),
    currency
  );
}

/**
 * Share of 'total' matching 'part / whole', in minor units, floored so pro-rata pieces
 * never sum above the total. Returns 0 when whole <= 0.
 */
export function prorate(
  total: number,
  part: number,
  whole: number,
  currency: string | null | undefined
): number {
  const totalMinor = Math.max(0, toMinor(total, currency));
  if (!(whole > 0) || !(part > 0) || totalMinor === 0) return 0;
  const ratio = Math.min(1, part / whole);
  return fromMinor(Math.floor(totalMinor * ratio + 1e-9), currency);
}
