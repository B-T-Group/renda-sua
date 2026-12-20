/**
 * Boost ads notices from the backend (boost approved / boost gifted by Rendasua).
 * Push `data` and in-app `message_payload` share one shape:
 * { type: 'boost_approved' | 'boost_gifted', event: 'boost.approved' | 'boost.gifted',
 *   boostId, businessId, url/path: '/business/boosts/<boostId>', screen: 'BusinessBoostDetail' }.
 */

const BOOST_PUSH_TYPES = new Set(['boost_approved', 'boost_gifted']);
const BOOST_EVENTS = new Set(['boost.approved', 'boost.gifted']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isBoostId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value.trim());
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** The boost id when this push / in-app payload is a boost notice, else null. */
export function boostIdFromNotificationPayload(
  data: Record<string, unknown> | null | undefined
): string | null {
  if (!data) return null;
  const isBoost =
    BOOST_PUSH_TYPES.has(str(data.type)) ||
    BOOST_EVENTS.has(str(data.event)) ||
    str(data.screen) === 'BusinessBoostDetail';
  if (!isBoost) return null;
  const boostId = str(data.boostId);
  return isBoostId(boostId) ? boostId : null;
}

/** Deep link path `business/boosts/<boostId>` (from /app/..., https://.../business/... or rendasua://). */
export function boostIdFromDeepLinkSegments(segments: string[]): string | null {
  if (segments.length !== 3 || segments[0] !== 'business' || segments[1] !== 'boosts') return null;
  const id = segments[2];
  // "new" is the create screen, not a boost.
  return isBoostId(id) ? id : null;
}
