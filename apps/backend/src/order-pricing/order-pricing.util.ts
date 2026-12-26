import { fromMinor, toMinor } from '../commissions/money-rounding';

/**
 * Net pricing (pricing_version 2) with per-location commission pricing mode:
 *
 * - 'added_to_price' (default): The price a business enters is its MERCHANT price, without
 *   Rendasua's commission. Buyer item price = merchant price + commission, rounded per unit
 *   to the currency minor unit (no separate buyer line).
 * - 'included_in_price': The price a business enters is the BUYER price. Rendasua's commission
 *   is deducted directly from the listed price (commission = round(listed * r),
 *   merchant_net = listed - commission). When commission rate is 0 (e.g. Cash at Pickup),
 *   merchant_net = listed.
 *
 * SQL mirror: public.rendasua_client_price & public.business_inventory_client_price
 * (migrations 20261212213000_order_net_pricing_columns, 20261226210000_location_commission_pricing_mode).
 */

export const PRICING_VERSION_NET = 2;

export type CommissionPricingMode = 'added_to_price' | 'included_in_price';
export const COMMISSION_PRICING_MODE_ADDED: CommissionPricingMode = 'added_to_price';
export const COMMISSION_PRICING_MODE_INCLUDED: CommissionPricingMode = 'included_in_price';
export const COMMISSION_PRICING_MODES = [
  COMMISSION_PRICING_MODE_ADDED,
  COMMISSION_PRICING_MODE_INCLUDED,
] as const;

export function normalizeCommissionPricingMode(
  mode: unknown
): CommissionPricingMode {
  return mode === COMMISSION_PRICING_MODE_INCLUDED
    ? COMMISSION_PRICING_MODE_INCLUDED
    : COMMISSION_PRICING_MODE_ADDED;
}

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

/** Commission on one unit in 'added_to_price' mode, in minor units (half-up). */
export function unitCommissionMinor(
  merchantUnitPrice: number | string,
  bps: number,
  currency: string | null | undefined
): number {
  const minor = Math.max(0, toMinor(merchantUnitPrice, currency));
  if (!(bps > 0)) return 0;
  return commissionMinorFor(minor, Math.min(bps, 9999), COMMISSION_FORMULA);
}

/**
 * Commission on one unit in 'included_in_price' mode (direct deduction), in minor units (half-up).
 * buyer_price = listed_price, commission = round(listed_price * r), merchant_net = listed - commission.
 */
export function includedUnitCommissionMinor(
  listedUnitPrice: number | string,
  bps: number,
  currency: string | null | undefined
): number {
  const minor = Math.max(0, toMinor(listedUnitPrice, currency));
  if (!(bps > 0) || minor === 0) return 0;
  return Math.round((minor * Math.min(bps, 10000)) / 10000);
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

/** Commission (minor units) for one unit in 'added_to_price' mode, honouring the legacy anchor. */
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

/**
 * Buyer unit price for a stored listed price.
 * - 'added_to_price' (default): listed + unit commission (legacy-anchored).
 * - 'included_in_price': listed price as-is (rounded to minor unit).
 */
export function clientUnitPrice(
  merchantUnitPrice: number | string | null | undefined,
  bps: number,
  currency: string | null | undefined,
  anchor?: LegacyClientAnchor | null,
  pricingMode?: CommissionPricingMode | null
): number {
  if (merchantUnitPrice == null || merchantUnitPrice === '') return 0;
  const minor = Math.max(0, toMinor(merchantUnitPrice, currency));
  if (normalizeCommissionPricingMode(pricingMode) === COMMISSION_PRICING_MODE_INCLUDED) {
    return fromMinor(minor, currency);
  }
  return fromMinor(
    minor + anchoredUnitCommissionMinor(merchantUnitPrice, bps, currency, anchor),
    currency
  );
}

/**
 * Merchant net unit price derived from a stored listed price.
 * - 'added_to_price' (default): listed price as-is.
 * - 'included_in_price': listed - direct-deducted commission (listed when bps <= 0).
 */
export function merchantUnitPriceFromListed(
  listedUnitPrice: number | string | null | undefined,
  bps: number,
  currency: string | null | undefined,
  pricingMode?: CommissionPricingMode | null
): number {
  if (listedUnitPrice == null || listedUnitPrice === '') return 0;
  const minor = Math.max(0, toMinor(listedUnitPrice, currency));
  if (normalizeCommissionPricingMode(pricingMode) === COMMISSION_PRICING_MODE_INCLUDED) {
    const comm = includedUnitCommissionMinor(listedUnitPrice, bps, currency);
    return fromMinor(Math.max(0, minor - comm), currency);
  }
  return fromMinor(minor, currency);
}

/**
 * The price a client sees for one listing row:
 * - 'included_in_price': selling_price (rounded to minor unit).
 * - 'added_to_price' (default): selling_price + commission (anchored to legacy buyer price).
 * Rows without a usable rate fall back to the merchant price.
 */
export function listingBuyerPrice(
  row:
    | {
        selling_price?: number | string | null;
        commission_bps?: number | string | null;
        commission_pricing_mode?: CommissionPricingMode | string | null;
        business_location?: {
          commission_pricing_mode?: CommissionPricingMode | string | null;
        } | null;
        legacy_client_price?: number | string | null;
        legacy_commission_bps?: number | string | null;
        currency?: string | null;
        item?: { currency?: string | null } | null;
      }
    | null
    | undefined
): number | null {
  if (!row || row.selling_price == null || row.selling_price === '') return null;
  const mode = normalizeCommissionPricingMode(
    row.commission_pricing_mode ?? row.business_location?.commission_pricing_mode
  );
  if (mode === COMMISSION_PRICING_MODE_INCLUDED) {
    return clientUnitPrice(
      row.selling_price,
      0,
      row.item?.currency ?? row.currency ?? null,
      null,
      mode
    );
  }
  const bps =
    row.commission_bps == null || row.commission_bps === '' ? NaN : Number(row.commission_bps);
  if (!Number.isFinite(bps)) return Number(row.selling_price);
  return clientUnitPrice(row.selling_price, bps, row.item?.currency ?? row.currency ?? null, row, mode);
}

export interface NetPricingLineInput {
  /** Stored listed unit price (merchant net in added_to_price; buyer price in included_in_price). */
  merchantUnitPrice: number;
  quantity: number;
  /** Legacy buyer price of the price row this line uses (no deal applied, added_to_price only). */
  anchor?: LegacyClientAnchor | null;
  /**
   * Deal lines (decision 2026-12-12): the deal is applied to the BUYER price exactly as
   * before net pricing (percentage or fixed, unrounded), and merchant net + commission are
   * derived from that discounted buyer price, so the buyer's discount and total never drift.
   */
  buyerUnitPrice?: number | null;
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
  commissionPricingMode: CommissionPricingMode;
  promoApplied: boolean;
  lines: NetPricingLine[];
  merchantItemsSubtotal: number;
  commissionAmount: number;
  /** Buyer item subtotal (orders.subtotal) = merchant items + commission. */
  clientItemsSubtotal: number;
}

/**
 * Price an order's lines under either 'added_to_price' (default) or 'included_in_price'.
 * When promoApplied is true or commissionRateBps is 0 (e.g. Cash at Pickup), commission is 0
 * and buyer pays the listed price = merchant net.
 */
export function buildNetPricing(params: {
  lines: NetPricingLineInput[];
  commissionRateBps: number;
  promoApplied: boolean;
  currency: string | null | undefined;
  pricingMode?: CommissionPricingMode | null;
}): NetPricing {
  const mode = normalizeCommissionPricingMode(params.pricingMode);
  const bps = params.promoApplied ? 0 : Math.max(0, params.commissionRateBps || 0);
  const factor = toMinor(1, params.currency);
  let merchantMinor = 0;
  let commissionMinor = 0;
  let roundedLinesMinor = 0;
  let exactLinesMinor = 0;
  const lines = params.lines.map((line) => {
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0));
    if (line.buyerUnitPrice != null && Number.isFinite(Number(line.buyerUnitPrice))) {
      const buyerUnit = Math.max(0, Number(line.buyerUnitPrice));
      const exact = buyerUnit * factor * qty;
      const lineMinor = Math.round(exact);
      const merchantLine = merchantMinorFromBuyerMinor(lineMinor, bps, mode);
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
    if (mode === COMMISSION_PRICING_MODE_INCLUDED) {
      const buyerUnitMinor = Math.max(0, toMinor(line.merchantUnitPrice, params.currency));
      const unitCommission = includedUnitCommissionMinor(
        line.merchantUnitPrice,
        bps,
        params.currency
      );
      const merchantUnitMinor = Math.max(0, buyerUnitMinor - unitCommission);
      merchantMinor += merchantUnitMinor * qty;
      commissionMinor += unitCommission * qty;
      roundedLinesMinor += buyerUnitMinor * qty;
      exactLinesMinor += buyerUnitMinor * qty;
      return {
        merchantUnitPrice: fromMinor(merchantUnitMinor, params.currency),
        clientUnitPrice: fromMinor(buyerUnitMinor, params.currency),
        quantity: qty,
        merchantLineTotal: fromMinor(merchantUnitMinor * qty, params.currency),
        clientLineTotal: fromMinor(buyerUnitMinor * qty, params.currency),
        commissionAmount: fromMinor(unitCommission * qty, params.currency),
      };
    }
    const unitMinor = Math.max(0, toMinor(line.merchantUnitPrice, params.currency));
    const unitCommission = anchoredUnitCommissionMinor(
      line.merchantUnitPrice,
      bps,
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
    commissionPricingMode: mode,
    promoApplied: params.promoApplied,
    lines,
    merchantItemsSubtotal: fromMinor(merchantMinor, params.currency),
    commissionAmount: fromMinor(commissionMinor, params.currency),
    clientItemsSubtotal: fromMinor(merchantMinor + commissionMinor, params.currency),
  };
}

/**
 * Merchant share (minor units) of a buyer amount:
 * - 'included_in_price': direct deduction -> buyer - round(buyer * r).
 * - 'added_to_price' (default): inverse of COMMISSION_FORMULA:
 *   gross_up: buyer x (1 - r); flat: buyer / (1 + r).
 */
export function merchantMinorFromBuyerMinor(
  buyerMinor: number,
  bps: number,
  pricingMode?: CommissionPricingMode | null
): number {
  const b = Math.min(Math.max(bps || 0, 0), 9999);
  if (b === 0) return buyerMinor;
  if (normalizeCommissionPricingMode(pricingMode) === COMMISSION_PRICING_MODE_INCLUDED) {
    const commission = Math.round((buyerMinor * b) / 10000);
    return Math.max(0, buyerMinor - commission);
  }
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
