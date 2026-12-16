/**
 * Shared layout for the full-screen reels feed chrome (back button / business
 * "My reels" header, and the mute toggle that sits under it).
 *
 * Keep these in sync so the mute control never overlaps the header row.
 */

/** Offset from the safe-area top inset to the header row. */
export const REELS_FEED_CHROME_TOP = 4;

/** Header row / back-button hit target (44pt minimum). */
export const REELS_FEED_CHROME_ROW_HEIGHT = 44;

/** Gap between the header row and the mute (and Next) control beneath it. */
export const REELS_FEED_CHROME_MUTE_GAP = 4;

/** Mute top offset from the safe-area inset when a left-side header is present. */
export const REELS_FEED_MUTE_TOP_WHEN_HEADER =
  REELS_FEED_CHROME_TOP +
  REELS_FEED_CHROME_ROW_HEIGHT +
  REELS_FEED_CHROME_MUTE_GAP;

/** Mute top offset when there is no left-side header (shopper feed). */
export const REELS_FEED_MUTE_TOP_WHEN_CLEAR = REELS_FEED_CHROME_TOP;

/** Next-reel button sits a little lower than mute so the two don't collide. */
export const REELS_FEED_NEXT_TOP_OFFSET = 4;
