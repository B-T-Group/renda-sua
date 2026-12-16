/**
 * Boost ads (business): pure helpers shared by the boost screens.
 * Statuses mirror apps/backend/src/business-boosts/business-boost-status.ts.
 */

export type BoostStatus =
  | 'draft'
  | 'pending_payment'
  | 'paid'
  | 'in_review'
  | 'submitted'
  | 'in_meta_review'
  | 'active'
  | 'completed'
  | 'rejected'
  | 'refunded'
  | 'cancelled';

export type BoostCurrency = 'XAF' | 'CAD';

/** What the business sees: one label per group of backend statuses. */
export type BoostStage =
  | 'draft'
  | 'awaiting_payment'
  | 'rendasua_review'
  | 'meta_review'
  | 'live'
  | 'completed'
  | 'rejected'
  | 'refunded'
  | 'cancelled';

export function boostStage(status: string | null | undefined): BoostStage {
  switch (status) {
    case 'pending_payment':
      return 'awaiting_payment';
    case 'paid':
    case 'in_review':
      return 'rendasua_review';
    case 'submitted':
    case 'in_meta_review':
      return 'meta_review';
    case 'active':
      return 'live';
    case 'completed':
      return 'completed';
    case 'rejected':
      return 'rejected';
    case 'refunded':
      return 'refunded';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'draft';
  }
}

/** The steps shown on the status timeline after payment. */
export const BOOST_TIMELINE: readonly BoostStage[] = ['rendasua_review', 'meta_review', 'live', 'completed'];

export type BoostTimelineState = 'done' | 'now' | 'todo';

export function boostTimelineState(current: BoostStage, step: BoostStage): BoostTimelineState {
  const order = BOOST_TIMELINE as BoostStage[];
  const at = order.indexOf(current === 'refunded' ? 'completed' : current);
  const idx = order.indexOf(step);
  if (at < 0) return 'todo';
  if (idx < at) return 'done';
  if (idx === at) return current === 'completed' || current === 'refunded' ? 'done' : 'now';
  return 'todo';
}

/** Stages that have delivery numbers worth showing. */
export function boostHasStats(stage: BoostStage, activatedAt?: string | null): boolean {
  if (stage === 'live' || stage === 'completed') return true;
  return stage === 'refunded' && !!activatedAt;
}

/** The ad text can change before payment and after a rejection (backend EDITABLE_STATUSES). */
export function isBoostEditable(status: string | null | undefined): boolean {
  return status === 'draft' || status === 'pending_payment' || status === 'rejected';
}

export function isBoostCurrency(value: unknown): value is BoostCurrency {
  return value === 'XAF' || value === 'CAD';
}

/**
 * Amount with the currency after it: "12 000 XAF", "27,60 CAD" (fr) or "27.60 CAD" (en).
 * Groups use a no-break space so the amount never wraps.
 */
export function formatBoostMoney(amount: number | string | null | undefined, currency: string, language = 'en'): string {
  const n = Number(amount);
  const value = Number.isFinite(n) ? n : 0;
  const cur = (currency || '').toUpperCase();
  const whole = cur === 'XAF' || Number.isInteger(Math.round(value * 100) / 100);
  const fixed = cur === 'XAF' ? Math.round(value) : Math.round(value * 100) / 100;
  const [int, dec] = (whole ? String(Math.round(fixed)) : fixed.toFixed(2)).split('.');
  const negative = int.startsWith('-');
  const digits = negative ? int.slice(1) : int;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, language.startsWith('fr') ? '\u202F' : ',');
  const sep = language.startsWith('fr') ? ',' : '.';
  const body = dec ? grouped + sep + dec : grouped;
  return (negative ? '-' : '') + body + '\u00A0' + cur;
}

/** The fee percent (20) from a quote's budget and fee. */
export function boostFeePercent(adBudget: number | string, fee: number | string): number {
  const b = Number(adBudget);
  const f = Number(fee);
  if (!(b > 0) || !(f >= 0)) return 0;
  return Math.round((f / b) * 100);
}

/** Share of the ad budget Meta has spent, 0-100 (CAD spend vs the boost's CAD budget). */
export function boostSpentPercent(metaSpentCad: number | string | null | undefined, metaBudgetCad: number | string | null | undefined): number {
  const budget = Number(metaBudgetCad);
  const spent = Number(metaSpentCad);
  if (!(budget > 0) || !(spent > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((spent / budget) * 100)));
}

/** Spent part of the ad budget, in the currency the business paid. */
export function boostSpentAmount(adBudget: number | string, currency: string, percent: number): number {
  const b = Number(adBudget);
  if (!(b > 0)) return 0;
  const raw = (b * Math.max(0, Math.min(100, percent))) / 100;
  return currency === 'XAF' ? Math.round(raw) : Math.round(raw * 100) / 100;
}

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
 * Mirrors backend unspentBudgetRefund: the unspent share of the ad budget (the fee is kept),
 * rounded down to the currency unit, computed in integer hundredths so the screens match the
 * backend exactly.
 */
export function boostUnspentAmount(params: {
  adBudget: number | string;
  currency: string;
  metaBudgetCad: number | string;
  metaSpentCad: number | string;
}): number {
  const adBudget = Number(params.adBudget);
  const metaBudget = Number(params.metaBudgetCad);
  if (!(adBudget > 0) || !(metaBudget > 0)) return 0;
  const budgetCad = toHundredths(metaBudget);
  if (budgetCad <= 0) return 0;
  const spentCad = Math.min(budgetCad, Math.max(0, toHundredths(Math.max(0, Number(params.metaSpentCad)) || 0)));
  const unspentCad = budgetCad - spentCad;
  const refundHundredths = floorDivExact(toHundredths(adBudget) * unspentCad, budgetCad);
  // Round down to the currency unit: whole XAF (100 hundredths) or CAD cents (1 hundredth).
  const unit = params.currency === 'XAF' ? 100 : 1;
  return (Math.floor(refundHundredths / unit) * unit) / 100;
}

/** Below this the extend-or-refund choice is not offered (backend minUnspentForChoice). */
export function boostMinUnspent(currency: string): number {
  return currency === 'XAF' ? 500 : 1;
}

export function boostOffersUnspentChoice(boost: {
  status: string;
  unspent_choice?: string | null;
  ad_budget_amount: number | string;
  currency: string;
  meta_spend_cad: number | string;
  meta_spend_to_date_cad: number | string;
}): boolean {
  if (boost.status !== 'completed' || boost.unspent_choice) return false;
  const left = boostUnspentAmount({
    adBudget: boost.ad_budget_amount,
    currency: boost.currency,
    metaBudgetCad: boost.meta_spend_cad,
    metaSpentCad: boost.meta_spend_to_date_cad,
  });
  return left >= boostMinUnspent(boost.currency);
}

/** A rejected boost that isn't fixed is refunded automatically 7 days after the rejection. */
export const BOOST_AUTO_REFUND_DAYS = 7;

export function boostAutoRefundDate(rejectedAt: string | null | undefined): Date | null {
  if (!rejectedAt) return null;
  const t = new Date(rejectedAt).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + BOOST_AUTO_REFUND_DAYS * 24 * 3600 * 1000);
}

/** "Day 4 of 7" while live. */
export function boostRunDay(params: { startsAt?: string | null; activatedAt?: string | null; durationDays: number; now?: Date }): { day: number; total: number } | null {
  const start = params.startsAt || params.activatedAt;
  if (!start) return null;
  const t = new Date(start).getTime();
  if (!Number.isFinite(t)) return null;
  const now = (params.now ?? new Date()).getTime();
  const day = Math.floor((now - t) / (24 * 3600 * 1000)) + 1;
  const total = Math.max(1, params.durationDays);
  return { day: Math.max(1, Math.min(total, day)), total };
}

export type BoostCreativeLike = {
  id: string;
  language: string;
  format: string;
  is_selected?: boolean | null;
};

/** Ad languages present in the creatives, in the order given (fr, en). */
export function boostCreativeLanguages<T extends BoostCreativeLike>(creatives: readonly T[]): string[] {
  const out: string[] = [];
  for (const c of creatives) if (!out.includes(c.language)) out.push(c.language);
  return out;
}

/** The creative to show for a language and format, falling back to the selected one. */
export function boostCreativeFor<T extends BoostCreativeLike>(creatives: readonly T[], language: string, format?: string): T | undefined {
  const forLang = creatives.filter((c) => c.language === language);
  if (format) {
    const exact = forLang.find((c) => c.format === format);
    if (exact) return exact;
  }
  return forLang.find((c) => c.is_selected) ?? forLang[0];
}

/** The format currently picked (carousel when the AI found 2+ photos). */
export function boostSelectedFormat<T extends BoostCreativeLike>(creatives: readonly T[]): 'image' | 'carousel' {
  const picked = creatives.find((c) => c.is_selected);
  if (picked?.format === 'carousel' || picked?.format === 'image') return picked.format;
  return creatives.some((c) => c.format === 'carousel') ? 'carousel' : 'image';
}

/**
 * PATCHes needed so exactly the creatives of format "format" are selected.
 * Returns [creativeId, isSelected] pairs for the ones that change.
 */
export function boostSelectionChanges<T extends BoostCreativeLike>(creatives: readonly T[], format: 'image' | 'carousel'): Array<[string, boolean]> {
  const hasFormat = creatives.some((c) => c.format === format);
  if (!hasFormat) return [];
  const out: Array<[string, boolean]> = [];
  for (const c of creatives) {
    const want = c.format === format;
    if (!!c.is_selected !== want) out.push([c.id, want]);
  }
  return out;
}

/** Radius choices (km) offered on the area step; backend accepts 1-80. */
export const BOOST_RADIUS_OPTIONS = [3, 5, 10, 20, 40] as const;
export const BOOST_DEFAULT_RADIUS_KM = 10;

/** Website as typed → what we send (empty → undefined). The backend normalizes it. */
export function cleanBoostWebsite(value: string): string | undefined {
  const v = value.trim();
  return v ? v.slice(0, 500) : undefined;
}

export function cleanBoostText(value: string, max = 500): string | undefined {
  const v = value.trim();
  return v ? v.slice(0, max) : undefined;
}

/** Backend lets a pending payment be retried only after 30 minutes (abandoned MoMo prompt / closed checkout). */
export const BOOST_PAYMENT_RETRY_AFTER_MS = 30 * 60 * 1000;

export function boostCanRetryPayment(
  boost: { status?: string | null; updated_at?: string | null },
  now: number = Date.now()
): boolean {
  if (boost.status !== 'pending_payment' || !boost.updated_at) return false;
  const at = new Date(boost.updated_at).getTime();
  return Number.isFinite(at) && now - at > BOOST_PAYMENT_RETRY_AFTER_MS;
}
