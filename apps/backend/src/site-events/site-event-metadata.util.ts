import { Logger } from '@nestjs/common';

const AUTH_METADATA_ALLOWLIST = new Set([
  'entry',
  'step',
  'channel',
  'is_resend',
  'is_channel_switch',
  'reason',
  'attempt_n',
  'attempts',
  'is_new_account',
  'ms_since_gate_shown',
  'result',
  'fail_reason',
  'action',
  'context',
  'platform',
  'flag_on',
  'auth_path',
  'legacy_auth0_session_present',
  'source',
  'contactMethod',
  'screenHint',
]);

// Server event keys that should not be filtered despite containing digits (Phase 0 #453)
const SERVER_EVENT_ID_ALLOWLIST = new Set([
  'orderId',
  'orderNumber',
  'agentId',
  'transactionId',
  'mobilePaymentTransactionId',
  'businessId',
  'businessLocationId',
  'clientId',
  // Rejected-item recovery + appeals (B10)
  'itemId',
  'appealId',
  'rejectionId',
  'reviewerId',
  'deciderId',
]);

// Assistant metadata validators (Phase 0 #451 PR review): per-key validation
const ASSISTANT_ENUM_VALUES = {
  input: new Set(['typed', 'chip', 'voice']),
  intent: new Set(['buy', 'availability', 'reorder', 'track', 'support', 'other', 'rent', 'food', 'mixed', 'question']),
  confidence: new Set(['high', 'low']),
  rating: new Set(['up', 'down']),
  reason: new Set(['wrong_price', 'wrong_stock', 'off_topic', 'other']),
  kind: new Set(['network', 'server', 'rate_limited']),
  entry: new Set(['orb', 'header_icon', 'menu', 'nudge', 'orb_extended']),
  variant: new Set(['orb', 'orb_extended', 'header_icon']),
  motion: new Set(['on', 'reduced']),
  dismiss_reason: new Set(['close', 'outside', 'timeout', 'opened']),
  trigger: new Set(['first_run', 'zero_results', 'reorder_eligible', 'chip', 'model', 'low_confidence']),
  context: new Set(['empty_state', 'in_thread']),
  type: new Set(['item', 'store', 'cart', 'reorder', 'order', 'search', 'rental', 'rental_request']),
  rental_result: new Set(['ok', 'needs_dates', 'invalid_dates', 'unavailable_error', 'zero', 'buy_or_rent']),
  day_bucket: new Set(['1', '2-3', '4-7', '8-30', 'none']),
  latency_bucket: new Set(['fast', 'slow', 'timeout']),
  rental_mode: new Set(['day', 'hour', 'none']),
  date_source: new Set(['chip', 'typed', 'structured', 'calendar', 'explicit', 'relative', 'none']),
  clarify_reason: new Set(['buy_or_rent', 'missing_dates', 'past', 'end_before_start', 'too_long', 'vague', 'item', 'card_window']),
  question_topic: new Set(['price', 'deposit', 'condition', 'pickup', 'return', 'included', 'hours', 'description', 'other']),
  answer_fallback: new Set(['silent', 'answered', 'none', 'request_note', 'support']),
  from: new Set(['chip', 'editor']),
  pct_bucket: new Set(['<10', '10-25', '>25']),
  price_direction: new Set(['up', 'down']),
  availability: new Set(['available', 'unavailable', 'partial_units', 'no_dates']),
  via: new Set(['reorder', 'item', 'store']),
  card_type: new Set(['item', 'store', 'order', 'reorder', 'link']),
  length_bucket: new Set(['<20', '20-80', '>80']),
  // Gate fields (spec §4, plan §3.3)
  persona: new Set(['guest', 'client', 'agent', 'business', 'delegate', 'admin']),
  channel: new Set(['app', 'whatsapp']),
  // ISO-2 country codes for market (common markets from the repo)
  market: new Set(['CM', 'GA', 'CA', 'US', 'TG', 'BJ', 'CI', 'CG', 'CD', 'PH']),
  locale: new Set(['en', 'fr']),
  // Feedback fields (plan §4 AC13)
  currency: new Set(['XAF', 'XOF', 'FCFA', 'CAD', 'USD', 'PHP', 'CDF']),
  shown_stock_bucket: new Set(['in', 'low', 'out']),
};

const ASSISTANT_TOOL_NAMES = new Set([
  'get_knowledge',
  'list_supported_country_states',
  'list_supported_payment_systems',
  'request_human_support',
  'get_my_profile_summary',
  'get_my_recent_orders',
  'get_order_status',
  'get_my_addresses',
  'search_catalog',
  'get_reorder_options',
  'search_rentals',
  'search_restaurants',
  'get_rental_listing_details',
  'quote_rental',
  'get_my_rental_bookings',
]);

const SCREEN_CHIP_PATTERN = /^[A-Za-z0-9_.-]{1,40}$/;

const MAX_SHOWN_PRICE = 99_999_999;

// Keys exempt from the phone heuristic only when the value is a strict UUID.
const ASSISTANT_UUID_ID_KEYS: ReadonlySet<string> = new Set([
  'thread_id',
  'target_id',
  'order_id',
  'listing_id',
  'request_id',
]);
// Client reorder events (mobile sends metadata.orderId; web uses subject_id).
const REORDER_UUID_ID_KEYS: ReadonlySet<string> = new Set(['orderId']);
const RENTAL_RETURN_UUID_KEYS: ReadonlySet<string> = new Set(['booking_id']);
const EXPORT_SELLER_UUID_KEYS: ReadonlySet<string> = new Set(['location_id']);
const NO_UUID_ID_KEYS: ReadonlySet<string> = new Set();

function validateAssistantValue(key: string, value: unknown): unknown | null {
  // UUID-validated fields
  if (ASSISTANT_UUID_ID_KEYS.has(key)) {
    if (typeof value === 'string' && isUuidValue(value)) {
      return value;
    }
    return null;
  }

  // Enum fields
  // Own keys only: `key in` would match inherited names like `constructor`/`toString`.
  if (Object.prototype.hasOwnProperty.call(ASSISTANT_ENUM_VALUES, key)) {
    const allowedSet = ASSISTANT_ENUM_VALUES[key as keyof typeof ASSISTANT_ENUM_VALUES];
    if (typeof value === 'string' && allowedSet.has(value)) {
      return value;
    }
    return null;
  }

  // Boolean fields
  if (['is_signed_in', 'has_active_order', 'reorder_eligible', 'grounded', 'has_dates', 'has_budget'].includes(key)) {
    if (typeof value === 'boolean') {
      return value;
    }
    return null;
  }

  // Bounded non-negative integers
  if (['turn', 'position', 'minutes_since_tap', 'units', 'available_count', 'buy_matches'].includes(key)) {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999999) {
      return value;
    }
    return null;
  }

  // Shown price: whole number, at most 8 digits. A 9+ digit integer could be
  // a phone number (CM mobiles are 9 digits), so it is dropped.
  if (key === 'shown_price') {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_SHOWN_PRICE) {
      return value;
    }
    return null;
  }

  // Screen and chip_id: alphanumeric with limited special chars
  if (['screen', 'chip_id'].includes(key)) {
    if (typeof value === 'string' && SCREEN_CHIP_PATTERN.test(value)) {
      return value;
    }
    return null;
  }

  // tools_used: array of known tool names, capped at 10 elements
  if (key === 'tools_used') {
    if (Array.isArray(value)) {
      const validated = value
        .filter((item) => typeof item === 'string' && ASSISTANT_TOOL_NAMES.has(item))
        .slice(0, 10);
      return validated.length > 0 ? validated : null;
    }
    return null;
  }

  // Reject nested objects outright
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return null;
  }

  // Reject any arrays not explicitly handled above
  if (Array.isArray(value)) {
    return null;
  }

  if (key === 'category_guess' && typeof value === 'string' && /^[\p{L}0-9 ._-]{1,40}$/u.test(value)) {
    return value;
  }

  // Unknown key or invalid type
  return null;
}

const SENSITIVE_VALUE_KEY = /^(code|otp|password|loginhint|login_hint|email|phone|phone_number)$/i;

// UUID regex: 8-4-4-4-12 hex pattern
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const logger = new Logger('SiteEventMetadata');

export function isAuthSiteEventType(eventType: string): boolean {
  return eventType.startsWith('auth_');
}

export function isAssistantSiteEventType(eventType: string): boolean {
  return eventType.startsWith('assistant.');
}

export function isReorderSiteEventType(eventType: string): boolean {
  return eventType.startsWith('orders.reorder.');
}

/** Keys whose values are kept only if they are strict UUIDs (dropped otherwise). */
export function uuidIdKeysForEventType(eventType: string): ReadonlySet<string> {
  if (isAssistantSiteEventType(eventType)) return ASSISTANT_UUID_ID_KEYS;
  if (isReorderSiteEventType(eventType)) return REORDER_UUID_ID_KEYS;
  if (eventType === 'rental_renter_reported_returned') return RENTAL_RETURN_UUID_KEYS;
  if (eventType.startsWith('exports_seller')) return EXPORT_SELLER_UUID_KEYS;
  return NO_UUID_ID_KEYS;
}

function isUuidValue(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function filterAuthEventMetadata(
  metadata: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (AUTH_METADATA_ALLOWLIST.has(key)) {
      out[key] = value;
    }
  }
  return out;
}

export function filterAssistantEventMetadata(
  metadata: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    const validated = validateAssistantValue(key, value);
    if (validated !== null) {
      out[key] = validated;
    }
  }
  return out;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function looksLikeEmail(value: string): boolean {
  const s = value.trim();
  if (!s.includes('@')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(s);
}

export function looksLikePhone(value: string): boolean {
  return digitsOnly(value).length >= 7;
}

function looksLikeShortCode(value: string): boolean {
  const s = value.trim();
  return /^\d{4,8}$/.test(s);
}

export function valueLooksLikePii(
  key: string,
  value: unknown,
  isServerEvent: boolean,
  uuidIdKeys: ReadonlySet<string> = NO_UUID_ID_KEYS
): boolean {
  if (typeof value !== 'string') return false;
  if (SENSITIVE_VALUE_KEY.test(key)) return true;
  // For server events, allow specific ID keys even if they contain digits
  if (isServerEvent && SERVER_EVENT_ID_ALLOWLIST.has(key)) return false;
  // Assistant thread_id/target_id/order_id and reorder orderId: keep only strict
  // UUIDs (they would otherwise fail the ≥7-digit phone heuristic); drop anything else.
  if (uuidIdKeys.has(key)) {
    return !isUuidValue(value);
  }
  if (key === 'reported_at' && !Number.isNaN(Date.parse(value))) return false;
  if (looksLikeEmail(value)) return true;
  if (looksLikePhone(value)) return true;
  if (looksLikeShortCode(value)) return true;
  return false;
}

export function stripPiiFromMetadata(
  metadata: Record<string, unknown>,
  isServerEvent: boolean,
  uuidIdKeys: ReadonlySet<string> = NO_UUID_ID_KEYS
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (valueLooksLikePii(key, value, isServerEvent, uuidIdKeys)) {
      logger.warn(`Dropping PII-like key "${key}" from site_event metadata`);
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = stripPiiFromMetadata(value as Record<string, unknown>, isServerEvent, uuidIdKeys);
      continue;
    }
    out[key] = value;
  }
  return out;
}

const STORE_PAGE_VIEW_PLATFORMS = new Set(['ios', 'android', 'web']);
const STORE_PAGE_VIEW_SOURCE = /^[a-z0-9_.-]{1,40}$/i;

/**
 * store.page_viewed: keep only platform (ios | android | web) and a short
 * token source (e.g. qr, share, boost). Anything else is dropped.
 */
export function filterStorePageViewMetadata(
  metadata: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const platform =
    typeof metadata.platform === 'string'
      ? metadata.platform.trim().toLowerCase()
      : '';
  if (STORE_PAGE_VIEW_PLATFORMS.has(platform)) out.platform = platform;
  const source =
    typeof metadata.source === 'string' ? metadata.source.trim() : '';
  if (STORE_PAGE_VIEW_SOURCE.test(source)) out.source = source;
  return out;
}

const FOR_BUSINESS_EVENT_TYPES: ReadonlySet<string> = new Set([
  'for_business.page_viewed',
  'for_business.cta_clicked',
]);

/** Max stored length per /for-business metadata key. Longer values are truncated. */
const FOR_BUSINESS_MAX_LENGTHS: Record<string, number> = {
  utm_source: 100,
  utm_medium: 100,
  utm_campaign: 150,
  utm_content: 150,
  utm_term: 150,
  fbclid: 255,
  referrer: 255,
  locale: 10,
  market: 2,
  cta_location: 40,
  target_intent: 40,
};
const FOR_BUSINESS_CTA_ONLY_KEYS: ReadonlySet<string> = new Set([
  'cta_location',
  'target_intent',
]);
const FOR_BUSINESS_TOKEN = /^[a-z0-9_.:-]+$/;
const FOR_BUSINESS_LOCALE = /^[a-z]{2}(-[a-z]{2})?$/;

export function isForBusinessSiteEventType(eventType: string): boolean {
  return FOR_BUSINESS_EVENT_TYPES.has(eventType);
}

function cleanForBusinessString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // Drop control characters, collapse whitespace, trim.
  const cleaned = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, max);
}

/** Referrer: keep only origin + path (no query or fragment, which may carry PII). */
function cleanForBusinessReferrer(value: unknown): string | null {
  const raw = cleanForBusinessString(value, 2048);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return (url.origin + url.pathname).slice(0, FOR_BUSINESS_MAX_LENGTHS.referrer);
  } catch {
    return null;
  }
}

/**
 * /for-business events: keep only the allowlisted attribution keys, each a
 * bounded string. cta_location and target_intent are kept only on
 * for_business.cta_clicked. Emails, phone-like values and unknown keys are dropped.
 */
export function filterForBusinessEventMetadata(
  eventType: string,
  metadata: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const isCta = eventType === 'for_business.cta_clicked';
  for (const [key, max] of Object.entries(FOR_BUSINESS_MAX_LENGTHS)) {
    if (!(key in metadata)) continue;
    if (FOR_BUSINESS_CTA_ONLY_KEYS.has(key) && !isCta) continue;
    if (key === 'referrer') {
      const ref = cleanForBusinessReferrer(metadata.referrer);
      if (ref) out.referrer = ref;
      continue;
    }
    // Format-checked keys are validated in full; never truncate them into a valid value.
    const formatChecked =
      key === 'locale' || key === 'market' || FOR_BUSINESS_CTA_ONLY_KEYS.has(key);
    const cleaned = cleanForBusinessString(
      metadata[key],
      formatChecked ? 64 : max
    );
    if (!cleaned || (formatChecked && cleaned.length > max)) continue;
    if (key === 'locale') {
      const locale = cleaned.toLowerCase().replace('_', '-');
      if (FOR_BUSINESS_LOCALE.test(locale)) {
        out.locale = locale.slice(0, 2);
      }
      continue;
    }
    if (key === 'market') {
      const market = cleaned.toUpperCase();
      if (/^[A-Z]{2}$/.test(market)) out.market = market;
      continue;
    }
    if (FOR_BUSINESS_CTA_ONLY_KEYS.has(key)) {
      const token = cleaned.toLowerCase();
      if (FOR_BUSINESS_TOKEN.test(token)) out[key] = token;
      continue;
    }
    if (looksLikeEmail(cleaned)) continue;
    // Pure phone-like values (digits and phone punctuation, 7+ digits) are dropped.
    if (/^[+\d\s().-]+$/.test(cleaned) && looksLikePhone(cleaned)) continue;
    out[key] = cleaned;
  }
  return out;
}

export function normalizeSiteEventMetadata(
  eventType: string,
  metadata: Record<string, unknown> | undefined,
  viewerType: string
): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object') return {};
  if (isForBusinessSiteEventType(eventType)) {
    // Allowlisted + validated above; fbclid / UTM campaign ids legitimately
    // contain 7+ digits, so the generic phone heuristic is not applied.
    return filterForBusinessEventMetadata(eventType, metadata);
  }
  if (eventType === 'store.page_viewed') {
    return stripPiiFromMetadata(
      filterStorePageViewMetadata(metadata),
      viewerType === 'server'
    );
  }
  const isServerEvent = viewerType === 'server';
  const isAssistantEvent = isAssistantSiteEventType(eventType);
  let base: Record<string, unknown>;
  if (isAuthSiteEventType(eventType)) {
    base = filterAuthEventMetadata(metadata);
  } else if (isAssistantEvent) {
    base = filterAssistantEventMetadata(metadata);
  } else {
    base = { ...metadata };
  }
  return stripPiiFromMetadata(base, isServerEvent, uuidIdKeysForEventType(eventType));
}
