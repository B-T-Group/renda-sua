import { normalizeCountryCode } from '../country-currency/country-currency.util';
import type { MetaAppPromotedObject, MetaGeoTargeting, MetaTargeting } from '../meta-marketing/meta-marketing.types';

/** Meta limits: custom_locations radius 1-80 km; city radius 17-80 km. */
export const META_MIN_RADIUS_KM = 1;
export const META_MAX_RADIUS_KM = 80;
export const META_MIN_CITY_RADIUS_KM = 17;
/**
 * Meta's campaign spend_cap has a minimum (about USD 100). Below it we rely on the ad set
 * lifetime budget (never exceeded) plus our own spend guard, and send no spend_cap.
 */
export const META_MIN_CAMPAIGN_SPEND_CAP_CAD = 140;
/** Default adult targeting. Alcohol is excluded from boosts in the MVP, so no 21+ rule is needed. */
export const BOOST_AGE_MIN = 18;

export interface BoostAddress {
  city?: string | null;
  state?: string | null;
  country?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
}

export function clampRadiusKm(km: number, min = META_MIN_RADIUS_KM): number {
  const n = Math.round(Number(km) || 10);
  return Math.min(META_MAX_RADIUS_KM, Math.max(min, n));
}

export function addressCoordinates(addr?: BoostAddress | null): { latitude: number; longitude: number } | null {
  if (!addr || addr.latitude == null || addr.longitude == null) return null;
  const latitude = Number(addr.latitude);
  const longitude = Number(addr.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

/** Radius around the store's pin; null when the address has no usable coordinates. */
export function radiusGeoTargeting(addr: BoostAddress | null | undefined, radiusKm: number): MetaGeoTargeting | null {
  const coords = addressCoordinates(addr);
  if (!coords) return null;
  return {
    custom_locations: [{ ...coords, radius: clampRadiusKm(radiusKm), distance_unit: 'kilometer' }],
    location_types: ['home', 'recent'],
  };
}

export function cityGeoTargeting(cityKey: string, radiusKm: number): MetaGeoTargeting {
  return {
    cities: [{ key: cityKey, radius: clampRadiusKm(radiusKm, META_MIN_CITY_RADIUS_KM), distance_unit: 'kilometer' }],
    location_types: ['home', 'recent'],
  };
}

/** Whole-city targeting ("current city only" in Meta: omit radius and distance_unit). */
export function wholeCityGeoTargeting(cityKey: string): MetaGeoTargeting {
  return {
    cities: [{ key: cityKey }],
    location_types: ['home', 'recent'],
  };
}

export function regionGeoTargeting(regionKey: string): MetaGeoTargeting {
  return { regions: [{ key: regionKey }], location_types: ['home', 'recent'] };
}

/** Template ages (Samuel's "Generic Sales Campaign" ad set). */
export const BOOST_AGE_MAX = 65;
/** Template brand safety (Facebook and Audience Network, relaxed). */
export const BOOST_BRAND_SAFETY = ['FACEBOOK_RELAXED', 'AN_RELAXED'];

/**
 * Template targeting for everyone in the boost area: no app_install_state (people without the
 * app see the ad too), no WhatsApp subscriber audience, Advantage+ placements. Location is a hard
 * control in Meta, so Advantage+ audience never widens the area; it is never country-wide.
 */
export function buildBoostTargeting(geo: MetaGeoTargeting, options: { facebookOnly?: boolean } = {}): MetaTargeting {
  return {
    geo_locations: geo,
    age_min: BOOST_AGE_MIN,
    age_max: BOOST_AGE_MAX,
    brand_safety_content_filter_levels: [...BOOST_BRAND_SAFETY],
    targeting_automation: { advantage_audience: 1 },
    ...(options.facebookOnly ? { publisher_platforms: ['facebook' as const] } : {}),
  };
}

/** True when no Rendasua Instagram account is configured (META_INSTAGRAM_USER_ID empty). */
export function boostFacebookOnly(instagramUserId?: string | null): boolean {
  return !instagramUserId || !instagramUserId.trim();
}

/**
 * Targeting for an ad set created earlier: keep its stored area/ages and add Facebook-only
 * placements. Returns null when nothing needs to change (not Facebook-only, or already so).
 */
export function facebookOnlyResumeTargeting(
  stored: MetaTargeting | null | undefined,
  facebookOnly: boolean
): MetaTargeting | null {
  if (!facebookOnly || !stored?.geo_locations) return null;
  if (stored.publisher_platforms?.length === 1 && stored.publisher_platforms[0] === 'facebook') return null;
  return { ...stored, publisher_platforms: ['facebook'] };
}

/** Sales catalog ad set: product set is required; app CONTENT_VIEW matches the template. */
export function boostAdSetPromotedObject(
  productSetId: string,
  appId: string,
  appStoreUrls: string[]
): MetaAppPromotedObject {
  return {
    product_set_id: productSetId,
    application_id: appId,
    custom_event_type: 'CONTENT_VIEW',
    object_store_urls: appStoreUrls,
  };
}

export function boostCountryCode(addr?: BoostAddress | null): string | null {
  return normalizeCountryCode(addr?.country ?? null);
}

/** Store page link with UTM tags (restaurants open on their menu). */
export function boostStoreLink(params: {
  origin: string;
  locationId: string;
  boostId: string;
  isRestaurant?: boolean | null;
  content?: string | null;
}): string {
  const url = new URL(`/store/${encodeURIComponent(params.locationId)}`, params.origin.replace(/\/$/, '') + '/');
  if (params.isRestaurant) url.searchParams.set('menu', 'food');
  url.searchParams.set('utm_source', 'meta');
  url.searchParams.set('utm_medium', 'paid');
  url.searchParams.set('utm_campaign', `boost_${params.boostId}`);
  if (params.content) url.searchParams.set('utm_content', params.content);
  return url.toString();
}

/** Meta object names carry the boost and the business (vendor) id: Developer Policy 10.5 tagging. */
export function boostMetaName(kind: 'campaign' | 'adset' | 'creative' | 'ad' | 'productset', p: { boostId: string; businessId: string; businessName: string; suffix?: string }): string {
  const name = (p.businessName || 'Business').replace(/\s+/g, ' ').trim().slice(0, 60);
  return [`Rendasua boost ${kind}`, `${name} on Rendasua`, `boost:${p.boostId}`, `vendor_id:${p.businessId}`, p.suffix]
    .filter(Boolean)
    .join(' | ')
    .slice(0, 390);
}

/** Map Meta ad effective statuses onto a boost decision. */
export function reviewOutcome(statuses: string[]): 'rejected' | 'active' | 'pending' | 'unknown' {
  if (statuses.length === 0) return 'unknown';
  if (statuses.every((s) => s === 'DISAPPROVED')) return 'rejected';
  if (statuses.some((s) => s === 'ACTIVE')) return 'active';
  if (statuses.some((s) => s === 'PENDING_REVIEW' || s === 'IN_PROCESS' || s === 'PREAPPROVED')) return 'pending';
  return 'unknown';
}

/** Short reason from ad_review_feedback ({ global: { POLICY: "text" } }). */
export function reviewFeedbackReason(feedback?: Record<string, unknown> | null): string | null {
  const global = (feedback?.global ?? null) as Record<string, unknown> | null;
  if (!global) return null;
  const texts = Object.values(global).map((v) => String(v)).filter(Boolean);
  return texts.length ? texts.join(' ').slice(0, 1000) : null;
}
