import type { BoostCurrency } from './business-boost-pricing';
import { roundBoostAmount } from './business-boost-pricing';

/**
 * Unspent-budget refund (money, held for Samuel's review): the unspent share of the AD BUDGET
 * only, rounded down to the currency unit. Rendasua's fee is not refunded for unspent budget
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
  const unspentShare = Math.max(0, Math.min(1, 1 - Math.max(0, metaSpentCad) / metaBudgetCad));
  const raw = adBudget * unspentShare;
  const floored = currency === 'XAF' ? Math.floor(raw) : Math.floor(raw * 100) / 100;
  return roundBoostAmount(floored, currency);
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
