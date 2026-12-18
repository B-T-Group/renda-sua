import type { DashboardAggregates } from '../hooks/useDashboardAggregates';
import type { BusinessVerificationStatus } from '../hooks/useBusinessVerification';
import { CATALOG_TARGET, approvedForInterest } from './catalogHealth';
import { isOrderAlertsTodoCompleted } from './orderAlertsTodoStorage';

/**
 * To-do is a short checklist (things only the merchant can do) plus a few
 * dismissible tips. Everything about "what is happening now" lives on Home.
 */

/** Action kinds Home already owns (orders, cash and delivery exceptions). */
const HOME_OWNED_KINDS = new Set([
  'orders_pending',
  'orders_pending_payment',
  'cash_reconciliation',
  'failed_deliveries',
  'ai_image_cleanup_applied',
]);

/** Rows of the "needs you" list that belong on To-do. One row per kind, most urgent first. */
export function todoActionItems<T extends { kind?: string; count?: number }>(
  items: T[] | null | undefined,
  opts: { aiCoversCleanup: boolean }
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items ?? []) {
    const kind = item.kind ?? '';
    if (!kind || HOME_OWNED_KINDS.has(kind) || seen.has(kind)) continue;
    if (opts.aiCoversCleanup && kind === 'ai_image_cleanup_ready') continue;
    if (kind === 'order_alerts' && isOrderAlertsTodoCompleted()) continue;
    if ((item.count ?? 1) <= 0) continue;
    seen.add(kind);
    out.push(item);
  }
  return out;
}

export type TodoVerificationStep =
  | 'cannot_accept_orders'
  | 'setup_stripe_connect'
  | 'id_review'
  | 'confirm_mm_phone';

export function isStoreSuspended(
  status: Pick<BusinessVerificationStatus, 'lifecycle_status'> | null | undefined
): boolean {
  return status?.lifecycle_status === 'suspended';
}

/**
 * The one verification row. Suspension is not a task, so it returns null and the
 * suspended banner is shown instead.
 */
export function resolveTodoVerificationStep(input: {
  status: BusinessVerificationStatus | null | undefined;
  showIdReview: boolean;
  showMmPhoneConfirm: boolean;
}): TodoVerificationStep | null {
  const { status } = input;
  if (!status || isStoreSuspended(status)) return null;
  if (status.can_accept_orders !== true) return 'cannot_accept_orders';
  if (status.nextAction === 'setup_stripe_connect') return 'setup_stripe_connect';
  if (input.showIdReview) return 'id_review';
  if (input.showMmPhoneConfirm) return 'confirm_mm_phone';
  return null;
}

/** Whether the business has any listing for what it does (sell, rent, or both). */
export function hasAnyItemForFocus(
  aggregates: Pick<DashboardAggregates, 'itemCount' | 'rentalItemCount'> | null | undefined,
  mainInterest: string
): boolean {
  const items = aggregates?.itemCount ?? 0;
  const rentals = aggregates?.rentalItemCount ?? 0;
  if (mainInterest === 'both') return items + rentals > 0;
  return mainInterest === 'rent_items' ? rentals > 0 : items > 0;
}

/** Mobile Money merchants: ID still in review, or locations with items still need a verified phone. */
export function mobileMoneyBlockers(status: BusinessVerificationStatus | null | undefined): {
  showIdReview: boolean;
  showMmPhoneConfirm: boolean;
} {
  if (!status || status.paymentRail !== 'mobile_money') return { showIdReview: false, showMmPhoneConfirm: false };
  const identity = status.steps.identity;
  const phone = status.steps.mobilePaymentPhone;
  return {
    showIdReview: !!identity && identity.status !== 'approved' && identity.status !== 'missing',
    showMmPhoneConfirm:
      status.can_accept_orders === true &&
      (phone?.locationsWithItemsNeedingPhone ?? phone?.locationCountNeedingPhone ?? 0) > 0,
  };
}

/** Promo claimed but identification not finished: a time-limited to-do. */
export function promoIdentificationDays(
  status: BusinessVerificationStatus | null | undefined
): number | null {
  const promo = status?.launchPromo;
  if (!promo || promo.status !== 'claimed' || promo.ordersRemaining <= 0) return null;
  return promo.identificationWindowDays ?? 30;
}

export type TodoProgress = { done: number; total: number; left: number };

/** `stepsDone` has one boolean per fixed step; open rows are not done yet. */
export function todoProgress(stepsDone: boolean[], openRows: number): TodoProgress {
  const done = stepsDone.filter(Boolean).length;
  const left = stepsDone.length - done + openRows;
  return { done, total: done + left, left };
}

/** The progress line is noise once everything is done: the empty state says so. */
export function showTodoProgress(progress: TodoProgress, tipCount: number): boolean {
  return progress.left > 0 || tipCount > 0;
}

export type TodoTipId =
  | 'restock_top_viewed'
  | 'catalog_goal'
  | 'share_store'
  | 'offer_rentals'
  | 'offer_sale_items'
  | 'ai_photos_pending'
  | 'ai_tokens_empty'
  | 'credits_expiring';

export type ResolvedTodoTip = {
  id: TodoTipId;
  /** catalog_goal progress. */
  approved?: number;
  target?: number;
};

export type TodoTipInput = {
  aggregates: DashboardAggregates | null | undefined;
  mainInterest: 'sell_items' | 'rent_items' | 'both' | string;
  aiTokens: number;
  tipsRemindersEnabled: boolean;
  /** Days until the nearest store credit expires, if the merchant has credits. */
  creditsExpireInDays?: number | null;
  /** Tips this surface cannot act on (the web has no AI token or credits shortcut). */
  skip?: TodoTipId[];
  isNudgeEligible: (nudgeKey: string) => boolean;
};

export const CREDITS_EXPIRY_TIP_DAYS = 14;
export const SHARE_TIP_VIEWS_BELOW = 10;
export const MAX_TODO_TIPS = 3;

export function todoTipNudgeKey(id: TodoTipId): string {
  return `merchant-tip:${id}`;
}

/** Up to `max` tips, most useful first. Respects the tips and reminders setting. */
export function resolveTodoTips(
  input: TodoTipInput,
  max: number = MAX_TODO_TIPS
): ResolvedTodoTip[] {
  const a = input.aggregates;
  if (!input.tipsRemindersEnabled || !a) return [];
  const approved = approvedForInterest(a, input.mainInterest);
  const eligible = (id: TodoTipId) =>
    !input.skip?.includes(id) && input.isNudgeEligible(todoTipNudgeKey(id));
  const needsCleanup = (a.itemsNeedingAiCleanupCount ?? 0) > 0;
  const sellOnly = input.mainInterest !== 'rent_items' && input.mainInterest !== 'both';
  const rentOnly = input.mainInterest === 'rent_items';

  const candidates: Array<[ResolvedTodoTip, boolean]> = [
    [
      { id: 'restock_top_viewed' },
      (a.topViewedOutOfStockCount ?? 0) > 0 && eligible('restock_top_viewed'),
    ],
    [
      // The first listing is a checklist step, so this tip starts after it.
      { id: 'catalog_goal', approved, target: CATALOG_TARGET },
      approved >= 1 && approved < CATALOG_TARGET && eligible('catalog_goal'),
    ],
    [
      { id: 'share_store' },
      approved >= 1 &&
        (a.totalProductViews ?? 0) < SHARE_TIP_VIEWS_BELOW &&
        eligible('share_store'),
    ],
    [
      { id: 'offer_rentals' },
      sellOnly && approved >= 1 && (a.rentalItemCount ?? 0) === 0 && eligible('offer_rentals'),
    ],
    [
      { id: 'offer_sale_items' },
      rentOnly && approved >= 1 && (a.itemCount ?? 0) === 0 && eligible('offer_sale_items'),
    ],
    [
      { id: 'ai_photos_pending' },
      needsCleanup && input.aiTokens > 0 && eligible('ai_photos_pending'),
    ],
    [
      { id: 'ai_tokens_empty' },
      needsCleanup && input.aiTokens === 0 && eligible('ai_tokens_empty'),
    ],
    [
      { id: 'credits_expiring' },
      input.creditsExpireInDays != null &&
        input.creditsExpireInDays >= 0 &&
        input.creditsExpireInDays <= CREDITS_EXPIRY_TIP_DAYS &&
        eligible('credits_expiring'),
    ],
  ];

  const out: ResolvedTodoTip[] = [];
  for (const [tip, ok] of candidates) {
    if (ok) out.push(tip);
    if (out.length >= max) break;
  }
  return out;
}

export type HomeCelebrationId =
  | 'first_order_congrats'
  | 'catalog_10_congrats'
  | 'views_10_congrats';

/** One celebration at a time, only while its moment has not been seen yet. */
export function resolveHomeCelebration(input: {
  aggregates: DashboardAggregates | null | undefined;
  mainInterest: string;
  tipsRemindersEnabled: boolean;
  isNudgeEligible: (nudgeKey: string) => boolean;
}): HomeCelebrationId | null {
  const a = input.aggregates;
  if (!input.tipsRemindersEnabled || !a) return null;
  const approved = approvedForInterest(a, input.mainInterest);
  const ok = (id: HomeCelebrationId) => input.isNudgeEligible(`merchant-tip:${id}`);
  if ((a.ordersTotal ?? 0) >= 1 && ok('first_order_congrats')) return 'first_order_congrats';
  if (approved >= CATALOG_TARGET && ok('catalog_10_congrats')) return 'catalog_10_congrats';
  if ((a.totalProductViews ?? 0) >= 10 && ok('views_10_congrats')) return 'views_10_congrats';
  return null;
}

/** Listings waiting for admin approval: a quiet status, not something to do. */
export function pendingApprovalCount(
  aggregates: DashboardAggregates | null | undefined,
  focus: 'sell_items' | 'rent_items' | 'both' | string
): { sell: number; rent: number; total: number } {
  const rent = Math.max(0, aggregates?.pendingRentalCount ?? 0);
  const sell = Math.max(0, (aggregates?.pendingItemCount ?? 0) - rent);
  const sellCount = focus === 'rent_items' ? 0 : sell;
  const rentCount = focus === 'sell_items' ? 0 : rent;
  return { sell: sellCount, rent: rentCount, total: sellCount + rentCount };
}

/** Whole days from `now` to an ISO date; null when missing or invalid. */
export function daysUntil(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - now) / 86_400_000);
}

// —— Tip memory (web keeps it per user in localStorage) ——

export type TipRecord = { dismissedAt?: string; dismissCount?: number; converted?: boolean };
export type TipState = Record<string, TipRecord>;

/** Same rules as the mobile app: 30 days of quiet after a dismissal, gone after two. */
export const TIP_COOLDOWN_DAYS = 30;
export const TIP_PERMANENT_DISMISS_AFTER = 2;

export function isTipEligible(state: TipState, nudgeKey: string, now: number = Date.now()): boolean {
  const rec = state[nudgeKey];
  if (!rec) return true;
  if (rec.converted) return false;
  if ((rec.dismissCount ?? 0) >= TIP_PERMANENT_DISMISS_AFTER) return false;
  if (rec.dismissedAt) {
    const days = (now - new Date(rec.dismissedAt).getTime()) / 86_400_000;
    if (days < TIP_COOLDOWN_DAYS) return false;
  }
  return true;
}

export function withTipDismissed(state: TipState, nudgeKey: string, now: number = Date.now()): TipState {
  const prev = state[nudgeKey] ?? {};
  return {
    ...state,
    [nudgeKey]: { ...prev, dismissedAt: new Date(now).toISOString(), dismissCount: (prev.dismissCount ?? 0) + 1 },
  };
}

export function withTipConverted(state: TipState, nudgeKey: string): TipState {
  return { ...state, [nudgeKey]: { ...(state[nudgeKey] ?? {}), converted: true } };
}

export function tipStateStorageKey(userId: string): string {
  return `business_todo_tips_v1:${userId}`;
}

export function loadTipState(userId: string | undefined): TipState {
  if (!userId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(tipStateStorageKey(userId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as TipState) : {};
  } catch {
    return {};
  }
}

export function saveTipState(userId: string | undefined, state: TipState): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(tipStateStorageKey(userId), JSON.stringify(state));
  } catch {
    // Storage can be full or blocked; tips simply come back next time.
  }
}
