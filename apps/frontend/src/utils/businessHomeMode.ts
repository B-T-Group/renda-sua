import type { DashboardAggregates } from '../hooks/useDashboardAggregates';
import { normalizeBusinessFocus, type BusinessFocus } from './businessFocus';

export type BusinessHomeTrack = 'sell' | 'rent';

/** Ask once: only when the API says the focus was never confirmed (explicit null). */
export function needsBusinessFocusChoice(
  business: { main_interest_confirmed_at?: string | null } | null | undefined
): boolean {
  return !!business && business.main_interest_confirmed_at === null;
}

/** Existing businesses: Both when they already have items and rentals, else main_interest. */
export function preselectBusinessFocus(
  mainInterest: unknown,
  aggregates: Pick<DashboardAggregates, 'itemCount' | 'rentalItemCount'> | null | undefined
): BusinessFocus {
  if ((aggregates?.itemCount ?? 0) > 0 && (aggregates?.rentalItemCount ?? 0) > 0) return 'both';
  return normalizeBusinessFocus(mainInterest);
}

export function businessHomeTracks(focus: unknown): BusinessHomeTrack[] {
  const f = normalizeBusinessFocus(focus);
  if (f === 'sell_items') return ['sell'];
  if (f === 'rent_items') return ['rent'];
  return ['sell', 'rent'];
}

export function itemAttentionCounts(a: DashboardAggregates | null | undefined) {
  return {
    rejected: Math.max(0, (a?.rejectedItemCount ?? 0) - (a?.rejectedRentalCount ?? 0)),
    pending: Math.max(0, (a?.pendingItemCount ?? 0) - (a?.pendingRentalCount ?? 0)),
  };
}

export function rentalAttentionCounts(a: DashboardAggregates | null | undefined) {
  return { rejected: a?.rejectedRentalCount ?? 0, pending: a?.pendingRentalCount ?? 0 };
}

export type BusinessAttentionKind = 'setup' | 'verification' | 'catalog' | 'ai_ready' | 'actions' | 'health';

export interface BusinessAttentionItem {
  kind: BusinessAttentionKind;
  count: number;
  rejected?: number;
  pending?: number;
  /** Already-translated names of the top to-dos / tips (actions kind). */
  headlines?: string[];
}

/** Block 4: one item, most blocking first; the launch promo shows when this is empty. */
export function businessAttentionItems(input: {
  track: BusinessHomeTrack;
  setupMode: boolean;
  verificationBlocking: boolean;
  aggregates: DashboardAggregates | null | undefined;
  aiReadyCount: number;
  healthNeedsFix: boolean;
}): BusinessAttentionItem[] {
  const out: BusinessAttentionItem[] = [];
  if (input.setupMode) out.push({ kind: 'setup', count: 1 });
  if (input.verificationBlocking) out.push({ kind: 'verification', count: 1 });
  const c = input.track === 'rent' ? rentalAttentionCounts(input.aggregates) : itemAttentionCounts(input.aggregates);
  // Only declined listings need the merchant. Waiting for approval is a quiet
  // status line on Home (see pendingApprovalCount), not something to do.
  if (c.rejected > 0) {
    out.push({ kind: 'catalog', count: c.rejected, rejected: c.rejected });
  }
  if (!input.setupMode && input.aiReadyCount > 0) out.push({ kind: 'ai_ready', count: input.aiReadyCount });
  // To-dos and tips are not listed here: Home shows them once, in the shared
  // card built by todoAttentionFrom, below the Sell/Rent tabs.
  if (!input.setupMode && input.healthNeedsFix) out.push({ kind: 'health', count: 1 });
  return out;
}

/**
 * Where the catalog card on Home goes. When exactly one sale item is declined
 * the card opens that item (its page holds the reason and the recovery actions)
 * instead of a list of one; otherwise it opens the filtered list.
 */
export function catalogAttentionPath(input: {
  track: BusinessHomeTrack;
  rejected: number;
  rejectedItemId?: string | null;
}): string {
  if (input.track === 'sell' && input.rejected === 1 && input.rejectedItemId) {
    return `/business/items/${encodeURIComponent(input.rejectedItemId)}`;
  }
  const query = input.rejected > 0 ? '?moderation=rejected' : '';
  return input.track === 'rent' ? `/business/rentals/catalog${query}` : `/business/items${query}`;
}

export function isTrackEmpty(
  track: BusinessHomeTrack,
  aggregates: Pick<DashboardAggregates, 'itemCount' | 'rentalItemCount'> | null | undefined
): boolean {
  if (!aggregates) return false;
  return track === 'rent' ? (aggregates.rentalItemCount ?? 0) === 0 : (aggregates.itemCount ?? 0) === 0;
}

type StepsLike = {
  steps: Partial<Record<'agreement' | 'identity' | 'mobilePaymentPhone' | 'stripeConnect' | 'catalog', { complete: boolean } | undefined>>;
};

export function setupStepsLeft(status: StepsLike | null | undefined): number {
  if (!status) return 0;
  const s = status.steps;
  return [s.agreement, s.identity, s.mobilePaymentPhone, s.stripeConnect, s.catalog].filter(
    (step) => step != null && !step.complete
  ).length;
}

const SEEN_PREFIX = 'business_focus_tutorial_seen_v1';

export function businessTutorialKey(userId: string, track: BusinessHomeTrack): string {
  return `${SEEN_PREFIX}:${userId}:${track}`;
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function unseenBusinessTutorialTracks(userId: string, tracks: BusinessHomeTrack[]): BusinessHomeTrack[] {
  const store = storage();
  if (!store) return tracks;
  return tracks.filter((track) => store.getItem(businessTutorialKey(userId, track)) !== '1');
}

export function markBusinessTutorialSeen(userId: string, tracks: BusinessHomeTrack[]): void {
  const store = storage();
  if (!store) return;
  tracks.forEach((track) => store.setItem(businessTutorialKey(userId, track), '1'));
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

/** Build the Home "things need you" card from real to-do titles and an optional tip. */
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
