import { Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosInstance } from 'axios';
import { createHmac } from 'crypto';
import type { MetaMarketingConfig } from '../config/configuration';
import {
  type CreateAdInput,
  type CreateAdSetInput,
  type CreateCampaignInput,
  type CreateCatalogCreativeInput,
  type CreateProductSetInput,
  type MetaCatalogProduct,
  isMetaRateLimitCode,
  MetaAdStatus,
  MetaApiError,
  MetaGeoSearchResult,
  MetaInsightsRow,
  type MetaAdPreviewFormat,
  type MetaAdPreviewIframe,
  type MetaMarketingClient,
  type MetaTargeting,
  type MetaWritableStatus,
} from './meta-marketing.types';

const MAX_ATTEMPTS = 3;
const AD_STATUS_CONCURRENCY = 5;
const WRITABLE: ReadonlySet<string> = new Set(['PAUSED', 'ARCHIVED', 'DELETED']);

export function normalizeAdAccountId(id: string): string {
  const trimmed = (id || '').trim();
  return trimmed.startsWith('act_') ? trimmed : `act_${trimmed}`;
}

/**
 * Real Marketing API client (system-user token). Creates objects PAUSED only; never sends
 * status=ACTIVE. Retries transient and throttling errors with backoff.
 */
export class GraphMetaMarketingClient implements MetaMarketingClient {
  readonly kind = 'graph' as const;
  private readonly logger = new Logger(GraphMetaMarketingClient.name);
  private readonly http: AxiosInstance;
  private readonly account: string;

  constructor(
    private readonly config: MetaMarketingConfig,
    http?: AxiosInstance,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
  ) {
    this.account = normalizeAdAccountId(config.adAccountId);
    this.http =
      http ??
      axios.create({ baseURL: `https://graph.facebook.com/${config.apiVersion}`, timeout: 30000 });
  }

  async createCampaign(input: CreateCampaignInput): Promise<{ id: string }> {
    return this.post(`/${this.account}/campaigns`, campaignPayload(input));
  }

  async createAdSet(input: CreateAdSetInput): Promise<{ id: string }> {
    return this.post(`/${this.account}/adsets`, adSetPayload(input));
  }

  async createProductSet(input: CreateProductSetInput): Promise<{ id: string }> {
    // Product sets have no status and never spend; post() only guards status when present.
    return this.post(`/${input.catalogId}/product_sets`, productSetPayload(input));
  }

  async findCatalogProducts(input: { catalogId: string; filter: Record<string, unknown>; limit: number }): Promise<MetaCatalogProduct[]> {
    const res = await this.request<{ data?: MetaCatalogProduct[] }>('get', `/${input.catalogId}/products`, undefined, {
      fields: 'id,retailer_id,name',
      filter: JSON.stringify(input.filter),
      limit: input.limit,
    });
    return res?.data ?? [];
  }

  async createCatalogCreative(input: CreateCatalogCreativeInput): Promise<{ id: string }> {
    return this.post(
      `/${this.account}/adcreatives`,
      catalogCreativePayload(input, { pageId: this.config.pageId, instagramUserId: this.config.instagramUserId })
    );
  }

  async createAd(input: CreateAdInput): Promise<{ id: string }> {
    return this.post(`/${this.account}/ads`, adPayload(input));
  }

  async setStatus(objectId: string, status: MetaWritableStatus): Promise<void> {
    if (!WRITABLE.has(status)) throw new Error(`Refusing to set Meta status ${status}`);
    await this.request('post', `/${objectId}`, { status });
  }

  async activate(objectId: string): Promise<void> {
    this.logger.warn(`Activating Meta object ${objectId} (boost delivery starts, real spend)`);
    await this.request('post', `/${objectId}`, { status: 'ACTIVE' });
  }

  async updateAdSetTargeting(adSetId: string, targeting: MetaTargeting): Promise<void> {
    await this.request('post', `/${adSetId}`, { targeting });
  }

  async updateAdSetSchedule(adSetId: string, startTime: string | null, endTime: string): Promise<void> {
    await this.request('post', `/${adSetId}`, { ...(startTime ? { start_time: startTime } : {}), end_time: endTime });
  }

  /**
   * Reads each ad on its own (GET /{ad-id}). The batch form (GET /?ids=...) is rejected by Meta
   * ("The ids query parameter is deprecated in v26.0+"), which broke the review sync in prod.
   * A single ad that cannot be read is logged and skipped; if every requested ad fails, the
   * error is rethrown so the caller does not treat the boost as having no statuses.
   */
  async getAdStatuses(adIds: string[]): Promise<MetaAdStatus[]> {
    const ids = [...new Set(adIds.filter(Boolean))].slice(0, 50);
    if (ids.length === 0) return [];
    const out: MetaAdStatus[] = [];
    let failures = 0;
    let lastError: unknown;
    for (let i = 0; i < ids.length; i += AD_STATUS_CONCURRENCY) {
      const chunk = ids.slice(i, i + AD_STATUS_CONCURRENCY);
      const results = await Promise.allSettled(
        chunk.map((id) =>
          this.request<MetaAdStatus>('get', '/' + encodeURIComponent(id), undefined, {
            fields: 'id,effective_status,ad_review_feedback',
          })
        )
      );
      results.forEach((result, j) => {
        if (result.status === 'fulfilled') {
          if (result.value) out.push({ ...result.value, id: result.value.id ?? chunk[j] });
          return;
        }
        failures++;
        lastError = result.reason;
        this.logger.warn('Meta ad status read failed for ad ' + chunk[j] + ': ' + ((result.reason as Error)?.message ?? result.reason));
      });
    }
    if (out.length === 0 && failures > 0) throw lastError;
    return out;
  }

  /** Read only. Optional preview iframe: any error or an invalid iframe gives null (logged), never throws. */
  async getAdPreviewIframe(
    adId: string,
    adFormat: MetaAdPreviewFormat = 'MOBILE_FEED_STANDARD'
  ): Promise<MetaAdPreviewIframe | null> {
    const id = (adId || '').trim();
    if (!/^\d{1,40}$/.test(id)) return null;
    try {
      const res = await this.request<{ data?: Array<{ body?: unknown }> }>('get', '/' + id + '/previews', undefined, {
        ad_format: adFormat,
      });
      const body = res?.data?.[0]?.body;
      const iframe = typeof body === 'string' ? parseAdPreviewIframe(body) : null;
      if (!iframe) this.logger.warn(`Meta ad preview iframe missing or invalid for ad ${id}`);
      return iframe;
    } catch (error) {
      this.logger.warn(`Meta ad preview iframe unavailable for ad ${id}: ${(error as Error).message}`);
      return null;
    }
  }

  async getCampaignInsightsDaily(campaignId: string, since: string, until: string): Promise<MetaInsightsRow[]> {
    const res = await this.request<{ data?: MetaInsightsRow[] }>('get', `/${campaignId}/insights`, undefined, {
      fields: 'impressions,reach,clicks,inline_link_clicks,ctr,spend,cpc',
      time_range: JSON.stringify({ since, until }),
      time_increment: 1,
      level: 'campaign',
      limit: 100,
    });
    return res?.data ?? [];
  }

  async getCampaignInsightsTotal(campaignId: string): Promise<MetaInsightsRow | null> {
    const res = await this.request<{ data?: MetaInsightsRow[] }>('get', `/${campaignId}/insights`, undefined, {
      fields: 'impressions,reach,clicks,inline_link_clicks,ctr,spend,cpc',
      date_preset: 'maximum',
      level: 'campaign',
    });
    return res?.data?.[0] ?? null;
  }

  async searchGeoLocation(input: { q: string; countryCode: string; type: 'city' | 'region' }): Promise<MetaGeoSearchResult[]> {
    const res = await this.request<{ data?: MetaGeoSearchResult[] }>('get', '/search', undefined, {
      type: 'adgeolocation',
      location_types: JSON.stringify([input.type]),
      country_code: input.countryCode,
      q: input.q,
      limit: 5,
    });
    return res?.data ?? [];
  }

  private async post(path: string, body: Record<string, unknown>): Promise<{ id: string }> {
    if (body.status !== undefined && body.status !== 'PAUSED') {
      throw new Error('Boost objects must be created PAUSED');
    }
    const res = await this.request<{ id?: string }>('post', path, body);
    if (!res?.id) throw new MetaApiError(`Meta ${path} returned no id`);
    return { id: String(res.id) };
  }

  private authParams(): Record<string, string> {
    const params: Record<string, string> = { access_token: this.config.accessToken };
    if (this.config.appSecret) {
      params.appsecret_proof = createHmac('sha256', this.config.appSecret)
        .update(this.config.accessToken)
        .digest('hex');
    }
    return params;
  }

  private async request<T>(
    method: 'get' | 'post',
    path: string,
    body?: Record<string, unknown>,
    query?: Record<string, unknown>
  ): Promise<T> {
    let lastError: MetaApiError | undefined;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const params = { ...(query ?? {}), ...this.authParams() };
        const res =
          method === 'get'
            ? await this.http.get<T>(path, { params })
            : await this.http.post<T>(path, encodeForm(body ?? {}), {
                params: this.authParams(),
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              });
        return res.data;
      } catch (error) {
        lastError = toMetaError(error);
        const retry = (lastError.isTransient || lastError.isRateLimit) && attempt < MAX_ATTEMPTS;
        this.logger.warn(
          `Meta ${method.toUpperCase()} ${path} failed (code ${lastError.code ?? '-'} / ${lastError.subcode ?? '-'}, trace ${lastError.fbtraceId ?? '-'}): ${lastError.message}${retry ? ' — retrying' : ''}`
        );
        if (!retry) throw lastError;
        await this.sleep((lastError.isRateLimit ? 30000 : 2000) * attempt);
      }
    }
    throw lastError ?? new MetaApiError('Meta request failed');
  }
}

/** Graph accepts form fields; objects/arrays are JSON-encoded. */
export function encodeForm(body: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue;
    params.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  return params.toString();
}

type GraphErrorBody = {
  message?: string;
  code?: number;
  error_subcode?: number;
  is_transient?: boolean;
  fbtrace_id?: string;
  error_user_title?: string;
  error_user_msg?: string;
};

export function graphErrorMessage(fb: GraphErrorBody): string {
  const base = fb.message || 'Meta API error';
  const detail = [fb.error_user_title, fb.error_user_msg].filter(Boolean).join(' — ');
  return detail ? `${base}: ${detail}` : base;
}

export function toMetaError(error: unknown): MetaApiError {
  if (error instanceof MetaApiError) return error;
  const ax = error as AxiosError<{ error?: GraphErrorBody }>;
  const fb = ax?.response?.data?.error;
  const status = ax?.response?.status;
  if (fb) {
    return new MetaApiError(
      graphErrorMessage(fb),
      fb.code,
      fb.error_subcode,
      fb.is_transient === true || fb.code === 1 || fb.code === 2,
      isMetaRateLimitCode(fb.code),
      status,
      fb.fbtrace_id
    );
  }
  const network = !ax?.response;
  return new MetaApiError(ax?.message || String(error), undefined, undefined, network || (status ?? 0) >= 500, false, status);
}

// ---------- Graph payloads (exact bodies; mirrored from Samuel's "Generic Sales Campaign" template) ----------

/**
 * Template creative features (ad 120251851154010167) minus nothing: placement crops, CTA and
 * catalog metadata enhancements on, Advantage+ creative and product browsing off.
 */
export const TEMPLATE_CREATIVE_FEATURES = {
  adapt_to_placement: {
    enroll_status: 'OPT_IN',
    customizations: {
      aspect_ratio_config: { ar_4_5: { adapt: { enroll_status: 'OPT_IN' } }, ar_9_16: { adapt: { enroll_status: 'OPT_IN' } } },
      image_crop_style: 'AUTO',
    },
  },
  advantage_plus_creative: { enroll_status: 'OPT_OUT' },
  enhance_cta: { enroll_status: 'OPT_IN' },
  image_background_gen: { enroll_status: 'OPT_IN' },
  media_type_automation: { enroll_status: 'OPT_IN' },
  product_browsing: { enroll_status: 'OPT_OUT' },
  product_metadata_automation: { enroll_status: 'OPT_IN' },
} as const;

/** Sales campaign on the catalog; the budget lives on the ad set (lifetime budget per boost). */
export function campaignPayload(input: CreateCampaignInput): Record<string, unknown> {
  return {
    name: input.name,
    objective: 'OUTCOME_SALES',
    buying_type: 'AUCTION',
    special_ad_categories: [],
    promoted_object: { product_catalog_id: input.productCatalogId },
    is_adset_budget_sharing_enabled: false,
    ...(input.spendCapMinor ? { spend_cap: input.spendCapMinor } : {}),
    status: 'PAUSED',
  };
}

export function adSetPayload(input: CreateAdSetInput): Record<string, unknown> {
  return {
    name: input.name,
    campaign_id: input.campaignId,
    lifetime_budget: input.lifetimeBudgetMinor,
    start_time: input.startTime,
    end_time: input.endTime,
    billing_event: 'IMPRESSIONS',
    optimization_goal: 'OFFSITE_CONVERSIONS',
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    promoted_object: input.promotedObject,
    attribution_spec: [
      { event_type: 'CLICK_THROUGH', window_days: 7 },
      { event_type: 'VIEW_THROUGH', window_days: 1 },
    ],
    targeting: input.targeting,
    status: 'PAUSED',
  };
}

export function productSetPayload(input: CreateProductSetInput): Record<string, unknown> {
  return { name: input.name.slice(0, 200), filter: input.filter };
}

export function catalogCreativePayload(
  input: CreateCatalogCreativeInput,
  page: { pageId: string; instagramUserId?: string | null }
): Record<string, unknown> {
  return {
    name: input.name,
    object_story_spec: {
      page_id: page.pageId,
      ...(page.instagramUserId ? { instagram_user_id: page.instagramUserId } : {}),
      template_data: {
        link: input.link,
        message: input.message,
        name: input.headline,
        call_to_action: { type: input.callToAction },
        multi_share_end_card: false,
        format_option: 'carousel_images_multi_items',
      },
    },
    asset_feed_spec: { ad_formats: ['CAROUSEL', 'COLLECTION'], optimization_type: 'FORMAT_AUTOMATION' },
    product_set_id: input.productSetId,
    template_url_spec: {
      android: { url: '{{product.url}}' },
      ios: { url: '{{product.url}}' },
      config: { app_id: input.appId },
    },
    applink_treatment: 'deeplink_with_web_fallback',
    degrees_of_freedom_spec: { creative_features_spec: TEMPLATE_CREATIVE_FEATURES },
    ...(input.urlTags ? { url_tags: input.urlTags } : {}),
  };
}

export function adPayload(input: CreateAdInput): Record<string, unknown> {
  return { name: input.name, adset_id: input.adSetId, creative: { creative_id: input.creativeId }, status: 'PAUSED' };
}

/** Decodes the HTML entities Meta puts in the iframe src (&amp; first-class, plus numeric entities). */
export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function safeCodePoint(code: number): string {
  try {
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  } catch {
    return '';
  }
}

function iframeAttr(tag: string, name: string): string | null {
  const m = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? null;
}

function positiveInt(value: string | null): number | null {
  if (!value || !/^\d{1,5}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n > 0 ? n : null;
}

/**
 * Parses Meta's preview HTML (<iframe src="https://business.facebook.com/..." width=".." height="..">).
 * Returns null unless src is an https URL on facebook.com or a subdomain of it.
 */
export function parseAdPreviewIframe(html: string): MetaAdPreviewIframe | null {
  const tag = /<iframe\b[^>]*>/i.exec(html || '')?.[0];
  if (!tag) return null;
  const rawSrc = iframeAttr(tag, 'src');
  if (!rawSrc) return null;
  const src = decodeHtmlEntities(rawSrc).trim();
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || !(host === 'facebook.com' || host.endsWith('.facebook.com'))) return null;
  return { url: src, width: positiveInt(iframeAttr(tag, 'width')), height: positiveInt(iframeAttr(tag, 'height')) };
}
