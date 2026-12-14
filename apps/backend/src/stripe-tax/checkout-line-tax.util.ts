/**
 * Per-item after-tax amounts for the checkout preview (Stripe Tax markets, client display only).
 *
 * Stripe Tax returns tax per calculation line: one line per item (merchant price), one
 * Rendasua commission line and one service fee line. The buyer pays the item at the buyer
 * price (merchant price + commission), so each item line carries:
 *   - its own item tax (Stripe's number for that line), and
 *   - its share of the commission tax, in proportion to the commission it paid.
 * The service fee tax stays on the service fee, never on an item.
 *
 * Rounding (all amounts are minor units, so every share is a whole number): the commission
 * tax is split by largest remainder; the leftover minor units go to the lines with the
 * biggest fractional part, ties to the earlier line. The shares always add up to the
 * commission tax exactly, so item lines + service fee tax = the calculation's total tax.
 */
export interface CheckoutLineTaxInput {
  /** Buyer line total (unit buyer price x quantity), minor units. */
  buyerLineMinor: number;
  /** Merchant line total (what Stripe taxed as the item), minor units. */
  merchantLineMinor: number;
  /** Stripe's tax on that item line, minor units. */
  itemTaxMinor: number;
}

export interface CheckoutLineTaxResult {
  /** Item tax plus this line's share of the commission tax. */
  lineTaxMinor: number;
  itemTaxMinor: number;
  commissionTaxMinor: number;
  /** buyerLineMinor + lineTaxMinor. */
  lineTotalAfterTaxMinor: number;
}

/** Split a whole amount over weights by largest remainder (ties: earlier index first). */
export function splitMinorByWeights(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const shares = exact.map((x) => Math.floor(x));
  let left = total - shares.reduce((s, x) => s + x, 0);
  const order = exact
    .map((x, idx) => ({ idx, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
  for (const { idx } of order) {
    if (left <= 0) break;
    shares[idx] += 1;
    left -= 1;
  }
  return shares;
}

/**
 * Allocate the commission tax over the item lines. Returns null when the numbers cannot be
 * attributed (commission tax with no commission on any line), so the caller omits the preview
 * instead of showing a guess.
 */
export function allocateCheckoutLineTax(
  lines: CheckoutLineTaxInput[],
  commissionTaxMinor: number
): CheckoutLineTaxResult[] | null {
  const weights = lines.map((l) => Math.max(0, l.buyerLineMinor - l.merchantLineMinor));
  if (commissionTaxMinor > 0 && weights.every((w) => w === 0)) return null;
  const shares = splitMinorByWeights(Math.max(0, commissionTaxMinor), weights);
  return lines.map((line, idx) => {
    const itemTaxMinor = Math.max(0, line.itemTaxMinor);
    const lineTaxMinor = itemTaxMinor + shares[idx];
    return {
      lineTaxMinor,
      itemTaxMinor,
      commissionTaxMinor: shares[idx],
      lineTotalAfterTaxMinor: line.buyerLineMinor + lineTaxMinor,
    };
  });
}
