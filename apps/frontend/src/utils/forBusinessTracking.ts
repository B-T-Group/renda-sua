import { environment } from '../config/environment';
import { getOrCreateRsAnonymousId } from './rsAnonymousId';
import { capturePostHogEvent } from './posthog';

/**
 * First-party tracking for the public /for-business merchant landing page
 * (backend events from PR #1320). Anonymous ad visitors are included.
 */

export const FOR_BUSINESS_PAGE_VIEWED = 'for_business.page_viewed' as const;
export const FOR_BUSINESS_CTA_CLICKED = 'for_business.cta_clicked' as const;
export const FOR_BUSINESS_TARGET_INTENT = 'business_sell' as const;

export const ATTRIBUTION_PARAM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
] as const;

export type AttributionParamKey = (typeof ATTRIBUTION_PARAM_KEYS)[number];
export type ForBusinessAttribution = Partial<Record<AttributionParamKey, string>>;

export type ForBusinessMetadata = ForBusinessAttribution & {
  referrer?: string;
  locale?: string;
  market?: string;
  cta_location?: string;
  target_intent?: string;
};

const ATTRIBUTION_STORAGE_KEY = 'rs_for_business_attribution';
const MAX_PARAM_LENGTH = 255;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function safeSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Read utm_* / fbclid from a query string (leading "?" optional). */
export function readAttributionFromSearch(search: string): ForBusinessAttribution {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const out: ForBusinessAttribution = {};
  for (const key of ATTRIBUTION_PARAM_KEYS) {
    const value = params.get(key)?.trim();
    if (value) out[key] = value.slice(0, MAX_PARAM_LENGTH);
  }
  return out;
}

/**
 * Attribution for this visit: URL params win and are remembered for the tab
 * session, so a later CTA click still carries the ad params even if the URL
 * changed. Falls back to the remembered values when the URL has none.
 */
export function getForBusinessAttribution(
  search: string,
  storage: StorageLike | null = safeSessionStorage()
): ForBusinessAttribution {
  const fromUrl = readAttributionFromSearch(search);
  if (Object.keys(fromUrl).length > 0) {
    try {
      storage?.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(fromUrl));
    } catch {
      // Storage unavailable: URL params still work for this page.
    }
    return fromUrl;
  }
  try {
    const raw = storage?.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: ForBusinessAttribution = {};
    for (const key of ATTRIBUTION_PARAM_KEYS) {
      const value = parsed?.[key];
      if (typeof value === 'string' && value.trim()) {
        out[key] = value.trim().slice(0, MAX_PARAM_LENGTH);
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** /signup?intent=business_sell with the ad attribution params preserved. */
export function buildBusinessSignupHref(
  attribution: ForBusinessAttribution,
  intent: string = FOR_BUSINESS_TARGET_INTENT
): string {
  const params = new URLSearchParams();
  params.set('intent', intent);
  for (const key of ATTRIBUTION_PARAM_KEYS) {
    const value = attribution[key];
    if (value) params.set(key, value);
  }
  return `/signup?${params.toString()}`;
}

export function buildForBusinessMetadata(input: {
  attribution: ForBusinessAttribution;
  referrer?: string | null;
  locale?: string | null;
  market?: string | null;
  ctaLocation?: string;
}): ForBusinessMetadata {
  const metadata: ForBusinessMetadata = { ...input.attribution };
  const referrer = input.referrer?.trim();
  if (referrer) metadata.referrer = referrer;
  const locale = input.locale?.trim().toLowerCase().slice(0, 2);
  if (locale && /^[a-z]{2}$/.test(locale)) metadata.locale = locale;
  const market = input.market?.trim().toUpperCase();
  if (market && /^[A-Z]{2}$/.test(market)) metadata.market = market;
  if (input.ctaLocation) {
    metadata.cta_location = input.ctaLocation;
    metadata.target_intent = FOR_BUSINESS_TARGET_INTENT;
  }
  return metadata;
}

/**
 * Fire-and-forget POST /track-site-event with keepalive so navigation is never
 * delayed or cancelled. Never throws.
 */
export function postForBusinessSiteEvent(
  eventType: typeof FOR_BUSINESS_PAGE_VIEWED | typeof FOR_BUSINESS_CTA_CLICKED,
  metadata: ForBusinessMetadata
): void {
  try {
    capturePostHogEvent(eventType, { ...metadata });
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Anonymous-Id': getOrCreateRsAnonymousId(),
    };
    void fetch(`${environment.apiUrl}/track-site-event`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ eventType, metadata }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics must never break the page.
  }
}

type FbqFn = (command: 'track', event: string, params?: Record<string, unknown>) => void;

/** Meta Pixel Lead on a business-signup CTA click. No-op when the pixel is absent. */
export function trackMetaLead(ctaLocation: string): void {
  try {
    const fbq = (window as unknown as { fbq?: FbqFn }).fbq;
    if (typeof fbq !== 'function') return;
    fbq('track', 'Lead', {
      content_name: 'for_business',
      content_category: ctaLocation,
    });
  } catch {
    // Ignore pixel failures.
  }
}

/** StrictMode mounts effects twice; drop a repeat page view within this window. */
export const PAGE_VIEW_DEDUPE_MS = 2000;
let lastPageViewAt = 0;

export function shouldSendForBusinessPageView(now: number = Date.now()): boolean {
  if (now - lastPageViewAt < PAGE_VIEW_DEDUPE_MS) return false;
  lastPageViewAt = now;
  return true;
}

export function resetForBusinessPageViewGuard(): void {
  lastPageViewAt = 0;
}
