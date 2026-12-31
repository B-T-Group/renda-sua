import {
  normalizeBusinessFocus,
  type BusinessFocus,
} from '../types/businessFocus';
import type { DashboardAggregates } from '../types/business/dashboard';

/** Derive Home focus from the activities chosen during business onboarding. */
export function mainInterestFromOnboardingActivities(
  activities: readonly string[]
): BusinessFocus {
  const rents = activities.includes('rentals');
  const sells = activities.includes('store') || activities.includes('restaurant');
  if (rents && sells) return 'both';
  if (rents) return 'rent_items';
  return 'sell_items';
}

export type BusinessHomeTrack = 'sell' | 'rent';
export type BusinessTutorialTrack = BusinessHomeTrack;

/**
 * Ask "What does your business do?" only when the API says the focus was
 * never confirmed (explicit null). A missing field (older API) never asks.
 */
export function needsBusinessFocusChoice(
  business: { main_interest_confirmed_at?: string | null } | null | undefined
): boolean {
  return !!business && business.main_interest_confirmed_at === null;
}

/**
 * Pre-selected answer for existing businesses: Both when they already have
 * items and rentals, otherwise their current main_interest.
 */
export function preselectBusinessFocus(
  mainInterest: unknown,
  aggregates: Pick<DashboardAggregates, 'itemCount' | 'rentalItemCount'> | null | undefined
): BusinessFocus {
  if ((aggregates?.itemCount ?? 0) > 0 && (aggregates?.rentalItemCount ?? 0) > 0) {
    return 'both';
  }
  return normalizeBusinessFocus(mainInterest);
}

/** Tutorial tracks after a pick: Both walks through selling, then renting. */
export function businessTutorialTracksFor(
  focus: BusinessFocus
): BusinessTutorialTrack[] {
  if (focus === 'sell_items') return ['sell'];
  if (focus === 'rent_items') return ['rent'];
  return ['sell', 'rent'];
}

/** Tracks Home shows; Both gets two tabs. */
export function businessHomeTracks(focus: unknown): BusinessHomeTrack[] {
  return businessTutorialTracksFor(normalizeBusinessFocus(focus));
}

export type BusinessTabId = 'home' | 'orders' | 'requests' | 'catalog' | 'locations' | 'menu';

export interface BusinessTabSpec {
  id: BusinessTabId;
  labelKey: string;
  labelDefault: string;
}

/**
 * Five tabs for every focus; Locations sits just before Menu.
 * Sell: Home, Orders, Items, Locations, Menu. Rent: Home, Requests, Rentals, Locations, Menu.
 * Both: Home, Orders, Catalog, Locations, Menu.
 */
export function businessTabsFor(focus: unknown): BusinessTabSpec[] {
  const f = normalizeBusinessFocus(focus);
  const home: BusinessTabSpec = { id: 'home', labelKey: 'business.tabs.dashboard', labelDefault: 'Home' };
  const menu: BusinessTabSpec = { id: 'menu', labelKey: 'business.tabs.menu', labelDefault: 'Menu' };
  const locations: BusinessTabSpec = {
    id: 'locations',
    labelKey: 'business.tabs.locations',
    labelDefault: 'Locations',
  };
  if (f === 'rent_items') {
    return [
      home,
      { id: 'requests', labelKey: 'business.tabs.requests', labelDefault: 'Requests' },
      { id: 'catalog', labelKey: 'business.tabs.rentals', labelDefault: 'Rentals' },
      locations,
      menu,
    ];
  }
  return [
    home,
    { id: 'orders', labelKey: 'business.tabs.orders', labelDefault: 'Orders' },
    f === 'both'
      ? { id: 'catalog', labelKey: 'business.tabs.catalog', labelDefault: 'Catalog' }
      : { id: 'catalog', labelKey: 'business.tabs.items', labelDefault: 'Items' },
    locations,
    menu,
  ];
}

/** Sale-item moderation counts (the API totals include rentals). */
export function itemAttentionCounts(a: DashboardAggregates | null | undefined): {
  rejected: number;
  pending: number;
} {
  return {
    rejected: Math.max(0, (a?.rejectedItemCount ?? 0) - (a?.rejectedRentalCount ?? 0)),
    pending: Math.max(0, (a?.pendingItemCount ?? 0) - (a?.pendingRentalCount ?? 0)),
  };
}

export function rentalAttentionCounts(a: DashboardAggregates | null | undefined): {
  rejected: number;
  pending: number;
} {
  return {
    rejected: a?.rejectedRentalCount ?? 0,
    pending: a?.pendingRentalCount ?? 0,
  };
}

export type BusinessAttentionKind =
  | 'setup'
  | 'verification'
  | 'catalog'
  | 'ai_ready'
  | 'actions'
  | 'health';

export interface BusinessAttentionInput {
  track: BusinessHomeTrack;
  setupMode: boolean;
  /** Suspended, or Stripe/payout setup is stopping orders. */
  verificationBlocking: boolean;
  aggregates: DashboardAggregates | null | undefined;
  aiReadyCount: number;
  /** Catalog health needs a fix (restock, first item). */
  healthNeedsFix: boolean;
}

export interface BusinessAttentionItem {
  kind: BusinessAttentionKind;
  count: number;
  rejected?: number;
  pending?: number;
  /** Already-translated names of the top to-dos / tips (actions kind). */
  headlines?: string[];
}

/**
 * Block 4 (per Sell/Rent tab): one item at a time, most blocking first. The rest stays one tap
 * away on the To-do screen; the launch promo shows only when nothing else does.
 */
export function businessAttentionItems(
  input: BusinessAttentionInput
): BusinessAttentionItem[] {
  const out: BusinessAttentionItem[] = [];
  if (input.setupMode) out.push({ kind: 'setup', count: 1 });
  if (input.verificationBlocking) out.push({ kind: 'verification', count: 1 });
  const counts =
    input.track === 'rent'
      ? rentalAttentionCounts(input.aggregates)
      : itemAttentionCounts(input.aggregates);
  // Only declined listings need the merchant. Waiting for approval is a quiet
  // status line on Home (see pendingApprovalCount), not something to do.
  if (counts.rejected > 0) {
    out.push({ kind: 'catalog', count: counts.rejected, rejected: counts.rejected });
  }
  if (!input.setupMode && input.aiReadyCount > 0) {
    out.push({ kind: 'ai_ready', count: input.aiReadyCount });
  }
  // To-dos and tips are not listed here: Home shows them once, in the shared
  // card built by todoAttentionFrom, below the Sell/Rent tabs.
  if (!input.setupMode && input.healthNeedsFix) out.push({ kind: 'health', count: 1 });
  return out;
}

export type CatalogAttentionTarget =
  | { screen: 'BusinessItemDetail'; params: { itemId: string } }
  | {
      screen: 'BusinessRentalsStudio';
      params: { tab: 'catalog'; moderationStatus: 'rejected' | 'proposal_pending' };
    }
  | {
      screen: 'BusinessItemsList';
      params: { moderationStatus: 'rejected' | 'proposal_pending' };
    };

/**
 * Where the catalog card on Home goes. When exactly one sale item is declined
 * the card opens that item (its page holds the reason and the recovery actions)
 * instead of a list of one; otherwise it opens the filtered list.
 */
export function catalogAttentionTarget(input: {
  track: BusinessHomeTrack;
  rejected: number;
  rejectedItemId?: string | null;
}): CatalogAttentionTarget {
  if (input.track === 'sell' && input.rejected === 1 && input.rejectedItemId) {
    return { screen: 'BusinessItemDetail', params: { itemId: input.rejectedItemId } };
  }
  const moderationStatus = input.rejected > 0 ? 'rejected' : 'proposal_pending';
  return input.track === 'rent'
    ? { screen: 'BusinessRentalsStudio', params: { tab: 'catalog', moderationStatus } }
    : { screen: 'BusinessItemsList', params: { moderationStatus } };
}

/** Empty Home: nothing in the catalog for this track yet. */
export function isTrackEmpty(
  track: BusinessHomeTrack,
  aggregates: DashboardAggregates | null | undefined
): boolean {
  if (!aggregates) return false;
  return track === 'rent'
    ? (aggregates.rentalItemCount ?? 0) === 0
    : (aggregates.itemCount ?? 0) === 0;
}

export type AdminGroupId = 'people' | 'operations' | 'moderation' | 'catalog' | 'finance' | 'platform';

export const ADMIN_GROUPS: Array<{ id: AdminGroupId; titleKey: string; titleDefault: string }> = [
  { id: 'people', titleKey: 'business.adminHub.groups.people', titleDefault: 'People & businesses' },
  { id: 'operations', titleKey: 'business.adminHub.groups.operations', titleDefault: 'Operations' },
  { id: 'moderation', titleKey: 'business.adminHub.groups.moderation', titleDefault: 'Moderation' },
  { id: 'catalog', titleKey: 'business.adminHub.groups.catalog', titleDefault: 'Catalog' },
  { id: 'finance', titleKey: 'business.adminHub.groups.finance', titleDefault: 'Finance' },
  { id: 'platform', titleKey: 'business.adminHub.groups.platform', titleDefault: 'Platform' },
];

/** Case- and accent-insensitive match on the tile title (as shown) and its id. */
export function filterAdminTiles<T extends { id: string; title: string }>(
  tiles: T[],
  query: string
): T[] {
  const q = fold(query);
  if (!q) return tiles;
  return tiles.filter((tile) => fold(tile.title).includes(q) || fold(tile.id).includes(q));
}

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

type SetupStatusLike = {
  steps: Partial<Record<'agreement' | 'identity' | 'mobilePaymentPhone' | 'stripeConnect' | 'catalog', { complete: boolean } | undefined>>;
};

/** Setup steps the merchant still has to finish (agreement, payouts, ID, catalog). */
export function setupStepsLeft(status: SetupStatusLike | null | undefined): number {
  if (!status) return 0;
  const s = status.steps;
  return [s.agreement, s.identity, s.mobilePaymentPhone, s.stripeConnect, s.catalog].filter(
    (step) => step != null && !step.complete
  ).length;
}

export type BusinessExceptionKind = 'cash' | 'failedDeliveries' | 'failedPickups';

/** Exception cards (and their section header) only when the count is above 0. */
export function exceptionKindsToShow(counts: {
  cash?: number | null;
  failedDeliveries?: number | null;
  failedPickups?: number | null;
}): BusinessExceptionKind[] {
  const out: BusinessExceptionKind[] = [];
  if ((counts.cash ?? 0) > 0) out.push('cash');
  if ((counts.failedDeliveries ?? 0) > 0) out.push('failedDeliveries');
  if ((counts.failedPickups ?? 0) > 0) out.push('failedPickups');
  return out;
}

/**
 * Build the Home "things need you" card from real to-do titles and an optional tip.
 * Count is to-dos + the tip (when present).
 */
export function todoAttentionFrom(
  actions: Array<{ title?: string | null; count?: number | null }>,
  tipTitle?: string | null
): BusinessAttentionItem | null {
  const headlines: string[] = [];
  let count = 0;
  for (const action of actions) {
    const title = (action.title ?? '').trim();
    const n = action.count ?? 0;
    if (!title && n <= 0) continue;
    count += n > 0 ? n : 1;
    if (title) headlines.push(title);
  }
  const tip = (tipTitle ?? '').trim();
  if (tip) {
    count += 1;
    headlines.push(tip);
  }
  if (count === 0) return null;
  return { kind: 'actions', count, headlines };
}
