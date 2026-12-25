import { describe, expect, it } from 'vitest';
import {
  DOCKED_MIN_BOTTOM_PADDING,
  DOCKED_TAB_BAR_CONTENT_HEIGHT,
  dockedTabBarBottomPadding,
  dockedTabBarHeight,
  tabBarGeometry,
  tabBarHideDistance,
} from './tabBarDockedMetrics';

describe('docked bottom tab bar geometry', () => {
  it('is flush with the bottom edge (no floating gap) when the animated bar is on', () => {
    for (const inset of [0, 16, 24, 34, 48]) {
      const g = tabBarGeometry(inset, true);
      expect(g.tabBarBottomOffset).toBe(0);
    }
  });

  it('includes the bottom safe-area inset in its full height', () => {
    // iPhone home indicator
    expect(tabBarGeometry(34, true).tabBarHeight).toBe(
      DOCKED_TAB_BAR_CONTENT_HEIGHT + 34
    );
    // Android gesture / 3-button nav inset
    expect(tabBarGeometry(48, true).tabBarHeight).toBe(
      DOCKED_TAB_BAR_CONTENT_HEIGHT + 48
    );
  });

  it('keeps a small minimum padding under labels when there is no bottom inset', () => {
    expect(dockedTabBarBottomPadding(0)).toBe(DOCKED_MIN_BOTTOM_PADDING);
    expect(dockedTabBarBottomPadding(-5)).toBe(DOCKED_MIN_BOTTOM_PADDING);
    expect(tabBarGeometry(0, true).tabBarHeight).toBe(
      DOCKED_TAB_BAR_CONTENT_HEIGHT + DOCKED_MIN_BOTTOM_PADDING
    );
  });

  it('reserves exactly the docked bar height for content, snackbars, FAB and launcher', () => {
    for (const inset of [0, 24, 34]) {
      const g = tabBarGeometry(inset, true);
      expect(g.tabBarOverlayHeight).toBe(g.tabBarHeight);
      expect(g.tabBarOverlayHeight).toBe(dockedTabBarHeight(inset));
    }
  });

  it('slides fully past the bottom edge when hidden on scroll', () => {
    for (const inset of [0, 24, 34, 48]) {
      const g = tabBarGeometry(inset, true);
      // Travel is strictly more than the full bar height, so no strip is left behind.
      expect(tabBarHideDistance(inset)).toBeGreaterThan(g.tabBarHeight);
    }
  });

  it('leaves the legacy (flag off) docked geometry unchanged', () => {
    const g = tabBarGeometry(34, false);
    expect(g.tabBarBottomOffset).toBe(0);
    // iOS stub: 56 + inset + 20 / 2
    expect(g.tabBarHeight).toBe(56 + 34 + 10);
    expect(g.tabBarOverlayHeight).toBe(56 + 34 + 10 + (34 - 4));
  });
});
