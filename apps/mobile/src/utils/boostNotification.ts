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

/**
 * Promote nudge (backend `boost.promote_nudge`): invites an eligible business to promote itself.
 * Push `data` and in-app `message_payload`: { type: 'boost_promote_nudge', event: 'boost.promote_nudge',
 *   businessId, url/path: '/business/boosts/new', screen: 'BusinessBoostCreate' }.
 */
export function isPromoteNudgePayload(
  data: Record<string, unknown> | null | undefined
): boolean {
  if (!data) return false;
  return (
    str(data.type) === 'boost_promote_nudge' ||
    str(data.event) === 'boost.promote_nudge' ||
    str(data.screen) === 'BusinessBoostCreate'
  );
}

/** Deep link path `business/boosts/new`: the boost creation screen. */
export function isBoostCreateDeepLinkSegments(segments: string[]): boolean {
  return segments.length === 3 && segments[0] === 'business' && segments[1] === 'boosts' && segments[2] === 'new';
}

/** Deep link path `business/boosts/<boostId>` (from /app/..., https://.../business/... or rendasua://). */
export function boostIdFromDeepLinkSegments(segments: string[]): string | null {
  if (segments.length !== 3 || segments[0] !== 'business' || segments[1] !== 'boosts') return null;
  const id = segments[2];
  // "new" is the create screen, not a boost.
  return isBoostId(id) ? id : null;
}
