/**
 * Boost ads notices (boost approved / boost gifted by Rendasua) in the web Messages Center.
 * The backend stores message_payload { type, event, boostId, path/url: '/business/boosts/<boostId>' }.
 * Only a strictly internal /business/boosts/<uuid> target is ever returned, so a payload can
 * never send the browser to another site.
 */

const BOOST_TYPES = new Set(['boost_approved', 'boost_gifted']);
const BOOST_EVENTS = new Set(['boost.approved', 'boost.gifted']);
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const BOOST_ID = new RegExp(`^${UUID}$`, 'i');
const BOOST_PATH = new RegExp(`^/business/boosts/(${UUID})/?$`, 'i');

export interface BoostNoticeMessage {
  message_payload?: Record<string, unknown> | null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Promote nudge (backend boost.promote_nudge): opens the boost creation page.
 * Payload { type: 'boost_promote_nudge', event: 'boost.promote_nudge', screen: 'BusinessBoostCreate' }.
 */
export function isPromoteNudgeMessage(message: BoostNoticeMessage | null | undefined): boolean {
  const payload = message?.message_payload;
  if (!payload || typeof payload !== 'object') return false;
  return (
    str(payload.type) === 'boost_promote_nudge' ||
    str(payload.event) === 'boost.promote_nudge' ||
    str(payload.screen) === 'BusinessBoostCreate'
  );
}

/** Internal boost detail path for a boost notice, or null for any other message. */
export function boostNotificationPathOrCreate(message: BoostNoticeMessage | null | undefined): string | null {
  if (isPromoteNudgeMessage(message)) return '/business/boosts/new';
  return boostNotificationPath(message);
}

/** Internal boost detail path for a boost notice, or null for any other message. */
export function boostNotificationPath(message: BoostNoticeMessage | null | undefined): string | null {
  const payload = message?.message_payload;
  if (!payload || typeof payload !== 'object') return null;
  const isBoost =
    BOOST_TYPES.has(str(payload.type)) ||
    BOOST_EVENTS.has(str(payload.event)) ||
    str(payload.screen) === 'BusinessBoostDetail';
  if (!isBoost) return null;

  const boostId = str(payload.boostId);
  if (BOOST_ID.test(boostId)) return `/business/boosts/${boostId.toLowerCase()}`;

  for (const candidate of [payload.path, payload.url]) {
    const match = BOOST_PATH.exec(str(candidate));
    if (match) return `/business/boosts/${match[1].toLowerCase()}`;
  }
  return null;
}
