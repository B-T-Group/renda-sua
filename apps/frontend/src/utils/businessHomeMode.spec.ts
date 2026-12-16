import { normalizeBusinessFocus, rentsItems, sellsItems } from './businessFocus';
import {
  businessAttentionItems,
  exceptionKindsToShow,
  todoAttentionFrom,
  businessHomeTracks,
  businessTutorialKey,
  catalogAttentionPath,
  isTrackEmpty,
  itemAttentionCounts,
  markBusinessTutorialSeen,
  needsBusinessFocusChoice,
  preselectBusinessFocus,
  rentalAttentionCounts,
  setupStepsLeft,
  unseenBusinessTutorialTracks,
} from './businessHomeMode';

describe('business focus', () => {
  it('normalizes unknown values to sell_items', () => {
    expect(normalizeBusinessFocus('both')).toBe('both');
    expect(normalizeBusinessFocus('RENT_ITEMS')).toBe('rent_items');
    expect(normalizeBusinessFocus(undefined)).toBe('sell_items');
    expect(sellsItems('both')).toBe(true);
    expect(rentsItems('both')).toBe(true);
    expect(sellsItems('rent_items')).toBe(false);
    expect(rentsItems('sell_items')).toBe(false);
  });

  it('asks once: only when confirmed_at is explicitly null', () => {
    expect(needsBusinessFocusChoice({ main_interest_confirmed_at: null })).toBe(true);
    expect(needsBusinessFocusChoice({ main_interest_confirmed_at: '2026-12-04T17:00:00Z' })).toBe(false);
    expect(needsBusinessFocusChoice({})).toBe(false);
    expect(needsBusinessFocusChoice(null)).toBe(false);
  });

  it('pre-selects Both when the business has items and rentals, else main_interest', () => {
    expect(preselectBusinessFocus('sell_items', { itemCount: 3, rentalItemCount: 1 })).toBe('both');
    expect(preselectBusinessFocus('rent_items', { itemCount: 0, rentalItemCount: 2 })).toBe('rent_items');
    expect(preselectBusinessFocus('sell_items', { itemCount: 2, rentalItemCount: 0 })).toBe('sell_items');
    expect(preselectBusinessFocus(undefined, null)).toBe('sell_items');
  });

  it('maps focus to Home tracks', () => {
    expect(businessHomeTracks('sell_items')).toEqual(['sell']);
    expect(businessHomeTracks('rent_items')).toEqual(['rent']);
    expect(businessHomeTracks('both')).toEqual(['sell', 'rent']);
  });
});

describe('business Home blocks', () => {
  const aggregates = {
    itemCount: 4,
    rentalItemCount: 2,
    pendingItemCount: 3,
    rejectedItemCount: 2,
    pendingRentalCount: 1,
    rejectedRentalCount: 1,
  } as never;

  it('splits item and rental attention counts', () => {
    expect(itemAttentionCounts(aggregates)).toEqual({ rejected: 1, pending: 2 });
    expect(rentalAttentionCounts(aggregates)).toEqual({ rejected: 1, pending: 1 });
  });

  it('orders attention items most blocking first', () => {
    const items = businessAttentionItems({
      track: 'sell',
      setupMode: false,
      verificationBlocking: true,
      aggregates,
      aiReadyCount: 2,
      healthNeedsFix: true,
    });
    expect(items.map((i) => i.kind)).toEqual(['verification', 'catalog', 'ai_ready', 'health']);
    expect(items[1]).toEqual({ kind: 'catalog', count: 1, rejected: 1 });
  });

  it('does not ask the business to act on listings that are only waiting for approval', () => {
    const items = businessAttentionItems({
      track: 'rent',
      setupMode: false,
      verificationBlocking: false,
      aggregates: { ...aggregates, rejectedRentalCount: 0 } as never,
      aiReadyCount: 0,
      healthNeedsFix: false,
    });
    expect(items).toEqual([]);
  });

  it('in setup mode shows setup and hides AI and health', () => {
    const items = businessAttentionItems({
      track: 'rent',
      setupMode: true,
      verificationBlocking: false,
      aggregates: null,
      aiReadyCount: 3,
      healthNeedsFix: true,
    });
    expect(items.map((i) => i.kind)).toEqual(['setup']);
  });

  it('detects an empty track only once aggregates are known', () => {
    expect(isTrackEmpty('sell', null)).toBe(false);
    expect(isTrackEmpty('sell', { itemCount: 0, rentalItemCount: 1 } as never)).toBe(true);
    expect(isTrackEmpty('rent', { itemCount: 0, rentalItemCount: 1 } as never)).toBe(false);
  });

  it('counts setup steps left', () => {
    expect(setupStepsLeft(null)).toBe(0);
    expect(
      setupStepsLeft({
        steps: { agreement: { complete: true }, identity: { complete: false }, catalog: { complete: false } },
      })
    ).toBe(2);
  });
});

describe('business tutorial seen', () => {
  beforeEach(() => window.localStorage.clear());

  it('remembers seen tracks per user', () => {
    expect(unseenBusinessTutorialTracks('u1', ['sell', 'rent'])).toEqual(['sell', 'rent']);
    markBusinessTutorialSeen('u1', ['sell']);
    expect(unseenBusinessTutorialTracks('u1', ['sell', 'rent'])).toEqual(['rent']);
    expect(unseenBusinessTutorialTracks('u2', ['sell'])).toEqual(['sell']);
    expect(window.localStorage.getItem(businessTutorialKey('u1', 'sell'))).toBe('1');
  });
});


describe('exceptionKindsToShow', () => {
  it('hides the section when every count is 0', () => {
    expect(exceptionKindsToShow({ cash: 0, failedDeliveries: 0, failedPickups: 0 })).toEqual([]);
  });

  it('includes only exceptions with a count', () => {
    expect(
      exceptionKindsToShow({ cash: 2, failedDeliveries: 0, failedPickups: 1 })
    ).toEqual(['cash', 'failedPickups']);
  });
});

describe('todoAttentionFrom', () => {
  it('names the top to-dos and a tip', () => {
    expect(
      todoAttentionFrom(
        [{ title: 'Items rejected', count: 2 }, { title: 'Confirm your payout number', count: 1 }],
        'Tip: add a logo'
      )
    ).toEqual({
      kind: 'actions',
      count: 4,
      headlines: ['Items rejected', 'Confirm your payout number', 'Tip: add a logo'],
    });
  });

  it('returns a tip-only card', () => {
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

describe('catalogAttentionPath (Home "Fix" on declined listings)', () => {
  it('opens the item itself when exactly one sale item is declined', () => {
    expect(catalogAttentionPath({ track: 'sell', rejected: 1, rejectedItemId: 'item-7' })).toBe(
      '/business/items/item-7'
    );
  });

  it('opens the declined list when there are several, even with a stale id', () => {
    expect(catalogAttentionPath({ track: 'sell', rejected: 2, rejectedItemId: null })).toBe(
      '/business/items?moderation=rejected'
    );
    expect(catalogAttentionPath({ track: 'sell', rejected: 2, rejectedItemId: 'item-7' })).toBe(
      '/business/items?moderation=rejected'
    );
  });

  it('falls back to the list when the id is missing (older backend)', () => {
    expect(catalogAttentionPath({ track: 'sell', rejected: 1 })).toBe('/business/items?moderation=rejected');
  });

  it('never sends a rental card to a sale item', () => {
    expect(catalogAttentionPath({ track: 'rent', rejected: 1, rejectedItemId: 'item-7' })).toBe(
      '/business/rentals/catalog?moderation=rejected'
    );
  });

  it('no declined listings: unfiltered list', () => {
    expect(catalogAttentionPath({ track: 'sell', rejected: 0 })).toBe('/business/items');
    expect(catalogAttentionPath({ track: 'rent', rejected: 0 })).toBe('/business/rentals/catalog');
  });
});
