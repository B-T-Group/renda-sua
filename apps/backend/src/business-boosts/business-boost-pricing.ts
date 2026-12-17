/**
 * Boost pricing (Samuel, 2026-12-16): the package price is the AD BUDGET; Rendasua's fee is a
 * percent ON TOP (default 20 %: 10,000 XAF budget + 2,000 XAF fee = 12,000 XAF). Budget and fee
 * are always kept apart. Meta always gets the package's fixed CAD spend (CAD ad account).
 *
 * TAX INCLUDED (Samuel, 2026-12-16): Rendasua's fee is a TAX-INCLUDED amount. The fee is exactly
 * budget x fee % and the total is exactly budget + fee; nothing (no VAT/TPS/TVQ, no Stripe Tax)
 * is ever added on top of the fee or the ad budget.
 */
export type BoostCurrency = 'XAF' | 'CAD';

/** The fee is tax included: shown/recorded as such, and never grossed up. */
export const BOOST_FEE_TAX_INCLUDED = true as const;

export const BOOST_CURRENCIES: readonly BoostCurrency[] = ['XAF', 'CAD'];

export interface BoostPackageRow {
  id: string;
  name_en: string;
  name_fr: string;
  xaf_price: number | string;
  cad_price: number | string;
  cad_ad_spend: number | string;
  duration_days: number;
  sort_order?: number | null;
  is_active?: boolean | null;
}

export interface BoostQuote {
  package_id: string;
  name_en: string;
  name_fr: string;
  duration_days: number;
  currency: BoostCurrency;
  ad_budget_amount: number;
  fee_amount: number;
  total_amount: number;
  /** Internal: the fixed Meta lifetime budget. Not returned to businesses by the packages endpoint. */
  meta_spend_cad: number;
  fee_percent: number;
}

export function isBoostCurrency(value: unknown): value is BoostCurrency {
  return value === 'XAF' || value === 'CAD';
}

/** XAF has no minor unit in practice (whole francs); CAD rounds to cents. */
export function roundBoostAmount(amount: number, currency: BoostCurrency): number {
  if (currency === 'XAF') return Math.round(amount);
  return Math.round(amount * 100) / 100;
}

export function boostFeeAmount(budget: number, feePercent: number, currency: BoostCurrency): number {
  if (!Number.isFinite(budget) || budget <= 0) throw new Error('Boost budget must be positive');
  if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) {
    throw new Error('Boost fee percent must be between 0 and 100');
  }
  return roundBoostAmount((budget * feePercent) / 100, currency);
}

export function quoteBoostPackage(
  pkg: BoostPackageRow,
  currency: BoostCurrency,
  feePercent: number
): BoostQuote {
  const budget = roundBoostAmount(
    Number(currency === 'XAF' ? pkg.xaf_price : pkg.cad_price),
    currency
  );
  const fee = boostFeeAmount(budget, feePercent, currency);
  const metaSpend = Math.round(Number(pkg.cad_ad_spend) * 100) / 100;
  if (!(metaSpend > 0)) throw new Error(`Boost package ${pkg.id} has no CAD ad spend`);
  return {
    package_id: pkg.id,
    name_en: pkg.name_en,
    name_fr: pkg.name_fr,
    duration_days: pkg.duration_days,
    currency,
    ad_budget_amount: budget,
    fee_amount: fee,
    total_amount: roundBoostAmount(budget + fee, currency),
    meta_spend_cad: metaSpend,
    fee_percent: feePercent,
  };
}

/** Business-facing quote: budget, fee and total only (no fee %, no Meta spend). */
export function publicBoostQuote(quote: BoostQuote) {
  return {
    package_id: quote.package_id,
    name_en: quote.name_en,
    name_fr: quote.name_fr,
    duration_days: quote.duration_days,
    currency: quote.currency,
    ad_budget_amount: quote.ad_budget_amount,
    fee_amount: quote.fee_amount,
    total_amount: quote.total_amount,
    fee_tax_included: BOOST_FEE_TAX_INCLUDED,
  };
}

/** Meta budgets are integers in the account currency's minor unit (CAD cents). */
export function cadToMinorUnits(amountCad: number): number {
  return Math.round(Number(amountCad) * 100);
}
