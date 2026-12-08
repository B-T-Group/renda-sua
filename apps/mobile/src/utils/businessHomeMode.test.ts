import { describe, expect, it } from 'vitest';
import {
  ADMIN_GROUPS,
  businessAttentionItems,
  exceptionKindsToShow,
  todoAttentionFrom,
  businessHomeTracks,
  businessTabsFor,
  businessTutorialTracksFor,
  catalogAttentionTarget,
  filterAdminTiles,
  isTrackEmpty,
  itemAttentionCounts,
  needsBusinessFocusChoice,
  preselectBusinessFocus,
  rentalAttentionCounts,
  setupStepsLeft,
} from './businessHomeMode';
import { normalizeBusinessFocus, rentsItems, sellsItems } from '../types/businessFocus';
import type { DashboardAggregates } from '../types/business/dashboard';

const agg = (over: Partial<DashboardAggregates>): DashboardAggregates =>
  ({ itemCount: 0, rentalItemCount: 0, ...over }) as DashboardAggregates;

describe('business focus', () => {
  it('normalizes unknown values to sell_items and maps sell/rent chrome', () => {
    expect(normalizeBusinessFocus('BOTH')).toBe('both');
    expect(normalizeBusinessFocus(undefined)).toBe('sell_items');
    expect(normalizeBusinessFocus('weird')).toBe('sell_items');
    expect([sellsItems('sell_items'), rentsItems('sell_items')]).toEqual([true, false]);
    expect([sellsItems('rent_items'), rentsItems('rent_items')]).toEqual([false, true]);
    expect([sellsItems('both'), rentsItems('both')]).toEqual([true, true]);
  });

  it('asks once: only when confirmed_at is explicitly null', () => {
    expect(needsBusinessFocusChoice({ main_interest_confirmed_at: null })).toBe(true);
    expect(needsBusinessFocusChoice({ main_interest_confirmed_at: '2026-12-04T10:00:00Z' })).toBe(false);
    // Older API without the field never asks.
    expect(needsBusinessFocusChoice({})).toBe(false);
    expect(needsBusinessFocusChoice(null)).toBe(false);
  });

  it('pre-selects Both when the business has items and rentals, else its main_interest', () => {
    expect(preselectBusinessFocus('sell_items', agg({ itemCount: 3, rentalItemCount: 1 }))).toBe('both');
    expect(preselectBusinessFocus('rent_items', agg({ itemCount: 0, rentalItemCount: 4 }))).toBe('rent_items');
    expect(preselectBusinessFocus('sell_items', agg({ itemCount: 2 }))).toBe('sell_items');
    expect(preselectBusinessFocus(undefined, null)).toBe('sell_items');
  });

  it('walks Both through selling, then renting', () => {
    expect(businessTutorialTracksFor('sell_items')).toEqual(['sell']);
    expect(businessTutorialTracksFor('rent_items')).toEqual(['rent']);
    expect(businessTutorialTracksFor('both')).toEqual(['sell', 'rent']);
    expect(businessHomeTracks('both')).toEqual(['sell', 'rent']);
  });
});

describe('businessTabsFor', () => {
  const ids = (focus: string) => businessTabsFor(focus).map((tab) => `${tab.id}:${tab.labelDefault}`);
  it('gives five tabs for every focus, Locations before Menu', () => {
    expect(ids('sell_items')).toEqual(['home:Home', 'orders:Orders', 'catalog:Items', 'locations:Locations', 'menu:Menu']);
    expect(ids('rent_items')).toEqual(['home:Home', 'requests:Requests', 'catalog:Rentals', 'locations:Locations', 'menu:Menu']);
    expect(ids('both')).toEqual(['home:Home', 'orders:Orders', 'catalog:Catalog', 'locations:Locations', 'menu:Menu']);
  });
  it('has no Reels tab (Reels moved into Menu)', () => {
    for (const f of ['sell_items', 'rent_items', 'both']) {
      expect(businessTabsFor(f).some((tab) => tab.labelDefault === 'Reels')).toBe(false);
    }
  });
});

describe('attention block', () => {
  const a = agg({
    itemCount: 5,
    rentalItemCount: 2,
    pendingItemCount: 3,
    rejectedItemCount: 2,
    pendingRentalCount: 1,
    rejectedRentalCount: 0,
  });

  it('splits moderation counts: API totals include rentals', () => {
    expect(itemAttentionCounts(a)).toEqual({ pending: 2, rejected: 2 });
    expect(rentalAttentionCounts(a)).toEqual({ pending: 1, rejected: 0 });
    expect(itemAttentionCounts(agg({ pendingItemCount: 1, pendingRentalCount: 4 }))).toEqual({ pending: 0, rejected: 0 });
  });

  it('orders items most blocking first', () => {
    const base = { aggregates: a, aiReadyCount: 2, healthNeedsFix: true };
    expect(
      businessAttentionItems({ ...base, track: 'sell', setupMode: true, verificationBlocking: false }).map((i) => i.kind)
    ).toEqual(['setup', 'catalog']);
    expect(
      businessAttentionItems({ ...base, track: 'sell', setupMode: false, verificationBlocking: true }).map((i) => i.kind)
    ).toEqual(['verification', 'catalog', 'ai_ready', 'health']);
    const sell = businessAttentionItems({ ...base, track: 'sell', setupMode: false, verificationBlocking: false });
    expect(sell[0]).toEqual({ kind: 'catalog', count: 2, rejected: 2 });
  });

  it('does not ask the business to act on listings that are only waiting for approval', () => {
    const base = { aggregates: a, aiReadyCount: 0, healthNeedsFix: false, setupMode: false, verificationBlocking: false };
    // Rentals: 1 waiting for approval, 0 declined. That is a status line, not attention.
    expect(businessAttentionItems({ ...base, track: 'rent' })).toEqual([]);
  });

  it('never lists to-dos in a tab, so Home has one needs-you card (the shared one)', () => {
    for (const track of ['sell', 'rent'] as const) {
      for (const setupMode of [false, true]) {
        const kinds = businessAttentionItems({
          track,
          setupMode,
          verificationBlocking: false,
          aggregates: agg({ itemCount: 3, rentalItemCount: 2 }),
          aiReadyCount: 0,
          healthNeedsFix: false,
          // Old callers passed these; the tab card must ignore them now.
          ...({ actionsCount: 3, todo: { count: 1, headlines: ['Set up order alerts'] } } as object),
        }).map((i) => i.kind);
        expect([track, setupMode, kinds.includes('actions')]).toEqual([track, setupMode, false]);
      }
    }
    // The shared card is the only one and names what is waiting.
    expect(todoAttentionFrom([{ title: 'Set up order alerts', count: 1 }], null)).toEqual({
      kind: 'actions',
      count: 1,
      headlines: ['Set up order alerts'],
    });
  });

  it('is empty when nothing needs the business (Home shows the promo chip and any approval status instead)', () => {
    expect(
      businessAttentionItems({
        track: 'sell',
        setupMode: false,
        verificationBlocking: false,
        aggregates: agg({ itemCount: 3 }),
        aiReadyCount: 0,
        healthNeedsFix: false,
      })
    ).toEqual([]);
  });

  it('detects an empty track only once aggregates loaded', () => {
    expect(isTrackEmpty('sell', null)).toBe(false);
    expect(isTrackEmpty('sell', agg({ itemCount: 0, rentalItemCount: 3 }))).toBe(true);
    expect(isTrackEmpty('rent', agg({ itemCount: 0, rentalItemCount: 3 }))).toBe(false);
  });

  it('counts setup steps left', () => {
    expect(setupStepsLeft(null)).toBe(0);
    expect(
      setupStepsLeft({
        steps: { agreement: { complete: false }, mobilePaymentPhone: { complete: false }, catalog: { complete: true } },
      })
    ).toBe(2);
  });
});

describe('admin hub search', () => {
  const tiles = [
    { id: 'order-operations', title: 'Opérations des commandes' },
    { id: 'reel-moderation', title: 'Modération des reels' },
    { id: 'users', title: 'Manage users' },
  ];
  it('matches case- and accent-insensitively on title or id', () => {
    expect(filterAdminTiles(tiles, 'operations').map((t) => t.id)).toEqual(['order-operations']);
    expect(filterAdminTiles(tiles, 'MODÉRATION').map((t) => t.id)).toEqual(['reel-moderation']);
    expect(filterAdminTiles(tiles, '  ').length).toBe(3);
    expect(filterAdminTiles(tiles, 'payroll')).toEqual([]);
  });
  it('has six groups', () => {
    expect(ADMIN_GROUPS.map((g) => g.id)).toEqual(['people', 'operations', 'moderation', 'catalog', 'finance', 'platform']);
  });
});


describe('exceptionKindsToShow', () => {
  it('hides every exception card and thus the section when all counts are 0', () => {
    expect(exceptionKindsToShow({ cash: 0, failedDeliveries: 0, failedPickups: 0 })).toEqual([]);
    expect(exceptionKindsToShow({})).toEqual([]);
  });

  it('includes only the exceptions that have a count', () => {
    expect(
      exceptionKindsToShow({ cash: 2, failedDeliveries: 0, failedPickups: 1 })
    ).toEqual(['cash', 'failedPickups']);
  });
});

describe('todoAttentionFrom', () => {
  it('names the top to-dos and a tip, and counts both', () => {
    const todo = todoAttentionFrom(
      [
        { title: 'Items rejected', count: 2 },
        { title: 'Confirm your payout number', count: 1 },
      ],
      'Tip: add a logo'
    );
    expect(todo).toEqual({
      kind: 'actions',
      count: 4,
      headlines: ['Items rejected', 'Confirm your payout number', 'Tip: add a logo'],
    });
  });

  it('returns a tip-only card when there are no to-dos', () => {
    expect(todoAttentionFrom([], 'Nice — 10 store views!')).toEqual({
      kind: 'actions',
      count: 1,
      headlines: ['Nice — 10 store views!'],
    });
  });

  it('returns null when there is nothing to show', () => {
    expect(todoAttentionFrom([], null)).toBeNull();
    expect(todoAttentionFrom([{ title: '  ', count: 0 }], '')).toBeNull();
  });
});

describe('catalogAttentionTarget (Home "Fix" on declined listings)', () => {
  it('opens the item itself when exactly one sale item is declined', () => {
    expect(catalogAttentionTarget({ track: 'sell', rejected: 1, rejectedItemId: 'item-7' })).toEqual({
      screen: 'BusinessItemDetail',
      params: { itemId: 'item-7' },
    });
  });

  it('opens the declined list when there are several', () => {
    expect(catalogAttentionTarget({ track: 'sell', rejected: 2, rejectedItemId: null })).toEqual({
      screen: 'BusinessItemsList',
      params: { moderationStatus: 'rejected' },
    });
    // A stale id never wins over a count that says "several".
    expect(catalogAttentionTarget({ track: 'sell', rejected: 2, rejectedItemId: 'item-7' })).toEqual({
      screen: 'BusinessItemsList',
      params: { moderationStatus: 'rejected' },
    });
  });

  it('falls back to the list when the id is missing (older backend)', () => {
    expect(catalogAttentionTarget({ track: 'sell', rejected: 1 })).toEqual({
      screen: 'BusinessItemsList',
      params: { moderationStatus: 'rejected' },
    });
  });

  it('never sends a rental card to a sale item', () => {
    expect(catalogAttentionTarget({ track: 'rent', rejected: 1, rejectedItemId: 'item-7' })).toEqual({
      screen: 'BusinessRentalsStudio',
      params: { tab: 'catalog', moderationStatus: 'rejected' },
    });
  });

  it('waiting-for-approval opens the suggestions list', () => {
    expect(catalogAttentionTarget({ track: 'sell', rejected: 0 })).toEqual({
      screen: 'BusinessItemsList',
      params: { moderationStatus: 'proposal_pending' },
    });
  });
});
