/**
 * Back / exit behaviour for the full-screen reels feed (`ReelsFeedScreen`).
 *
 * Shopper reels (ClientReels, GuestReels) are bottom-tab roots. A Dec 1 change
 * hid the in-feed Back on every main Reels tab (to stop it overlapping the
 * merchant "My reels" bar), which left clients with no visible way out once the
 * floating tab bar hid on scroll. Shopper tabs now always show Back, and Back
 * leaves the feed for the shopper Home tab.
 */

export type ReelsHomeTab = 'ClientBrowse' | 'GuestHome';

/** Shopper (client / guest) Reels tabs → the Home tab Back should return to. */
const SHOPPER_REELS_TAB_HOME: Readonly<Record<string, ReelsHomeTab>> = {
  ClientReels: 'ClientBrowse',
  GuestReels: 'GuestHome',
};

/** Home tab for a shopper Reels tab route, or null for any other route. */
export function shopperReelsHomeTab(
  routeName: string | undefined
): ReelsHomeTab | null {
  if (!routeName) return null;
  return SHOPPER_REELS_TAB_HOME[routeName] ?? null;
}

export function shouldShowReelsFeedBack(input: {
  /** Parent owns the back control (merchant header row). */
  hideBack: boolean;
  routeName: string | undefined;
  canGoBack: boolean;
}): boolean {
  if (input.hideBack) return false;
  if (shopperReelsHomeTab(input.routeName)) return true;
  return input.canGoBack;
}
