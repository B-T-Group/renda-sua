/**
 * Meta Marketing API client used by boost ads.
 *
 * SPENDING SAFETY: every create call is made with status PAUSED. The only way to start delivery
 * is activate(), called solely by BoostPaymentService.activate (ops endpoint, paid boosts only).
 */
export const META_MARKETING_CLIENT = Symbol('META_MARKETING_CLIENT');

/** Statuses this client may ever write. ACTIVE is intentionally absent. */
export type MetaWritableStatus = 'PAUSED' | 'ARCHIVED' | 'DELETED';

export interface MetaGeoTargeting {
  custom_locations?: Array<{ latitude: number; longitude: number; radius: number; distance_unit: 'kilometer' }>;
  cities?: Array<{ key: string; radius?: number; distance_unit?: 'kilometer' }>;
  regions?: Array<{ key: string }>;
  location_types: Array<'home' | 'recent'>;
}

export interface MetaTargeting {
  geo_locations: MetaGeoTargeting;
  age_min: number;
  age_max: number;
  /** Same as the template ad set (Advantage+ placements, no publisher_platforms). */
  brand_safety_content_filter_levels: string[];
  /**
   * 1 as in Samuel's template: Advantage+ audience may widen age/interests, but location stays a
   * hard control in Meta, so the radius around the store is never widened.
   */
  targeting_automation: { advantage_audience: 0 | 1 };
  /**
   * Omitted: Advantage+ placements (Facebook, Instagram, ...). ['facebook'] when no Instagram
   * account is configured, because Meta refuses ads on Instagram placements without one.
   */
  publisher_platforms?: Array<'facebook'>;
}

export interface CreateCampaignInput {
  name: string;
  /** Catalog the Sales campaign promotes (promoted_object.product_catalog_id). */
  productCatalogId: string;
  /** Optional hard cap in CAD cents (Meta's minimum applies; see BoostMetaService). */
  spendCapMinor?: number;
}

/**
 * Catalog ad set promoted object: the product set (required on a Sales campaign that
 * already has product_catalog_id) plus the app CONTENT_VIEW conversion, as in the template.
 */
export interface MetaAppPromotedObject {
  product_set_id: string;
  application_id: string;
  custom_event_type: 'CONTENT_VIEW';
  object_store_urls: string[];
}

export interface CreateAdSetInput {
  name: string;
  campaignId: string;
  lifetimeBudgetMinor: number;
  startTime: string;
  endTime: string;
  targeting: MetaTargeting;
  promotedObject: MetaAppPromotedObject;
}

export interface CreateProductSetInput {
  catalogId: string;
  name: string;
  /** Meta product set filter rule, e.g. { custom_label_0: { eq: businessId } }. */
  filter: Record<string, unknown>;
}

/** Catalog (dynamic carousel) creative copied from the template ad. */
export interface CreateCatalogCreativeInput {
  name: string;
  productSetId: string;
  /** "See more" / fallback link (the boosted store page). */
  link: string;
  /** Primary text; may use catalog placeholders such as {{product.name}}. */
  message: string;
  /** Card headline; may use catalog placeholders. */
  headline: string;
  callToAction: 'ORDER_NOW';
  /** Meta app id for the app deep link (template_url_spec.config.app_id). */
  appId: string;
  /** Query string appended to every product URL (UTM tags). */
  urlTags?: string;
}

export interface CreateAdInput {
  name: string;
  adSetId: string;
  creativeId: string;
}

export interface MetaCatalogProduct {
  id: string;
  retailer_id: string;
  name?: string;
}

export interface MetaAdStatus {
  id: string;
  effective_status: string;
  ad_review_feedback?: Record<string, unknown> | null;
}

export interface MetaInsightsRow {
  date_start: string;
  date_stop: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  spend?: string;
  cpc?: string;
}

export interface MetaGeoSearchResult {
  key: string;
  name: string;
  type: string;
  country_code?: string;
  region?: string;
}

export interface MetaMarketingClient {
  /** 'stub' never calls Meta; 'graph' is the real Marketing API. */
  readonly kind: 'stub' | 'graph';
  createCampaign(input: CreateCampaignInput): Promise<{ id: string }>;
  createAdSet(input: CreateAdSetInput): Promise<{ id: string }>;
  /** Catalog product set (no spend). */
  createProductSet(input: CreateProductSetInput): Promise<{ id: string }>;
  /** Read only: catalog products matching a product set filter (to refuse empty boosts). */
  findCatalogProducts(input: { catalogId: string; filter: Record<string, unknown>; limit: number }): Promise<MetaCatalogProduct[]>;
  createCatalogCreative(input: CreateCatalogCreativeInput): Promise<{ id: string }>;
  createAd(input: CreateAdInput): Promise<{ id: string }>;
  setStatus(objectId: string, status: MetaWritableStatus): Promise<void>;
  /** Starts delivery (spends money). Only for paid, ops-approved boosts. */
  activate(objectId: string): Promise<void>;
  /** Replaces an ad set's targeting (resume: Facebook-only placements when no Instagram account). */
  updateAdSetTargeting(adSetId: string, targeting: MetaTargeting): Promise<void>;
  /** Moves an ad set's schedule (activation and extend). */
  updateAdSetSchedule(adSetId: string, startTime: string | null, endTime: string): Promise<void>;
  getAdStatuses(adIds: string[]): Promise<MetaAdStatus[]>;
  getCampaignInsightsDaily(campaignId: string, since: string, until: string): Promise<MetaInsightsRow[]>;
  /** Lifetime totals (reach is de-duplicated by Meta, so it can't be summed from days). */
  getCampaignInsightsTotal(campaignId: string): Promise<MetaInsightsRow | null>;
  searchGeoLocation(input: { q: string; countryCode: string; type: 'city' | 'region' }): Promise<MetaGeoSearchResult[]>;
  /** Read only: signed Meta preview iframe (GET /{adId}/previews), no Facebook login needed; null when missing / invalid / Meta error. Never throws. */
  getAdPreviewIframe(adId: string, adFormat?: MetaAdPreviewFormat): Promise<MetaAdPreviewIframe | null>;
}

/** Ad preview placements supported by GET /{adId}/previews that we use. */
export type MetaAdPreviewFormat = 'MOBILE_FEED_STANDARD' | 'DESKTOP_FEED_STANDARD' | 'INSTAGRAM_STANDARD';

/** Signed preview iframe URL (https, *.facebook.com) plus the iframe size Meta suggests. */
export interface MetaAdPreviewIframe {
  url: string;
  width: number | null;
  height: number | null;
}

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly code?: number,
    readonly subcode?: number,
    readonly isTransient = false,
    readonly isRateLimit = false,
    readonly httpStatus?: number,
    readonly fbtraceId?: string
  ) {
    super(message);
    this.name = 'MetaApiError';
  }
}

/** Graph error codes for throttling (app, account, user, ads management, BUC). */
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80003, 80004, 80014]);

export function isMetaRateLimitCode(code?: number): boolean {
  return code !== undefined && RATE_LIMIT_CODES.has(code);
}
