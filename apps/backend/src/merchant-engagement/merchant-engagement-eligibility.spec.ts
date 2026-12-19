import {
  approvedForInterest,
  resolveEngagementPushId,
} from './merchant-engagement-eligibility';
import type { MerchantEngagementCandidate } from './merchant-engagement.types';

function base(
  overrides: Partial<MerchantEngagementCandidate> = {}
): MerchantEngagementCandidate {
  return {
    businessId: 'b1',
    userId: 'u1',
    email: 'a@b.com',
    preferredLanguage: 'en',
    businessName: 'Shop',
    mainInterest: 'sell_items',
    aiTokens: 5,
    tipsRemindersEnabled: true,
    canAcceptOrders: true,
    lifecycleStatus: 'active',
    hasExpoPush: true,
    approvedItemCount: 2,
    approvedRentalCount: 0,
    pendingItemCount: 0,
    rejectedItemCount: 0,
    hasLogo: true,
    hasOperatingHours: true,
    lastCatalogItemAt: new Date(Date.now() - 10 * 86400000).toISOString(),
    itemsNeedingAiCleanupCount: 0,
    topViewedOutOfStockCount: 0,
    totalProductViews: 0,
    ordersTotal: 0,
    liveSince: new Date(Date.now() - 20 * 86400000).toISOString(),
    approvedReelCount: 0,
    reelsEnabledAllowlist: false,
    ...overrides,
  };
}

describe('merchant-engagement-eligibility', () => {
  const now = new Date();

  it('approvedForInterest uses rentals for rent_items', () => {
    expect(
      approvedForInterest(base({ mainInterest: 'rent_items', approvedRentalCount: 4 }))
    ).toBe(4);
  });

  it('approvedForInterest counts items and rentals for both', () => {
    expect(
      approvedForInterest(
        base({
          mainInterest: 'both',
          approvedItemCount: 6,
          approvedRentalCount: 4,
        })
      )
    ).toBe(10);
  });

  it('approvedForInterest uses items for sell_items', () => {
    expect(
      approvedForInterest(
        base({ approvedItemCount: 3, approvedRentalCount: 9 })
      )
    ).toBe(3);
  });

  it('resolves catalog stalled when under 10 and idle', () => {
    const id = resolveEngagementPushId(base(), now, new Map());
    expect(id).toBe('push_catalog_stalled');
  });

  it('resolves first order congrats once', () => {
    const id = resolveEngagementPushId(
      base({ ordersTotal: 1, approvedItemCount: 12 }),
      now,
      new Map()
    );
    expect(id).toBe('push_first_order_congrats');
  });

  it('skips when tips disabled', () => {
    expect(
      resolveEngagementPushId(base({ tipsRemindersEnabled: false }), now, new Map())
    ).toBeNull();
  });

  it('resolves buy tokens when cleanup needed and no tokens', () => {
    const id = resolveEngagementPushId(
      base({
        approvedItemCount: 12,
        itemsNeedingAiCleanupCount: 3,
        aiTokens: 0,
        totalProductViews: 3,
      }),
      now,
      new Map([
        ['push_catalog_10_congrats', now],
        ['push_share_store', now],
      ])
    );
    expect(id).toBe('push_buy_tokens');
  });

  it('sends push_optional_id_verify once on or after day 7 when unverified with no pending/approved ID', () => {
    const day8 = new Date(now.getTime() - 8 * 86400000).toISOString();
    const day3 = new Date(now.getTime() - 3 * 86400000).toISOString();

    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day3,
          isVerified: false,
          hasPendingOrApprovedIdDoc: false,
        }),
        now,
        new Map()
      )
    ).not.toBe('push_optional_id_verify');

    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day8,
          isVerified: false,
          hasPendingOrApprovedIdDoc: false,
        }),
        now,
        new Map()
      )
    ).toBe('push_optional_id_verify');

    // Idempotent: once sent, never sent again
    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day8,
          isVerified: false,
          hasPendingOrApprovedIdDoc: false,
        }),
        now,
        new Map([['push_optional_id_verify', now]])
      )
    ).not.toBe('push_optional_id_verify');

    // Skipped if already verified or ID doc pending/approved
    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day8,
          isVerified: true,
          hasPendingOrApprovedIdDoc: false,
        }),
        now,
        new Map()
      )
    ).not.toBe('push_optional_id_verify');

    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day8,
          isVerified: false,
          hasPendingOrApprovedIdDoc: true,
        }),
        now,
        new Map()
      )
    ).not.toBe('push_optional_id_verify');
  });

  it('sends push_optional_id_verify on exactly day 7 and skips it when the store cannot accept orders', () => {
    const day7 = new Date(now.getTime() - 7 * 86400000).toISOString();
    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day7,
          isVerified: false,
          hasPendingOrApprovedIdDoc: false,
        }),
        now,
        new Map()
      )
    ).toBe('push_optional_id_verify');
    expect(
      resolveEngagementPushId(
        base({
          businessCreatedAt: day7,
          isVerified: false,
          hasPendingOrApprovedIdDoc: false,
          canAcceptOrders: false,
        }),
        now,
        new Map()
      )
    ).toBeNull();
  });
});
