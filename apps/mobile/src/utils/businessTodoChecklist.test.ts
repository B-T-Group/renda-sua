import { describe, expect, it } from 'vitest';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';
import type { DashboardAggregates } from '../types/business/dashboard';
import {
  showTodoProgress,
  daysUntil,
  pendingApprovalCount,
  promoIdentificationDays,
  resolveHomeCelebration,
  resolveTodoTips,
  resolveTodoVerificationStep,
  todoActionItems,
  todoProgress,
} from './businessTodoChecklist';

const agg = (over: Partial<DashboardAggregates> = {}): DashboardAggregates =>
  ({
    ordersTotal: 0,
    totalProductViews: 0,
    itemCount: 5,
    approvedItemCount: 5,
    rentalItemCount: 0,
    hasLogo: true,
    hasOperatingHours: true,
    ...over,
  }) as DashboardAggregates;

const status = (over: Record<string, unknown> = {}) =>
  ({
    can_accept_orders: true,
    lifecycle_status: 'active',
    nextAction: null,
    steps: {},
    ...over,
  }) as unknown as BusinessVerificationStatus;

const all = () => true;
const tipInput = (a: DashboardAggregates, over = {}) => ({
  aggregates: a,
  mainInterest: 'sell_items',
  aiTokens: 0,
  tipsRemindersEnabled: true,
  isNudgeEligible: all,
  ...over,
});

describe('todoActionItems', () => {
  it('drops what Home owns and keeps order alerts first', () => {
    const rows = todoActionItems(
      [
        { kind: 'item_rejected', count: 2, priority: 'normal' as const },
        { kind: 'cash_reconciliation', count: 1, priority: 'high' as const },
        { kind: 'failed_deliveries', count: 1, priority: 'high' as const },
        { kind: 'orders_pending', count: 3, priority: 'high' as const },
        { kind: 'order_alerts', count: 1, priority: 'critical' as const },
      ],
      { aiCoversCleanup: false }
    );
    expect(rows.map((r) => r.kind)).toEqual(['order_alerts', 'item_rejected']);
  });

  it('hides the photos-ready row while the cards cover it', () => {
    const items = [{ kind: 'ai_image_cleanup_ready', count: 1, priority: 'normal' as const }];
    expect(todoActionItems(items, { aiCoversCleanup: true })).toHaveLength(0);
    expect(todoActionItems(items, { aiCoversCleanup: false })).toHaveLength(1);
  });

  it('handles a missing list and zero counts', () => {
    expect(todoActionItems(undefined, { aiCoversCleanup: false })).toEqual([]);
    expect(
      todoActionItems([{ kind: 'item_rejected', count: 0 }], { aiCoversCleanup: false })
    ).toEqual([]);
  });
});

describe('resolveTodoVerificationStep', () => {
  const base = { showIdReview: false, showMmPhoneConfirm: false };
  it('is empty when the store is fine or suspended', () => {
    expect(resolveTodoVerificationStep({ ...base, status: status() })).toBeNull();
    expect(
      resolveTodoVerificationStep({
        ...base,
        status: status({ can_accept_orders: false, lifecycle_status: 'suspended' }),
      })
    ).toBeNull();
    expect(resolveTodoVerificationStep({ ...base, status: null })).toBeNull();
  });
  it('orders blockers: cannot accept, payouts, ID, phone', () => {
    expect(
      resolveTodoVerificationStep({ ...base, status: status({ can_accept_orders: false }) })
    ).toBe('cannot_accept_orders');
    expect(
      resolveTodoVerificationStep({
        ...base,
        status: status({ nextAction: 'setup_stripe_connect' }),
      })
    ).toBe('setup_stripe_connect');
    expect(
      resolveTodoVerificationStep({ ...base, showIdReview: true, showMmPhoneConfirm: true, status: status() })
    ).toBe('id_review');
    expect(
      resolveTodoVerificationStep({ ...base, showMmPhoneConfirm: true, status: status() })
    ).toBe('confirm_mm_phone');
  });
});

describe('promoIdentificationDays', () => {
  const promo = (over = {}) =>
    status({
      launchPromo: {
        status: 'claimed',
        ordersRemaining: 3,
        identificationWindowDays: 14,
        claimedAt: '2026-12-01T00:00:00Z',
        ...over,
      },
    });
  it('returns the window while claimed with orders left', () => {
    expect(promoIdentificationDays(promo())).toBe(14);
    expect(promoIdentificationDays(promo({ identificationWindowDays: null }))).toBe(30);
  });
  it('is null once confirmed, released or used up', () => {
    expect(promoIdentificationDays(promo({ status: 'confirmed' }))).toBeNull();
    expect(promoIdentificationDays(promo({ ordersRemaining: 0 }))).toBeNull();
    expect(promoIdentificationDays(status())).toBeNull();
  });
});

describe('todoProgress', () => {
  it('counts done steps and open rows', () => {
    expect(todoProgress([true, true, false], 2)).toEqual({ done: 2, total: 5, left: 3 });
  });
  it('is all done with nothing left', () => {
    expect(todoProgress([true, true, true], 0)).toEqual({ done: 3, total: 3, left: 0 });
  });
});

describe('resolveTodoTips', () => {
  it('is empty when tips are off or data is missing', () => {
    expect(resolveTodoTips(tipInput(agg(), { tipsRemindersEnabled: false }))).toEqual([]);
    expect(resolveTodoTips(tipInput(null as unknown as DashboardAggregates))).toEqual([]);
  });

  it('orders tips and caps them at three', () => {
    const tips = resolveTodoTips(
      tipInput(agg({ topViewedOutOfStockCount: 1, hasLogo: false, hasOperatingHours: false }))
    );
    expect(tips.map((t) => t.id)).toEqual(['restock_top_viewed', 'catalog_goal', 'share_store']);
  });

  it('leaves logo and opening hours to each location (no To-do tip)', () => {
    const ids = resolveTodoTips(tipInput(agg({ hasLogo: false, hasOperatingHours: false })), 10).map((t) => t.id);
    expect(ids).not.toContain('logo');
    expect(ids).not.toContain('hours');
  });

  it('carries catalog progress and stops at 10 live', () => {
    const [goal] = resolveTodoTips(tipInput(agg({ approvedItemCount: 5 })));
    expect(goal).toMatchObject({ id: 'catalog_goal', approved: 5, target: 10 });
    const ids = resolveTodoTips(
      tipInput(agg({ approvedItemCount: 10, itemCount: 10, totalProductViews: 50 }))
    ).map((t) => t.id);
    expect(ids).not.toContain('catalog_goal');
    expect(ids).not.toContain('share_store');
  });

  it('suggests sharing only when views are low and something is live', () => {
    expect(resolveTodoTips(tipInput(agg({ totalProductViews: 4 }))).map((t) => t.id)).toContain(
      'share_store'
    );
    expect(
      resolveTodoTips(tipInput(agg({ totalProductViews: 12 }))).map((t) => t.id)
    ).not.toContain('share_store');
    expect(
      resolveTodoTips(tipInput(agg({ approvedItemCount: 0, itemCount: 0 }))).map((t) => t.id)
    ).not.toContain('share_store');
  });

  it('skips tips that were dismissed', () => {
    const ids = resolveTodoTips(
      tipInput(agg(), { isNudgeEligible: (key: string) => key !== 'merchant-tip:share_store' })
    ).map((t) => t.id);
    expect(ids).not.toContain('share_store');
  });

  it('cross-sells the other track only for single-focus stores', () => {
    const a = agg({ rentalItemCount: 0, approvedItemCount: 12, itemCount: 12, totalProductViews: 99 });
    expect(resolveTodoTips(tipInput(a)).map((t) => t.id)).toContain('offer_rentals');
    expect(resolveTodoTips(tipInput(a, { mainInterest: 'both' })).map((t) => t.id)).not.toContain(
      'offer_rentals'
    );
    const rent = agg({
      itemCount: 0,
      approvedRentalCount: 12,
      rentalItemCount: 12,
      totalProductViews: 99,
    });
    expect(
      resolveTodoTips(tipInput(rent, { mainInterest: 'rent_items' })).map((t) => t.id)
    ).toContain('offer_sale_items');
  });

  it('picks the AI tip by tokens and the credits tip by expiry', () => {
    const a = agg({ itemsNeedingAiCleanupCount: 2, approvedItemCount: 12, itemCount: 12, totalProductViews: 99 });
    expect(resolveTodoTips(tipInput(a, { aiTokens: 3 })).map((t) => t.id)).toContain(
      'ai_photos_pending'
    );
    expect(resolveTodoTips(tipInput(a, { aiTokens: 0 })).map((t) => t.id)).toContain(
      'ai_tokens_empty'
    );
    expect(
      resolveTodoTips(tipInput(a, { creditsExpireInDays: 5 }), 10).map((t) => t.id)
    ).toContain('credits_expiring');
    expect(
      resolveTodoTips(tipInput(a, { creditsExpireInDays: 60 }), 10).map((t) => t.id)
    ).not.toContain('credits_expiring');
  });
});

describe('resolveHomeCelebration', () => {
  const input = (a: DashboardAggregates, over = {}) => ({
    aggregates: a,
    mainInterest: 'sell_items',
    tipsRemindersEnabled: true,
    isNudgeEligible: all,
    ...over,
  });
  it('shows one celebration at a time, first order first', () => {
    expect(
      resolveHomeCelebration(input(agg({ ordersTotal: 1, totalProductViews: 20, approvedItemCount: 10 })))
    ).toBe('first_order_congrats');
    expect(
      resolveHomeCelebration(input(agg({ totalProductViews: 20, approvedItemCount: 10 })))
    ).toBe('catalog_10_congrats');
    expect(resolveHomeCelebration(input(agg({ totalProductViews: 20 })))).toBe('views_10_congrats');
  });
  it('is quiet once seen or when tips are off', () => {
    expect(
      resolveHomeCelebration(input(agg({ ordersTotal: 2 }), { isNudgeEligible: () => false }))
    ).toBeNull();
    expect(
      resolveHomeCelebration(input(agg({ ordersTotal: 2 }), { tipsRemindersEnabled: false }))
    ).toBeNull();
  });
});

describe('pendingApprovalCount', () => {
  const a = agg({ pendingItemCount: 5, pendingRentalCount: 2 });
  it('splits sale and rental counts by focus', () => {
    expect(pendingApprovalCount(a, 'both')).toEqual({ sell: 3, rent: 2, total: 5 });
    expect(pendingApprovalCount(a, 'sell_items')).toEqual({ sell: 3, rent: 0, total: 3 });
    expect(pendingApprovalCount(a, 'rent_items')).toEqual({ sell: 0, rent: 2, total: 2 });
    expect(pendingApprovalCount(null, 'both').total).toBe(0);
  });
});

describe('daysUntil', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  it('rounds up to whole days', () => {
    expect(daysUntil('2026-12-09T00:00:00Z', now)).toBe(5);
    expect(daysUntil('2026-12-04T20:00:00Z', now)).toBe(1);
    expect(daysUntil('2026-12-03T00:00:00Z', now)).toBe(-1);
  });
  it('is null for missing or bad dates', () => {
    expect(daysUntil(null, now)).toBeNull();
    expect(daysUntil('nope', now)).toBeNull();
  });
});

describe('showTodoProgress', () => {
  it('hides the progress line when everything is done and there are no tips', () => {
    expect(showTodoProgress({ done: 3, total: 3, left: 0 }, 0)).toBe(false);
    expect(showTodoProgress({ done: 3, total: 3, left: 0 }, 1)).toBe(true);
    expect(showTodoProgress({ done: 2, total: 3, left: 1 }, 0)).toBe(true);
  });
});
