import { Logger } from '@nestjs/common';
import axios, { AxiosError, AxiosInstance } from 'axios';
import { createHmac } from 'crypto';
import type { MetaMarketingConfig } from '../config/configuration';
import {
  type CreateAdInput,
  type CreateAdSetInput,
  type CreateCampaignInput,
  type CreateCreativeInput,
  isMetaRateLimitCode,
  MetaAdStatus,
  MetaApiError,
  MetaGeoSearchResult,
  MetaInsightsRow,
  type MetaMarketingClient,
  type MetaWritableStatus,
} from './meta-marketing.types';

const MAX_ATTEMPTS = 3;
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
    return this.post(`/${this.account}/campaigns`, {
      name: input.name,
      objective: 'OUTCOME_TRAFFIC',
      buying_type: 'AUCTION',
      special_ad_categories: [],
      // Budgets live on the ad set (lifetime budget per boost).
      is_adset_budget_sharing_enabled: false,
      ...(input.spendCapMinor ? { spend_cap: input.spendCapMinor } : {}),
      status: 'PAUSED',
    });
  }

  async createAdSet(input: CreateAdSetInput): Promise<{ id: string }> {
    return this.post(`/${this.account}/adsets`, {
      name: input.name,
      campaign_id: input.campaignId,
      lifetime_budget: input.lifetimeBudgetMinor,
      start_time: input.startTime,
      end_time: input.endTime,
      billing_event: 'IMPRESSIONS',
      optimization_goal: 'LINK_CLICKS',
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      destination_type: 'WEBSITE',
      targeting: input.targeting,
      status: 'PAUSED',
    });
  }

  async uploadImage(input: { bytesBase64: string; name: string }): Promise<{ hash: string }> {
    const res = await this.request<{ images?: Record<string, { hash: string }> }>('post', `/${this.account}/adimages`, {
      bytes: input.bytesBase64,
      name: input.name,
    });
    const first = Object.values(res.images ?? {})[0];
    if (!first?.hash) throw new MetaApiError('Meta adimages returned no hash');
    return { hash: first.hash };
  }

  async createCreative(input: CreateCreativeInput): Promise<{ id: string }> {
    const cta = { type: input.callToAction, value: { link: input.link } };
    const linkData: Record<string, unknown> =
      input.format === 'carousel'
        ? {
            link: input.link,
            message: input.message,
            child_attachments: input.cards.map((c) => ({
              link: c.link,
              image_hash: c.imageHash,
              ...(c.name ? { name: c.name } : {}),
              ...(c.description ? { description: c.description } : {}),
              call_to_action: { type: input.callToAction, value: { link: c.link } },
            })),
            multi_share_optimized: true,
            multi_share_end_card: false,
          }
        : {
            link: input.link,
            message: input.message,
            name: input.headline,
            ...(input.description ? { description: input.description } : {}),
            image_hash: input.cards[0]?.imageHash,
            call_to_action: cta,
          };
    return this.post(`/${this.account}/adcreatives`, {
      name: input.name,
      object_story_spec: {
        page_id: this.config.pageId,
        ...(this.config.instagramUserId ? { instagram_user_id: this.config.instagramUserId } : {}),
        link_data: linkData,
      },
    });
  }

  async createAd(input: CreateAdInput): Promise<{ id: string }> {
    return this.post(`/${this.account}/ads`, {
      name: input.name,
      adset_id: input.adSetId,
      creative: { creative_id: input.creativeId },
      status: 'PAUSED',
    });
  }

  async setStatus(objectId: string, status: MetaWritableStatus): Promise<void> {
    if (!WRITABLE.has(status)) throw new Error(`Refusing to set Meta status ${status}`);
    await this.request('post', `/${objectId}`, { status });
  }

  async activate(objectId: string): Promise<void> {
    this.logger.warn(`Activating Meta object ${objectId} (boost delivery starts, real spend)`);
    await this.request('post', `/${objectId}`, { status: 'ACTIVE' });
  }

  async updateAdSetSchedule(adSetId: string, startTime: string | null, endTime: string): Promise<void> {
    await this.request('post', `/${adSetId}`, { ...(startTime ? { start_time: startTime } : {}), end_time: endTime });
  }

  async getAdStatuses(adIds: string[]): Promise<MetaAdStatus[]> {
    if (adIds.length === 0) return [];
    const res = await this.request<Record<string, MetaAdStatus>>('get', '/', undefined, {
      ids: adIds.slice(0, 50).join(','),
      fields: 'id,effective_status,ad_review_feedback',
    });
    return Object.values(res ?? {});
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

export function toMetaError(error: unknown): MetaApiError {
  if (error instanceof MetaApiError) return error;
  const ax = error as AxiosError<{ error?: { message?: string; code?: number; error_subcode?: number; is_transient?: boolean; fbtrace_id?: string } }>;
  const fb = ax?.response?.data?.error;
  const status = ax?.response?.status;
  if (fb) {
    return new MetaApiError(
      fb.message || 'Meta API error',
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
