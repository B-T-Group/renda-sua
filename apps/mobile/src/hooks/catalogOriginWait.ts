/**
 * Shop list first load vs device location.
 *
 * The catalog origin (device fix) arrives asynchronously. If the Shop list starts
 * before it settles, it loads once without origin and again when the fix lands.
 * Hold the first list request until the location check settles, but never longer
 * than CATALOG_ORIGIN_WAIT_TIMEOUT_MS so a slow GPS fix or an open permission
 * prompt still loads the list (without distance) after the timeout.
 */
export const CATALOG_ORIGIN_WAIT_TIMEOUT_MS = 1500;

export function isCatalogOriginWaitOver(input: {
  /** True once the device location read settled (fix, denied, or error). */
  originResolved: boolean;
  /** True once the short wait timeout elapsed. */
  waitTimedOut: boolean;
}): boolean {
  return input.originResolved || input.waitTimedOut;
}
