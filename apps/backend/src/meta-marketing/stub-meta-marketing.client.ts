import { Logger } from '@nestjs/common';
import type {
  CreateAdInput,
  CreateAdSetInput,
  CreateCampaignInput,
  CreateCreativeInput,
  MetaAdStatus,
  MetaGeoSearchResult,
  MetaInsightsRow,
  MetaMarketingClient,
  MetaWritableStatus,
} from './meta-marketing.types';

export interface StubMetaCall {
  method: string;
  input: unknown;
}

/**
 * In-memory Meta client for tests, local runs and any environment without Marketing API
 * credentials. Never makes a network call and never spends money.
 */
export class StubMetaMarketingClient implements MetaMarketingClient {
  readonly kind = 'stub' as const;
  private readonly logger = new Logger(StubMetaMarketingClient.name);
  readonly calls: StubMetaCall[] = [];
  readonly statuses = new Map<string, string>();
  private seq = 0;

  private record(method: string, input: unknown) {
    this.calls.push({ method, input });
    this.logger.debug(`stub Meta ${method}`);
  }

  private nextId(prefix: string) {
    this.seq += 1;
    const id = `stub_${prefix}_${this.seq}`;
    this.statuses.set(id, 'PAUSED');
    return id;
  }

  async createCampaign(input: CreateCampaignInput) {
    this.record('createCampaign', input);
    return { id: this.nextId('campaign') };
  }
  async createAdSet(input: CreateAdSetInput) {
    this.record('createAdSet', input);
    return { id: this.nextId('adset') };
  }
  async uploadImage(input: { bytesBase64: string; name: string }) {
    this.record('uploadImage', { name: input.name, bytes: input.bytesBase64.length });
    this.seq += 1;
    return { hash: `stubhash${this.seq}` };
  }
  async createCreative(input: CreateCreativeInput) {
    this.record('createCreative', input);
    return { id: this.nextId('creative') };
  }
  async createAd(input: CreateAdInput) {
    this.record('createAd', input);
    return { id: this.nextId('ad') };
  }
  async setStatus(objectId: string, status: MetaWritableStatus) {
    this.record('setStatus', { objectId, status });
    this.statuses.set(objectId, status);
  }
  async activate(objectId: string) {
    this.record('activate', { objectId });
    this.statuses.set(objectId, 'ACTIVE');
  }
  async updateAdSetSchedule(adSetId: string, startTime: string | null, endTime: string) {
    this.record('updateAdSetSchedule', { adSetId, startTime, endTime });
  }
  async getAdStatuses(adIds: string[]): Promise<MetaAdStatus[]> {
    this.record('getAdStatuses', adIds);
    return adIds.map((id) => ({ id, effective_status: this.statuses.get(id) ?? 'PAUSED', ad_review_feedback: null }));
  }
  async getCampaignInsightsDaily(campaignId: string, since: string, until: string): Promise<MetaInsightsRow[]> {
    this.record('getCampaignInsightsDaily', { campaignId, since, until });
    return [];
  }
  async getCampaignInsightsTotal(campaignId: string): Promise<MetaInsightsRow | null> {
    this.record('getCampaignInsightsTotal', { campaignId });
    return null;
  }
  async searchGeoLocation(input: { q: string; countryCode: string; type: 'city' | 'region' }): Promise<MetaGeoSearchResult[]> {
    this.record('searchGeoLocation', input);
    return [{ key: `stub_${input.type}_${input.q.toLowerCase()}`, name: input.q, type: input.type, country_code: input.countryCode }];
  }
}
