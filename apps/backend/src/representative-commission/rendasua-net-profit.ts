import { currencyDecimals } from '../orders/fee-percent.util';

export const REFERRAL_NET_PROFIT_PERCENT = 10;

export function roundReferralAmount(amount: number, currency: string): number {
  if (currencyDecimals(currency) > 0) {
    return Math.round(amount * 100) / 100;
  }
  return Math.round(amount);
}

/**
 * Rendasua's net profit on a sale, before the referring agent's share.
 * deductibleCosts is reserved for future transaction costs (Stripe, Mobile Money)
 * and other commissions. No costs are deducted today, so it defaults to zero.
 */
export function computeRendasuaNetProfit(input: {
  itemCommission: number;
  deductibleCosts?: number;
  currency: string;
}): number {
  const { itemCommission, deductibleCosts = 0, currency } = input;
  if (!Number.isFinite(deductibleCosts) || deductibleCosts < 0) {
    throw new Error(
      'Deductible referral costs must be a finite, non-negative amount'
    );
  }
  if (!Number.isFinite(itemCommission)) return 0;
  return roundReferralAmount(
    Math.max(0, itemCommission - deductibleCosts),
    currency
  );
}

/** Referring agent's flat 10% of Rendasua's net profit. */
export function computeReferralCommission(input: {
  itemCommission: number;
  deductibleCosts?: number;
  currency: string;
}): number {
  const netProfit = computeRendasuaNetProfit(input);
  return netProfit > 0
    ? roundReferralAmount(
        (netProfit * REFERRAL_NET_PROFIT_PERCENT) / 100,
        input.currency
      )
    : 0;
}
