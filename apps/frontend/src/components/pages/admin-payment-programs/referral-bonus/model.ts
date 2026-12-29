import type { CopyKey, Lang } from './copy';

export type Persona = 'agent' | 'business';
export const PERSONAS: Persona[] = ['agent', 'business'];
export const COPY_FIELDS = [
  'pushTitleEn', 'pushBodyEn', 'pushTitleFr', 'pushBodyFr',
  'businessPushTitleEn', 'businessPushBodyEn', 'businessPushTitleFr', 'businessPushBodyFr',
] as const;
export type CopyField = (typeof COPY_FIELDS)[number];
export type PushCopy = Record<CopyField, string>;

export const copyField = (p: Persona, part: 'Title' | 'Body', lang: Lang) =>
  ((p === 'agent' ? 'push' : 'businessPush') + part + (lang === 'fr' ? 'Fr' : 'En')) as CopyField;

export interface Market { code: string; name: string; currency: string; timezone: string }
export interface Setup { markets: Market[]; defaults: PushCopy }
export interface Audience { agents: number; businesses: number; total: number }

export interface Campaign extends PushCopy {
  id: string;
  name: string;
  countryCode: string;
  timezone: string;
  currency: string;
  personas: Persona[];
  amount: number;
  budget: number;
  committed: number;
  minItems: number;
  maxPerReferrer: number | null;
  requiresAdminReview: boolean;
  whatsappEnabled: boolean;
  startsAt: string;
  endsAt: string;
  status: 'draft' | 'launched' | 'ended';
  state: 'draft' | 'scheduled' | 'live' | 'ended';
  endReason: 'expired' | 'budget_exhausted' | 'stopped' | null;
}

export interface Referral {
  businessId: string;
  businessName: string;
  signedUpAt: string;
  stage: 'contract_id' | 'items' | 'review' | 'qualified' | 'ineligible';
  reason: string | null;
  rejectionReason: string | null;
  contractSigned: boolean;
  idUploaded: boolean;
  idApproved: boolean;
  approvedItems: number;
  payoutStatus: 'processing' | 'paid' | 'wallet' | null;
  referrerName: string;
  referrerPersona: Persona;
  reviewStatus: string | null;
  payoutNote: string | null;
}

export interface Detail {
  campaign: Campaign;
  referrals: Referral[];
  notifications: { total: number; pushSent: number; whatsappSent: number; whatsappFailed: number } | null;
}

export interface Form extends PushCopy {
  name: string;
  countryCode: string;
  personas: Persona[];
  amount: string;
  budget: string;
  minItems: string;
  cap: string;
  requiresAdminReview: boolean;
  whatsappEnabled: boolean;
  startsAt: string;
  endsAt: string;
}

export function money(n: number, currency: string, lang: Lang): string {
  const v = new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: 0 }).format(n || 0);
  return v.replace(/\u202f/g, '\u00a0') + '\u00a0' + (currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency);
}

export function longDate(iso: string, tz: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(new Date(iso));
}

export function dateTime(iso: string, tz: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(iso));
}

/** datetime-local value in the market's time zone. */
export function toZoned(iso: string | number, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return g('year') + '-' + g('month') + '-' + g('day') + 'T' + g('hour') + ':' + g('minute');
}

export function fromZoned(local: string, tz: string): string | null {
  const wall = Date.parse(local + ':00Z');
  if (!Number.isFinite(wall)) return null;
  let at = wall;
  for (let i = 0; i < 2; i++) at += wall - Date.parse(toZoned(at, tz) + ':00Z');
  return new Date(at).toISOString();
}

const pickCopy = (src: PushCopy) => Object.fromEntries(COPY_FIELDS.map((k) => [k, src[k] ?? ''])) as PushCopy;

export function newForm(setup: Setup, now = Date.now()): Form {
  const m = setup.markets[0];
  return {
    ...pickCopy(setup.defaults),
    name: '', countryCode: m.code, personas: ['agent', 'business'],
    amount: '5000', budget: '500000', minItems: '5', cap: '5',
    requiresAdminReview: true, whatsappEnabled: true,
    startsAt: toZoned(now, m.timezone),
    endsAt: toZoned(now + 30 * 86400000, m.timezone).slice(0, 10) + 'T23:59',
  };
}

export function formFrom(c: Campaign): Form {
  return {
    ...pickCopy(c),
    name: c.name, countryCode: c.countryCode, personas: c.personas,
    amount: String(c.amount), budget: String(c.budget), minItems: String(c.minItems),
    cap: c.maxPerReferrer ? String(c.maxPerReferrer) : '',
    requiresAdminReview: c.requiresAdminReview, whatsappEnabled: c.whatsappEnabled,
    startsAt: toZoned(c.startsAt, c.timezone), endsAt: toZoned(c.endsAt, c.timezone),
  };
}

const whole = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;

export function setupError(f: Form, tz: string, now = Date.now()): CopyKey | null {
  if (!f.name.trim()) return 'v_name';
  if (!f.personas.length) return 'v_audience';
  if (!whole(f.amount, 1, 1000000)) return 'v_amount';
  const s = fromZoned(f.startsAt, tz);
  const e = fromZoned(f.endsAt, tz);
  if (!s || !e || Date.parse(e) <= Date.parse(s) || Date.parse(e) <= now) return 'v_dates';
  if (!whole(f.budget, Number(f.amount), 100000000)) return 'v_budget';
  if (f.cap.trim() && !whole(f.cap, 1, 1000)) return 'v_cap';
  if (!whole(f.minItems, 1, 100)) return 'v_items';
  return null;
}

const fieldsFor = (p: Persona) => COPY_FIELDS.filter((k) => (p === 'business') === k.startsWith('business'));

export function copyError(f: Form): CopyKey | null {
  for (const k of f.personas.flatMap(fieldsFor)) {
    if (!f[k].trim()) return 'v_copy';
    const keys = [...f[k].matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]);
    if (keys.some((x) => x !== 'amount' && x !== 'deadline')) return 'v_placeholder';
  }
  return null;
}

export function toInput(f: Form, tz: string, defaults: PushCopy) {
  const copy = pickCopy(f);
  // The API stores both sets; an untargeted audience keeps the defaults.
  for (const p of PERSONAS) if (!f.personas.includes(p)) for (const k of fieldsFor(p)) copy[k] = defaults[k];
  return {
    ...copy,
    name: f.name.trim(), countryCode: f.countryCode, personas: f.personas,
    bountyAmount: Number(f.amount), budgetAmount: Number(f.budget), minItems: Number(f.minItems),
    maxBountiesPerReferrer: f.cap.trim() ? Number(f.cap) : null,
    requiresAdminReview: f.requiresAdminReview, whatsappEnabled: f.whatsappEnabled,
    startsAt: fromZoned(f.startsAt, tz), endsAt: fromZoned(f.endsAt, tz),
  };
}

export const fillCopy = (text: string, amount: string, deadline: string) =>
  text.replace(/\{\{\s*(amount|deadline)\s*\}\}/g, (_a, k: string) => (k === 'amount' ? amount : deadline));

export const capacity = (budget: number, amount: number) => (amount > 0 && budget > 0 ? Math.floor(budget / amount) : 0);

export const reachOf = (a: Audience | null, personas: Persona[]) =>
  a ? (personas.includes('agent') ? a.agents : 0) + (personas.includes('business') ? a.businesses : 0) : null;

export const canApprove = (c: Campaign, r: Referral) =>
  c.state === 'live' && c.requiresAdminReview && r.stage === 'review' && r.idApproved && r.reviewStatus !== 'approved';

export const canReject = (c: Campaign, r: Referral) =>
  c.state === 'live' && !r.payoutStatus && r.stage !== 'ineligible';

export function errorText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { message?: string | string[] } }; message?: string };
  const m = err?.response?.data?.message;
  return (Array.isArray(m) ? m.join(', ') : m) || err?.message || fallback;
}
