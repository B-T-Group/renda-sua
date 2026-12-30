export type BountyLocale = 'en' | 'fr';
export type BountyPersona = 'agent' | 'business';
export const BOUNTY_PERSONAS: BountyPersona[] = ['agent', 'business'];
export type CampaignStatus = 'draft' | 'launched' | 'ended';
export type CampaignEndReason = 'expired' | 'budget_exhausted' | 'stopped';
export type BountyStatus = 'reserved' | 'credited' | 'paying_out' | 'payout_pending' | 'paid' | 'wallet';
type Ts = Date | string;

export interface CampaignRow {
  id: string;
  name: string;
  country_code: string;
  timezone: string;
  personas: BountyPersona[];
  currency: string;
  bounty_amount: string | number;
  budget_amount: string | number;
  committed_amount: string | number;
  min_items: number;
  max_bounties_per_referrer: number | null;
  whatsapp_enabled: boolean;
  starts_at: Ts;
  ends_at: Ts;
  status: CampaignStatus;
  end_reason: CampaignEndReason | null;
  push_title_en: string;
  push_body_en: string;
  push_title_fr: string;
  push_body_fr: string;
  business_push_title_en: string;
  business_push_body_en: string;
  business_push_title_fr: string;
  business_push_body_fr: string;
  launched_at: Ts | null;
  announced_at: Ts | null;
  ended_at: Ts | null;
  created_at: Ts;
}

/** Facts about one referred business, read from the source tables. */
export interface ReferralFacts {
  business_id: string;
  business_name: string;
  owner_user_id: string;
  created_at: Ts;
  referral_applied_at: Ts | null;
  referrer_persona: BountyPersona;
  agent_id: string | null;
  referrer_business_id: string | null;
  referrer_user_id: string;
  owner_phone: string | null;
  owner_active: boolean;
  referrer_active: boolean;
  country_code: string | null;
  referrer_country_code: string | null;
  lifecycle_status: string;
  contract_signed: boolean;
  approved_items: number;
  review_status: string | null;
  review_reason: string | null;
  review_codes?: string[] | null;
  review_note?: string | null;
  reviewed_at?: Ts | null;
  owner_phones: string[];
  referrer_phones: string[];
  linked_accounts: boolean;
  duplicate_identity: boolean;
}

export type IneligibleReason =
  | 'outside_window'
  | 'wrong_market'
  | 'persona_not_targeted'
  | 'inactive_account'
  | 'suspended'
  | 'self_referral'
  | 'duplicate_identity'
  | 'rejected'
  | 'referrer_cap';

export type ReferralStage = 'contract' | 'items' | 'review' | 'qualified' | 'ineligible';

export interface ReferralEvaluation {
  stage: ReferralStage;
  reason: IneligibleReason | null;
  contractDone: boolean;
  itemsDone: boolean;
  approved: boolean;
}

export const WHATSAPP_TEMPLATE_KEYS: Record<BountyPersona, string> = {
  agent: 'referral_bounty_launch',
  business: 'referral_bounty_launch_business',
};
/** Markets with a Mobile Money payout integration, and the currency it pays in. */
export const PAYOUT_MARKETS: Record<string, string> = { CM: 'XAF', GA: 'XAF', TG: 'XOF' };

export const DEFAULT_PUSH_COPY = {
  pushTitleEn: 'Earn {{amount}} per new business',
  pushBodyEn:
    'Bring a business to Rendasua. Get {{amount}} on Mobile Money once we approve it. Ends {{deadline}}.',
  pushTitleFr: 'Gagnez {{amount}} par commerce',
  pushBodyFr:
    'Parrainez un commerce sur Rendasua. Recevez {{amount}} sur Mobile Money dès sa validation. Jusqu’au {{deadline}}.',
  businessPushTitleEn: 'Earn {{amount}} per new business',
  businessPushBodyEn:
    'Know another business owner? Invite them to Rendasua and get {{amount}} on Mobile Money. Ends {{deadline}}.',
  businessPushTitleFr: 'Gagnez {{amount}} par commerce',
  businessPushBodyFr:
    'Vous connaissez un autre commerçant\u00a0? Invitez-le sur Rendasua et recevez {{amount}} sur Mobile Money. Jusqu’au {{deadline}}.',
};

const ALLOWED_PLACEHOLDERS = new Set(['amount', 'deadline']);

export function unknownPlaceholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)]
    .map((m) => m[1])
    .filter((key) => !ALLOWED_PLACEHOLDERS.has(key));
}

export function bountyLocale(lang?: string | null): BountyLocale {
  if (!lang?.trim()) return 'fr';
  return lang.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function formatBountyAmount(amount: number, currency: string, locale: BountyLocale): string {
  const tag = locale === 'fr' ? 'fr-FR' : 'en-US';
  if (currency === 'XAF' || currency === 'XOF') {
    const n = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(amount);
    return `${n.replace(/\u202f/g, '\u00a0')}\u00a0FCFA`;
  }
  return new Intl.NumberFormat(tag, { style: 'currency', currency }).format(amount);
}

export function formatBountyDeadline(at: Ts, timezone: string, locale: BountyLocale): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  const tag = locale === 'fr' ? 'fr-FR' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(tag, { ...opts, timeZone: timezone }).format(new Date(at));
  } catch {
    return new Intl.DateTimeFormat(tag, { ...opts, timeZone: 'UTC' }).format(new Date(at));
  }
}

function copyVars(c: CampaignRow, locale: BountyLocale) {
  return {
    amount: formatBountyAmount(Number(c.bounty_amount), c.currency, locale),
    deadline: formatBountyDeadline(c.ends_at, c.timezone, locale),
  };
}

export function renderPushCopy(
  c: CampaignRow,
  locale: BountyLocale,
  persona: BountyPersona = 'agent'
): { title: string; body: string } {
  const vars: Record<string, string> = copyVars(c, locale);
  const fill = (t: string) => t.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => vars[k] ?? all);
  if (persona === 'business') {
    return locale === 'fr'
      ? { title: fill(c.business_push_title_fr), body: fill(c.business_push_body_fr) }
      : { title: fill(c.business_push_title_en), body: fill(c.business_push_body_en) };
  }
  return locale === 'fr'
    ? { title: fill(c.push_title_fr), body: fill(c.push_body_fr) }
    : { title: fill(c.push_title_en), body: fill(c.push_body_en) };
}

/** Shown only by app versions that predate the steps screen. */
export function updateGateCopy(c: CampaignRow, locale: BountyLocale): { title: string; body: string } {
  const { amount, deadline } = copyVars(c, locale);
  return locale === 'fr'
    ? {
        title: 'Mettez à jour pour participer',
        body: `Ce bonus de parrainage de ${amount} nécessite la dernière version de Rendasua. Mettez l’app à jour, puis rouvrez le lien pour voir les étapes et votre code.\n\nL’offre dure jusqu’au ${deadline}.`,
      }
    : {
        title: 'Update to join',
        body: `This ${amount} referral bonus needs the latest version of Rendasua. Update the app, then open the link again to see the steps and your code.\n\nThe offer runs until ${deadline}.`,
      };
}

export function settledCopy(
  outcome: 'paid' | 'wallet',
  value: number,
  currency: string,
  business: string,
  locale: BountyLocale
): { title: string; body: string } {
  const amount = formatBountyAmount(value, currency, locale);
  if (locale === 'fr') {
    return outcome === 'paid'
      ? { title: `Bonus de ${amount} versé`, body: `${business} est validé. ${amount} ont été envoyés sur votre compte Mobile Money.` }
      : { title: `Bonus de ${amount} reçu`, body: `${business} est validé. ${amount} sont sur votre portefeuille Rendasua, d’où vous pouvez les retirer.` };
  }
  return outcome === 'paid'
    ? { title: `${amount} bonus paid`, body: `${business} is approved. We sent ${amount} to your Mobile Money account.` }
    : { title: `${amount} bonus received`, body: `${business} is approved. ${amount} is in your Rendasua wallet, ready to withdraw.` };
}

/** Meta rejects newlines, tabs and long runs of spaces in parameters. */
export function whatsappParam(value: string | null | undefined, fallback: string): string {
  const clean = (value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return (clean || fallback).slice(0, 60);
}

export function whatsappVariables(
  c: CampaignRow,
  locale: BountyLocale,
  firstName: string | null,
  code: string
): Record<string, string> {
  const { amount, deadline } = copyVars(c, locale);
  return {
    amount,
    name: whatsappParam(firstName, locale === 'fr' ? 'cher partenaire' : 'partner'),
    code: whatsappParam(code, '-'),
    minItems: String(c.min_items),
    payoutAmount: amount,
    deadline,
  };
}

export const bountyIdempotencyKey = (campaignId: string, businessId: string) =>
  `referral-bounty:${campaignId}:${businessId}`;

/** The WhatsApp button carries only the id, so the persona lives in the path head. */
export const bountyAppPath = (campaignId: string, persona: BountyPersona = 'agent') =>
  `${persona === 'business' ? 'business-referral-bonus' : 'referral-bonus'}/${campaignId}`;

export function maskPhone(phone: string | null): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : null;
}

const ms = (t: Ts) => new Date(t).getTime();

export function inWindow(at: Ts | null, c: Pick<CampaignRow, 'starts_at' | 'ends_at'>): boolean {
  return !!at && ms(at) >= ms(c.starts_at) && ms(at) <= ms(c.ends_at);
}

export const isCampaignOpen = (c: CampaignRow, now: Date) => c.status === 'launched' && inWindow(now, c);

export const hasBudgetLeft = (c: CampaignRow) =>
  Number(c.committed_amount) + Number(c.bounty_amount) <= Number(c.budget_amount);

function ineligibleReason(c: CampaignRow, f: ReferralFacts): IneligibleReason | null {
  if (!inWindow(f.created_at, c)) return 'outside_window';
  if (f.referral_applied_at && !inWindow(f.referral_applied_at, c)) return 'outside_window';
  if (f.owner_user_id === f.referrer_user_id ||
    f.referrer_business_id === f.business_id ||
    f.linked_accounts) return 'self_referral';
  const mine = new Set(f.referrer_phones);
  if (f.owner_phones.some((p) => mine.has(p))) return 'self_referral';
  if (!c.personas.includes(f.referrer_persona)) return 'persona_not_targeted';
  if (f.country_code !== c.country_code || f.referrer_country_code !== c.country_code) return 'wrong_market';
  if (!f.owner_active || !f.referrer_active) return 'inactive_account';
  if (f.lifecycle_status === 'suspended') return 'suspended';
  if (f.review_status === 'rejected') return 'rejected';
  if (f.duplicate_identity) return 'duplicate_identity';
  return null;
}

export function evaluateReferral(c: CampaignRow, f: ReferralFacts): ReferralEvaluation {
  // No ID document is required. Admin approval is the only human check, so it is always required.
  const contractDone = f.contract_signed;
  const itemsDone = Number(f.approved_items) >= c.min_items;
  const approved = f.lifecycle_status === 'active' && f.review_status === 'approved';
  const base = { contractDone, itemsDone, approved, reason: null };
  const reason = ineligibleReason(c, f);
  if (reason) return { ...base, stage: 'ineligible', reason };
  if (!contractDone) return { ...base, stage: 'contract' };
  if (!itemsDone) return { ...base, stage: 'items' };
  if (!approved) return { ...base, stage: 'review' };
  return { ...base, stage: 'qualified' };
}

export interface CampaignInput {
  name: string;
  countryCode: string;
  personas: BountyPersona[];
  bountyAmount: number;
  budgetAmount: number;
  minItems: number;
  maxBountiesPerReferrer?: number | null;
  whatsappEnabled: boolean;
  startsAt: string;
  endsAt: string;
  pushTitleEn: string;
  pushBodyEn: string;
  pushTitleFr: string;
  pushBodyFr: string;
  businessPushTitleEn: string;
  businessPushBodyEn: string;
  businessPushTitleFr: string;
  businessPushBodyFr: string;
}

export function validateCampaignInput(input: CampaignInput, now: Date): string | null {
  if (!input.name?.trim()) return 'Name is required';
  if (!input.personas?.length || input.personas.some((p) => !BOUNTY_PERSONAS.includes(p))) {
    return 'Choose agents, businesses or both';
  }
  if (!PAYOUT_MARKETS[input.countryCode]) return 'This market has no Mobile Money payouts';
  if (!Number.isInteger(input.bountyAmount) || input.bountyAmount <= 0) return 'Bonus must be a whole positive amount';
  if (!Number.isInteger(input.budgetAmount) || input.budgetAmount < input.bountyAmount) {
    return 'Budget must cover at least one bonus';
  }
  const start = Date.parse(input.startsAt);
  const end = Date.parse(input.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'End must be after start';
  if (end <= now.getTime()) return 'End must be in the future';
  for (const text of [input.pushTitleEn, input.pushBodyEn, input.pushTitleFr, input.pushBodyFr,
    input.businessPushTitleEn, input.businessPushBodyEn, input.businessPushTitleFr, input.businessPushBodyFr,
  ]) {
    if (!text?.trim()) return 'Push title and body are required in English and French';
    const unknown = unknownPlaceholders(text);
    if (unknown.length) return `Unknown placeholder {{${unknown[0]}}}. Use {{amount}} or {{deadline}}`;
  }
  return null;
}

export type HistoryPayoutStatus = 'paid' | 'wallet' | 'processing' | 'failed';

/**
 * 'failed' means the single Mobile Money transfer failed or never started; the
 * bonus itself is still the referrer's, in their wallet. Anything unsettled is
 * retried by the sweep, so it stays 'processing'.
 */
export function historyPayoutStatus(status: BountyStatus, note: string | null): HistoryPayoutStatus {
  if (status === 'paid') return 'paid';
  if (status === 'wallet') return note === 'payout_failed' || note === 'payout_not_started' ? 'failed' : 'wallet';
  return 'processing';
}

export type HistoryOutcome = 'approved' | 'rejected' | 'ineligible' | 'missed';

/** Reviews close with the campaign, so a referral without a bonus can no longer earn one. */
export function historyOutcome(earned: boolean, reviewStatus: string | null, reason: string | null): HistoryOutcome {
  if (earned) return 'approved';
  if (reviewStatus === 'rejected') return 'rejected';
  return reason ? 'ineligible' : 'missed';
}

export const HISTORY_DEFAULT_LIMIT = 5;
export const HISTORY_MAX_LIMIT = 10;
export const HISTORY_REFERRALS_PER_CAMPAIGN = 50;

export function historyPage(limit?: unknown, offset?: unknown): { limit: number; offset: number } {
  const int = (v: unknown, fallback: number) => {
    const n = typeof v === 'string' && /^\d{1,6}$/.test(v) ? Number(v) : typeof v === 'number' && Number.isInteger(v) ? v : fallback;
    return n;
  };
  return {
    limit: Math.min(HISTORY_MAX_LIMIT, Math.max(1, int(limit, HISTORY_DEFAULT_LIMIT))),
    offset: Math.min(10000, Math.max(0, int(offset, 0))),
  };
}

export const REJECTION_CODES = [
  'images_blurry',
  'images_unclear',
  'prices_off',
  'duplicate_or_fake',
  'self_referral',
  'listing_rules',
] as const;
export type RejectionCode = (typeof REJECTION_CODES)[number];

/** Keep in step with the web admin and mobile copy. */
export const REJECTION_LABELS: Record<RejectionCode, Record<BountyLocale, string>> = {
  images_blurry: { en: 'Images blurry', fr: 'Images floues' },
  images_unclear: { en: 'Images not clear or not showing the product', fr: 'Images peu claires ou ne montrant pas le produit' },
  prices_off: { en: 'Prices don’t seem right', fr: 'Les prix semblent incorrects' },
  duplicate_or_fake: { en: 'Looks like a duplicate or fake business', fr: 'Commerce en double ou fictif' },
  self_referral: { en: 'Self-referral or same owner', fr: 'Auto-parrainage ou même propriétaire' },
  listing_rules: { en: 'Items don’t meet listing rules', fr: 'Articles non conformes aux règles' },
};

const isRejectionCode = (v: string): v is RejectionCode => (REJECTION_CODES as readonly string[]).includes(v);

/** Known codes, once each, in a stable order. */
export const normalizeRejectionCodes = (codes?: readonly string[] | null): RejectionCode[] =>
  REJECTION_CODES.filter((c) => codes?.includes(c));

/** One readable line: the picked reasons, then the reviewer's note. */
export function rejectionText(codes: readonly string[] | null | undefined, note: string | null | undefined, locale: BountyLocale): string {
  const parts: string[] = (codes ?? []).filter(isRejectionCode).map((c) => REJECTION_LABELS[c][locale]);
  const extra = note?.trim();
  if (extra) parts.push(extra);
  return parts.join(locale === 'fr' ? '\u00a0; ' : '; ');
}

/** Reviews recorded before codes existed only have free text. */
export function rejectionOf(f: Pick<ReferralFacts, 'review_status' | 'review_reason' | 'review_codes' | 'review_note'>) {
  if (f.review_status !== 'rejected') return { rejectionCodes: [] as RejectionCode[], rejectionNote: null as string | null };
  const rejectionCodes = normalizeRejectionCodes(f.review_codes);
  const note = f.review_note?.trim() || (rejectionCodes.length ? null : f.review_reason?.trim() || null);
  return { rejectionCodes, rejectionNote: note };
}

export function rejectedCopy(business: string, codes: readonly string[], note: string | null, locale: BountyLocale): { title: string; body: string } {
  const why = rejectionText(codes, note, locale);
  return locale === 'fr'
    ? { title: 'Parrainage non validé', body: `Votre parrainage de ${business} n’a pas été validé. Motif\u00a0: ${why}` }
    : { title: 'Referral not approved', body: `Your referral of ${business} wasn’t approved. Reason: ${why}` };
}

export const REVIEW_ITEMS_PAGE = 20;

export function reviewItemsOffset(offset?: unknown): number {
  return historyPage(undefined, offset).offset;
}
