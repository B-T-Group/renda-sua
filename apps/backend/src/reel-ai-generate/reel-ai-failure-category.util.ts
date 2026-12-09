import type { VideoGenerationErrorCategory } from './video-generation/video-generation.types';

/** Max user-initiated retries after the original failed attempt (4 attempts total). */
export const MAX_AI_GENERATION_RETRIES = 3;

export const CLIENT_REEL_FAILURE_CATEGORIES = [
  'provider_quota',
  'provider_unavailable',
  'content_rejected',
  'other',
] as const;

export type ClientReelFailureCategory =
  (typeof CLIENT_REEL_FAILURE_CATEGORIES)[number];

const QUOTA_MESSAGE_RE =
  /quota|resource_exhausted|resource exhausted|prepayment|prepaid|credits? (are )?deplet|billing|insufficient.?credit|payment required/i;

const CONTENT_MESSAGE_RE =
  /safety|blocked|policy|invalid (argument|request)|unsupported|not supported/i;

const UNAVAILABLE_MESSAGE_RE =
  /unavailable|temporarily|deadline|timed? out|timeout|throttl|too many|rate limit|internal/i;

/**
 * Resolve a provider/internal failure category, filling gaps from the raw
 * message (e.g. Gemini prepaid-credit text that is not tagged as quota).
 */
export function classifyVideoGenerationFailure(input: {
  category?: string | null;
  message?: string | null;
}): VideoGenerationErrorCategory {
  const fromCategory = asInternalCategory(input.category);
  const fromMessage = classifyFailureMessage(input.message);
  if (fromCategory === 'QUOTA_EXCEEDED' || fromMessage === 'QUOTA_EXCEEDED') {
    return 'QUOTA_EXCEEDED';
  }
  if (fromCategory) return fromCategory;
  return fromMessage;
}

export function toClientReelFailureCategory(
  category: VideoGenerationErrorCategory
): ClientReelFailureCategory {
  if (category === 'QUOTA_EXCEEDED') return 'provider_quota';
  if (
    category === 'RATE_LIMITED' ||
    category === 'PROVIDER_UNAVAILABLE' ||
    category === 'TIMEOUT' ||
    category === 'AUTHENTICATION_ERROR'
  ) {
    return 'provider_unavailable';
  }
  if (
    category === 'INVALID_REQUEST' ||
    category === 'UNSUPPORTED_CONFIGURATION'
  ) {
    return 'content_rejected';
  }
  return 'other';
}

export function isBillingOrQuotaFailure(
  category: VideoGenerationErrorCategory
): boolean {
  return category === 'QUOTA_EXCEEDED';
}

export function classifyFailureMessage(
  message?: string | null
): VideoGenerationErrorCategory {
  const text = message?.trim() ?? '';
  if (!text) return 'UNKNOWN_PROVIDER_ERROR';
  if (QUOTA_MESSAGE_RE.test(text)) return 'QUOTA_EXCEEDED';
  if (CONTENT_MESSAGE_RE.test(text)) return 'INVALID_REQUEST';
  if (UNAVAILABLE_MESSAGE_RE.test(text)) {
    if (/timed? out|timeout|deadline/i.test(text)) return 'TIMEOUT';
    if (/throttl|too many|rate limit/i.test(text)) return 'RATE_LIMITED';
    return 'PROVIDER_UNAVAILABLE';
  }
  return 'UNKNOWN_PROVIDER_ERROR';
}

function asInternalCategory(
  value?: string | null
): VideoGenerationErrorCategory | null {
  switch (value) {
    case 'QUOTA_EXCEEDED':
    case 'RATE_LIMITED':
    case 'PROVIDER_UNAVAILABLE':
    case 'TIMEOUT':
    case 'INVALID_REQUEST':
    case 'UNSUPPORTED_CONFIGURATION':
    case 'AUTHENTICATION_ERROR':
    case 'UNKNOWN_PROVIDER_ERROR':
      return value;
    default:
      return null;
  }
}
