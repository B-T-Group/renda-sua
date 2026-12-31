/**
 * Choices made in the identity-last signup flow before the account is created.
 * Kept in localStorage (24 h TTL) alongside the server-side draft referenced by
 * `draftId`, so the flow survives OAuth redirects and browser restarts.
 */
export type BusinessActivity = 'store' | 'restaurant' | 'rentals';
export type PresignupRole = 'client' | 'business' | 'agent';
export type PresignupStage = 'role' | 'activities' | 'businessName' | 'storeAddress' | 'agentFocus' | 'account';
export type PresignupAgentFocus = 'delivery' | 'commercial' | 'both' | '';

export interface PresignupStoreLocation {
  street: string;
  city: string;
  region: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
}

export interface PresignupChoice {
  role: PresignupRole;
  activities: BusinessActivity[];
  businessName: string;
  referralCode: string;
  country?: string;
  storeLocation?: PresignupStoreLocation | null;
  agentFocus?: PresignupAgentFocus;
  acceptedTerms?: boolean;
  typedEmail?: string;
  draftId?: string;
  stage?: string;
  savedAt?: number;
}

const KEY = 'signupPresignup.v2';
const LEGACY_KEY = 'signupPresignup.v1';
export const PRESIGNUP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const ACTIVITY_ORDER: BusinessActivity[] = ['store', 'restaurant', 'rentals'];

export function normalizeActivities(raw: unknown): BusinessActivity[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const set = new Set<BusinessActivity>();
  for (const v of list) {
    const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
    if (s === 'store' || s === 'restaurant' || s === 'rentals') set.add(s);
  }
  return ACTIVITY_ORDER.filter((a) => set.has(a));
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY) ?? sessionStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
}

export function loadPresignup(): PresignupChoice | null {
  try {
    const raw = readRaw();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PresignupChoice>;
    if (
      parsed.role !== 'client' &&
      parsed.role !== 'business' &&
      parsed.role !== 'agent'
    ) {
      return null;
    }
    if (
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt > PRESIGNUP_TTL_MS
    ) {
      clearPresignup();
      return null;
    }
    return {
      role: parsed.role,
      activities: normalizeActivities(parsed.activities),
      businessName: typeof parsed.businessName === 'string' ? parsed.businessName : '',
      referralCode: typeof parsed.referralCode === 'string' ? parsed.referralCode : '',
      country: typeof parsed.country === 'string' ? parsed.country : undefined,
      storeLocation: parsed.storeLocation ?? null,
      agentFocus:
        parsed.agentFocus === 'delivery' ||
        parsed.agentFocus === 'commercial' ||
        parsed.agentFocus === 'both'
          ? parsed.agentFocus
          : '',
      acceptedTerms: Boolean(parsed.acceptedTerms),
      typedEmail: typeof parsed.typedEmail === 'string' ? parsed.typedEmail : undefined,
      draftId: typeof parsed.draftId === 'string' ? parsed.draftId : undefined,
      stage: typeof parsed.stage === 'string' ? parsed.stage : undefined,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function savePresignup(choice: PresignupChoice): void {
  try {
    const toSave: PresignupChoice = { ...choice, savedAt: Date.now() };
    localStorage.setItem(KEY, JSON.stringify(toSave));
    sessionStorage.removeItem(LEGACY_KEY);
  } catch {
    // private mode: choices simply are not remembered
  }
}

export function clearPresignup(): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(LEGACY_KEY);
  } catch {
    // ignore
  }
}

/** Canonical `/signup?intent=` value (and social intent) for a choice. */
export function intentForChoice(choice: Pick<PresignupChoice, 'role' | 'activities'>): string {
  if (choice.role === 'client') return 'client';
  if (choice.role === 'agent') return 'agent';
  const a = choice.activities;
  if (a.length === 1 && a[0] === 'restaurant') return 'business_restaurant';
  if (a.length === 1 && a[0] === 'rentals') return 'business_rent';
  return 'business_sell';
}

export function mainInterestForActivities(
  activities: BusinessActivity[]
): 'sell_items' | 'rent_items' | 'both' {
  const sells = activities.includes('store') || activities.includes('restaurant');
  const rents = activities.includes('rentals');
  if (sells && rents) return 'both';
  if (rents) return 'rent_items';
  return 'sell_items';
}

export function restaurantAnswerForActivities(
  activities: BusinessActivity[]
): boolean | null {
  if (!activities.length) return null;
  if (!activities.includes('restaurant')) return false;
  return activities.length === 1 ? true : null;
}

type DeepLink =
  | { kind: 'role'; role: PresignupRole; activities: BusinessActivity[] }
  | { kind: 'seller' }
  | null;

export function resolveDeepLink(raw: string | null): DeepLink {
  const v = (raw || '').trim().toLowerCase();
  if (!v) return null;
  if (v === 'client' || v === 'buy') return { kind: 'role', role: 'client', activities: [] };
  if (v === 'agent' || v === 'deliver') return { kind: 'role', role: 'agent', activities: [] };
  if (v === 'business_sell' || v === 'sell') return { kind: 'role', role: 'business', activities: ['store'] };
  if (v === 'business_restaurant' || v === 'restaurant') return { kind: 'role', role: 'business', activities: ['restaurant'] };
  if (v === 'business_rent' || v === 'rent') return { kind: 'role', role: 'business', activities: ['rentals'] };
  if (v === 'business') return { kind: 'seller' };
  return null;
}
