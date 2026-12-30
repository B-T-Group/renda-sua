export type BonusPersona = 'agent' | 'business';
export type BonusLocale = 'en' | 'fr';

export interface BonusTerms {
  id: string;
  countryCode: string;
  timezone: string;
  currency: string;
  amount: number;
  minItems: number;
  maxPerReferrer: number | null;
  startsAt: string;
  endsAt: string;
  state: 'draft' | 'scheduled' | 'live' | 'ended';
  endReason: 'expired' | 'budget_exhausted' | 'stopped' | null;
  persona: BonusPersona;
}

export type ActiveBonus = BonusTerms & { referralCode: string };

export interface BonusRejection {
  rejectionReason: string | null;
  rejectionCodes?: string[];
  rejectionNote?: string | null;
}

export interface BonusReferral extends BonusRejection {
  businessId: string;
  businessName: string;
  signedUpAt: string;
  stage: 'contract' | 'items' | 'review' | 'qualified' | 'ineligible';
  reason: string | null;
  contractSigned: boolean;
  approvedItems: number;
  payoutStatus: 'processing' | 'paid' | 'wallet' | null;
  settledAt: string | null;
  reminderPhone: string | null;
}

export interface BonusDetail {
  campaign: BonusTerms;
  referralCode: string | null;
  earnedCount: number;
  earnedAmount: number;
  payoutPhone: string | null;
  referrals: BonusReferral[];
}

export const BONUS_ROUTE = 'ReferralBonus';

const BONUS_PATH = /^(?:business-)?referral-bonus\/([0-9a-f-]{36})$/i;

/** Push or inbox payload → deep link to the steps screen. */
export function referralBonusUrl(path: unknown): string | null {
  return typeof path === 'string' && BONUS_PATH.test(path) ? 'rendasua://' + path : null;
}

export const bonusLocale = (lang?: string): BonusLocale =>
  (lang ?? '').toLowerCase().startsWith('fr') ? 'fr' : 'en';

/** Same wording as the push and WhatsApp messages. */
export function formatBonusAmount(amount: number, currency: string, locale: BonusLocale): string {
  const digits = String(Math.round(amount));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'fr' ? '\u00a0' : ',');
  const unit = currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency;
  return grouped + '\u00a0' + unit;
}

function zoned(iso: string, timezone: string, locale: BonusLocale, opts: Intl.DateTimeFormatOptions): string {
  const tag = locale === 'fr' ? 'fr-FR' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(tag, { ...opts, timeZone: timezone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat(tag, opts).format(new Date(iso));
  }
}

export const formatBonusDate = (iso: string, tz: string, l: BonusLocale) =>
  zoned(iso, tz, l, { day: 'numeric', month: 'long', year: 'numeric' });
export const formatBonusShortDate = (iso: string, tz: string, l: BonusLocale) =>
  zoned(iso, tz, l, { day: 'numeric', month: 'short' });
export const formatBonusTime = (iso: string, tz: string, l: BonusLocale) =>
  zoned(iso, tz, l, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function bonusCountdown(endsAt: string, now: number) {
  const total = Math.max(0, Math.floor((Date.parse(endsAt) - now) / 60000));
  return { days: Math.floor(total / 1440), hours: Math.floor((total % 1440) / 60), minutes: total % 60 };
}

/** The offer can run out while the screen is open. */
export function effectiveState(c: BonusTerms, now: number): Pick<BonusTerms, 'state' | 'endReason'> {
  if (c.state !== 'ended' && now > Date.parse(c.endsAt)) return { state: 'ended', endReason: 'expired' };
  return { state: c.state, endReason: c.endReason };
}

/** Index of the step in progress (0–3); 4 when the bonus is paid. */
export function bonusStepIndex(r: BonusReferral): number {
  if (r.stage === 'contract') return 1;
  if (r.stage === 'items') return 2;
  return r.payoutStatus === 'paid' || r.payoutStatus === 'wallet' ? 4 : 3;
}

export function bonusInitials(name: string): string {
  return (name || '').trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

export function bonusWhatsappUrl(text: string, phone?: string | null): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  return 'https://wa.me/' + (digits.length >= 8 ? digits : '') + '?text=' + encodeURIComponent(text);
}

export const bonusPhoneRoute = (shell: BonusPersona) =>
  shell === 'business' ? 'BusinessMobilePaymentPhones' : 'MobilePaymentPhones';

const REASONS = ['outside_window', 'wrong_market', 'persona_not_targeted', 'inactive_account', 'suspended', 'self_referral', 'duplicate_identity', 'rejected', 'referrer_cap'];
export const bonusReasonKey = (reason: string | null) =>
  'referralBonus.r_' + (reason && REASONS.includes(reason) ? reason : 'rejected');
export const bonusCountryKey = (code: string) =>
  'referralBonus.country' + (['CM', 'GA', 'TG'].includes(code) ? code : 'Other');

export const MY_REFERRALS_ROUTE = 'MyReferrals';

export const BONUS_REJECTION_CODES = ['images_blurry', 'images_unclear', 'prices_off', 'duplicate_or_fake', 'self_referral', 'listing_rules'];

/**
 * Why a referral was not approved, in the app's language: one line per reason,
 * then the reviewer's note. Falls back to the server's summary.
 */
export function bonusRejectionLines(r: BonusRejection, translate: (key: string) => string): string[] {
  const codes = r.rejectionCodes ?? [];
  const only = (text?: string | null) => (text?.trim() ? [text.trim()] : []);
  if (!codes.length) return only(r.rejectionNote || r.rejectionReason);
  if (!codes.every((c) => BONUS_REJECTION_CODES.includes(c))) return only(r.rejectionReason);
  return [...codes.map((c) => translate('referralBonus.rj_' + c)), ...only(r.rejectionNote)];
}

export const bonusRejectionText = (lines: string[]) =>
  lines.length > 1 ? lines.map((l) => '• ' + l).join('\n') : lines[0] ?? '';

export interface BonusHistoryReferral extends BonusRejection {
  businessId: string;
  businessName: string;
  signedUpAt: string;
  outcome: 'approved' | 'rejected' | 'ineligible' | 'missed';
  reason: string | null;
  contractSigned: boolean;
  itemsDone: boolean;
  approvedItems: number | null;
  amount: number;
  /** 'failed': the Mobile Money transfer failed and the bonus stayed in the wallet. */
  payoutStatus: 'paid' | 'wallet' | 'processing' | 'failed' | null;
  payoutPhone: string | null;
  settledAt: string | null;
}

export interface BonusHistoryCampaign {
  campaign: BonusTerms;
  earnedCount: number;
  earnedAmount: number;
  hasMoreReferrals: boolean;
  referrals: BonusHistoryReferral[];
}

export interface BonusHistory {
  referralCode: string | null;
  persona: BonusPersona | null;
  live: ActiveBonus | null;
  campaigns: BonusHistoryCampaign[];
  nextOffset: number | null;
}

/** Appends an older page, keeping the header data of the first one. */
export function appendHistory(prev: BonusHistory, next: BonusHistory): BonusHistory {
  const seen = new Set(prev.campaigns.map((c) => c.campaign.id));
  return {
    ...prev,
    campaigns: [...prev.campaigns, ...next.campaigns.filter((c) => !seen.has(c.campaign.id))],
    nextOffset: next.nextOffset,
  };
}

/** Referrals not already shown under a past offer. */
export function otherReferrals<T extends { businessId: string }>(list: T[], campaigns: BonusHistoryCampaign[]): T[] {
  const shown = new Set(campaigns.flatMap((c) => c.referrals.map((r) => r.businessId)));
  return list.filter((b) => !shown.has(b.businessId));
}

export const historyPayout = (s: string | null): BonusHistoryReferral['payoutStatus'] =>
  !s ? null : s === 'paid' || s === 'wallet' || s === 'failed' ? s : 'processing';
