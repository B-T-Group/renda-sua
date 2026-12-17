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
  cities?: Array<{ key: string; radius: number; distance_unit: 'kilometer' }>;
  regions?: Array<{ key: string }>;
  location_types: Array<'home' | 'recent'>;
}

export interface MetaTargeting {
  geo_locations: MetaGeoTargeting;
  age_min: number;
  publisher_platforms: Array<'facebook' | 'instagram'>;
  /** 0: Advantage+ audience off. Location is never widened either way. */
  targeting_automation: { advantage_audience: 0 | 1 };
}

export interface CreateCampaignInput {
  name: string;
  /** Optional hard cap in CAD cents (Meta's minimum applies; see BoostMetaService). */
  spendCapMinor?: number;
}

export interface CreateAdSetInput {
  name: string;
  campaignId: string;
  lifetimeBudgetMinor: number;
  startTime: string;
  endTime: string;
  targeting: MetaTargeting;
}

export interface LinkCard {
  link: string;
  imageHash: string;
  name?: string;
  description?: string;
}

export interface CreateCreativeInput {
  name: string;
  format: 'image' | 'carousel';
  link: string;
  message: string;
  headline: string;
  description?: string | null;
  callToAction: 'ORDER_NOW' | 'SHOP_NOW' | 'LEARN_MORE';
  /** One card for image, 2-10 for carousel. */
  cards: LinkCard[];
}

export interface CreateAdInput {
  name: string;
  adSetId: string;
  creativeId: string;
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
  uploadImage(input: { bytesBase64: string; name: string }): Promise<{ hash: string }>;
  createCreative(input: CreateCreativeInput): Promise<{ id: string }>;
  createAd(input: CreateAdInput): Promise<{ id: string }>;
  setStatus(objectId: string, status: MetaWritableStatus): Promise<void>;
  /** Starts delivery (spends money). Only for paid, ops-approved boosts. */
  activate(objectId: string): Promise<void>;
  /** Moves an ad set's schedule (activation and extend). */
  updateAdSetSchedule(adSetId: string, startTime: string | null, endTime: string): Promise<void>;
  getAdStatuses(adIds: string[]): Promise<MetaAdStatus[]>;
  getCampaignInsightsDaily(campaignId: string, since: string, until: string): Promise<MetaInsightsRow[]>;
  /** Lifetime totals (reach is de-duplicated by Meta, so it can't be summed from days). */
  getCampaignInsightsTotal(campaignId: string): Promise<MetaInsightsRow | null>;
  searchGeoLocation(input: { q: string; countryCode: string; type: 'city' | 'region' }): Promise<MetaGeoSearchResult[]>;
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
