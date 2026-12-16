import type { BoostCurrency } from './business-boost-pricing';

/** Money columns are numeric(_,2): convert to integer hundredths so the refund math is exact. */
function toHundredths(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * floor(numerator / denominator) for non-negative safe integers, corrected for floating-point
 * rounding of the division (a quotient a hair under a whole number must not lose a unit).
 */
function floorDivExact(numerator: number, denominator: number): number {
  let q = Math.floor(numerator / denominator);
  while ((q + 1) * denominator <= numerator) q += 1;
  while (q > 0 && q * denominator > numerator) q -= 1;
  return q;
}

/**
 * Unspent-budget refund (money, held for Samuel's review): the unspent share of the AD BUDGET
 * only, rounded down to the currency unit (never more than the exact unspent share). Computed
 * in integer hundredths so e.g. 50,000 XAF with 92 of 115 CAD spent refunds 10,000, not 9,999.
 * Rendasua's fee is not refunded for unspent budget
 * (it is refunded in full only when the ad is rejected and not fixed).
 */
export function unspentBudgetRefund(params: {
  adBudget: number;
  currency: BoostCurrency;
  metaBudgetCad: number;
  metaSpentCad: number;
}): number {
  const { adBudget, currency, metaBudgetCad, metaSpentCad } = params;
  if (!(adBudget > 0) || !(metaBudgetCad > 0)) return 0;
  const budgetCad = toHundredths(metaBudgetCad);
  if (budgetCad <= 0) return 0;
  const spentCad = Math.min(budgetCad, Math.max(0, toHundredths(Math.max(0, metaSpentCad) || 0)));
  const unspentCad = budgetCad - spentCad;
  // Budget in hundredths of the boost currency (XAF and CAD are both stored to 2 decimals).
  const budgetUnits = toHundredths(adBudget);
  const refundHundredths = floorDivExact(budgetUnits * unspentCad, budgetCad);
  // Round down to the currency unit: whole XAF (100 hundredths) or CAD cents (1 hundredth).
  const unit = currency === 'XAF' ? 100 : 1;
  return (Math.floor(refundHundredths / unit) * unit) / 100;
}

/** Below this the extend/refund choice is not offered (dust). */
export function minUnspentForChoice(currency: BoostCurrency): number {
  return currency === 'XAF' ? 500 : 1;
}

/** Extra days to run the unspent budget: proportional to what is left, at least 1, at most the original duration. */
export function extendDays(durationDays: number, metaBudgetCad: number, metaSpentCad: number): number {
  if (!(metaBudgetCad > 0)) return 1;
  const share = Math.max(0, Math.min(1, 1 - metaSpentCad / metaBudgetCad));
  return Math.max(1, Math.min(durationDays, Math.ceil(durationDays * share)));
}

export function paymentMatchesBoost(params: { amount: number; currency: string; total: number; boostCurrency: string }): boolean {
  return (
    params.currency.toUpperCase() === params.boostCurrency.toUpperCase() &&
    Math.abs(Number(params.amount) - Number(params.total)) < 0.005
  );
}
