import { Platform } from 'react-native';

/** Pure geometry for the docked bottom tab bar (no React / native UI imports, unit-testable). */
/**
 * Docked bottom tab bar (was a floating pill while `floating_nav_enabled` is on).
 * Edge-to-edge, flush with the screen bottom, icon + label per tab.
 */
/** Height of the icon + label row, above the bottom safe-area padding. */
export const DOCKED_TAB_BAR_CONTENT_HEIGHT = 58;
/** Top padding inside the icon + label row. */
export const DOCKED_TOP_PADDING = 6;
/** Minimum padding under the labels on devices without a home indicator / nav inset. */
export const DOCKED_MIN_BOTTOM_PADDING = 8;
/** Extra travel so the hidden bar (and its shadow) fully clears the bottom edge. */
const HIDE_EXTRA_TRAVEL = 12;
export const DOCKED_ICON_HIT = 32;

/** Bottom padding under the tab labels: the safe-area inset, or a small minimum. */
export function dockedTabBarBottomPadding(bottomInset: number): number {
  return Math.max(bottomInset, 0) > 0
    ? Math.max(bottomInset, 0)
    : DOCKED_MIN_BOTTOM_PADDING;
}

/** Full height of the docked bar from the screen bottom (content row + bottom padding). */
export function dockedTabBarHeight(bottomInset: number): number {
  return DOCKED_TAB_BAR_CONTENT_HEIGHT + dockedTabBarBottomPadding(bottomInset);
}

/** translateY that moves the docked bar completely off the bottom edge when hidden on scroll. */
export function tabBarHideDistance(bottomInset: number): number {
  return dockedTabBarHeight(bottomInset) + HIDE_EXTRA_TRAVEL;
}


export type TabBarGeometryBase = {
  bottomInset: number;
  tabBarHeight: number;
  tabBarBottomOffset: number;
  tabBarOverlayHeight: number;
};

export function tabBarGeometry(
  bottomInset: number,
  floatingNavEnabled = false
): TabBarGeometryBase {
  if (floatingNavEnabled) {
    // Docked, edge-to-edge bar with hide-on-scroll (flag kept: it gates the animated host).
    const tabBarHeight = dockedTabBarHeight(bottomInset);
    return {
      bottomInset,
      tabBarHeight,
      tabBarBottomOffset: 0,
      tabBarOverlayHeight: tabBarHeight,
    };
  }

  const verticalPadding = Platform.OS === 'ios' ? 20 : 10;
  const heightBase = Platform.OS === 'ios' ? 56 : 52;
  const tabBarHeight = heightBase + bottomInset + verticalPadding / 2;
  const raisedOffset = bottomInset > 0 ? bottomInset - 4 : 8;
  return {
    bottomInset,
    tabBarHeight,
    tabBarBottomOffset: 0,
    tabBarOverlayHeight: tabBarHeight + raisedOffset,
  };
}

