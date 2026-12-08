import { describe, expect, it } from 'vitest';
import {
  shopperReelsHomeTab,
  shouldShowReelsFeedBack,
} from './reelsFeedBack';

describe('shopperReelsHomeTab', () => {
  it('maps the client and guest Reels tabs to their Home tabs', () => {
    expect(shopperReelsHomeTab('ClientReels')).toBe('ClientBrowse');
    expect(shopperReelsHomeTab('GuestReels')).toBe('GuestHome');
  });

  it('returns null for non-shopper reels routes', () => {
    expect(shopperReelsHomeTab('BusinessReelsFeed')).toBeNull();
    expect(shopperReelsHomeTab(undefined)).toBeNull();
  });
});

describe('shouldShowReelsFeedBack', () => {
  it('always shows Back on the client Reels tab, even when canGoBack is false', () => {
    expect(
      shouldShowReelsFeedBack({
        hideBack: false,
        routeName: 'ClientReels',
        canGoBack: false,
      })
    ).toBe(true);
    expect(
      shouldShowReelsFeedBack({
        hideBack: false,
        routeName: 'ClientReels',
        canGoBack: true,
      })
    ).toBe(true);
  });

  it('always shows Back on the guest Reels tab', () => {
    expect(
      shouldShowReelsFeedBack({
        hideBack: false,
        routeName: 'GuestReels',
        canGoBack: false,
      })
    ).toBe(true);
  });

  it('never shows the in-feed Back when the parent owns it (merchant header)', () => {
    expect(
      shouldShowReelsFeedBack({
        hideBack: true,
        routeName: 'BusinessReelsFeed',
        canGoBack: true,
      })
    ).toBe(false);
  });

  it('falls back to canGoBack on other reels screens', () => {
    expect(
      shouldShowReelsFeedBack({
        hideBack: false,
        routeName: 'SomeOtherReels',
        canGoBack: true,
      })
    ).toBe(true);
    expect(
      shouldShowReelsFeedBack({
        hideBack: false,
        routeName: 'SomeOtherReels',
        canGoBack: false,
      })
    ).toBe(false);
  });
});
