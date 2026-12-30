/**
 * Choices made in the pre-signup flow (role, seller activities, business name,
 * referral code) before the account method is chosen. Kept in sessionStorage so
 * the email/phone wizard and the Google/Apple return page can reuse them.
 */
export type BusinessActivity = 'store' | 'restaurant' | 'rentals';
export type PresignupRole = 'client' | 'business' | 'agent';

export interface PresignupChoice {
  role: PresignupRole;
  activities: BusinessActivity[];
  businessName: string;
  referralCode: string;
}

const KEY = 'signupPresignup.v1';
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

export function loadPresignup(): PresignupChoice | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PresignupChoice>;
    if (parsed.role !== 'client' && parsed.role !== 'business' && parsed.role !== 'agent') {
      return null;
    }
    return {
      role: parsed.role,
      activities: normalizeActivities(parsed.activities),
      businessName: typeof parsed.businessName === 'string' ? parsed.businessName : '',
      referralCode: typeof parsed.referralCode === 'string' ? parsed.referralCode : '',
    };
  } catch {
    return null;
  }
}

export function savePresignup(choice: PresignupChoice): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(choice));
  } catch {
    // private mode: choices simply are not remembered
  }
}

export function clearPresignup(): void {
  try {
    sessionStorage.removeItem(KEY);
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

/**
 * Restaurant answer implied by the activities, or null when it must still be
 * asked: restaurant picked together with store and/or rentals (the flag is per
 * location and drives commission).
 */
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

/** Resolves `/signup?intent=`, including the short aliases. */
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
