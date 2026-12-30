import type { DashboardAggregates } from '../hooks/useDashboardAggregates';

/**
 * Selling tips on business Home: a short, dismissible list of things a merchant
 * can do to help customers discover their store. Pure selection logic, shared in
 * spirit by mobile and web (the web copy lives in apps/frontend/src/utils).
 */
export type SellingTipId =
  | 'whatsapp'
  | 'qr_poster'
  | 'variety'
  | 'clear_photos'
  | 'reel'
  | 'profile'
  | 'respond_orders'
  | 'website';

/** Tips in the order they are offered. */
export const SELLING_TIP_ORDER: readonly SellingTipId[] = [
  'whatsapp',
  'qr_poster',
  'variety',
  'clear_photos',
  'reel',
  'profile',
  'respond_orders',
  'website',
];

/** "Add a variety of listings" hides once the catalog reaches this many approved items. */
export const SELLING_TIPS_VARIETY_TARGET = 10;

export type SellingTipsInput = {
  aggregates: DashboardAggregates | null | undefined;
  /** What the business does; rent-only businesses count rental listings. */
  mainInterest?: string | null;
  /** Optional website from the profile already loaded for Home; undefined = unknown. */
  websiteUrl?: string | null;
  /** Reels can be created on this platform and are enabled for this business. */
  reelsAvailable: boolean;
  dismissed: readonly string[];
};

export function sellingTipsStorageKey(businessId: string): string {
  return `business.sellingTips.dismissed.${businessId}`;
}

export function parseDismissedTips(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function approvedListings(a: DashboardAggregates, mainInterest?: string | null): number {
  if (mainInterest === 'rent_items') return a.approvedRentalCount ?? a.rentalItemCount ?? 0;
  return a.approvedItemCount ?? a.itemCount ?? 0;
}

/**
 * Tips still worth showing, in order. Contextual tips drop out when the dashboard
 * data already loaded for Home shows they are done. Nothing is shown until the
 * aggregates are known, so tips never flash in and out.
 */
export function selectSellingTips(input: SellingTipsInput): SellingTipId[] {
  const a = input.aggregates;
  if (!a) return [];
  if (a.tipsRemindersEnabled === false) return [];
  const dismissed = new Set(input.dismissed);
  const approved = approvedListings(a, input.mainInterest);
  const reels = a.reelCount ?? a.approvedReelCount ?? 0;
  const keep: Record<SellingTipId, boolean> = {
    whatsapp: true,
    qr_poster: true,
    variety: approved < SELLING_TIPS_VARIETY_TARGET,
    clear_photos: (a.itemCount ?? 0) + (a.rentalItemCount ?? 0) > 0,
    reel: input.reelsAvailable && reels === 0,
    profile: !(a.hasLogo === true && a.hasOperatingHours === true),
    respond_orders: true,
    website: !input.websiteUrl,
  };
  return SELLING_TIP_ORDER.filter((id) => keep[id] && !dismissed.has(id));
}
