import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import axios from 'axios';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  META_MARKETING_CLIENT,
  type MetaGeoTargeting,
  type MetaMarketingClient,
} from '../meta-marketing/meta-marketing.types';
import { cadToMinorUnits } from './business-boost-pricing';
import { BUSINESS_BOOST_SYNC_STATUSES } from './business-boost-status';
import { BusinessBoostsService } from './business-boosts.service';
import {
  boostCountryCode,
  boostMetaName,
  boostStoreLink,
  buildBoostTargeting,
  cityGeoTargeting,
  META_MIN_CAMPAIGN_SPEND_CAP_CAD,
  radiusGeoTargeting,
  regionGeoTargeting,
  reviewFeedbackReason,
  reviewOutcome,
  type BoostAddress,
} from './boost-meta.util';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Placeholder schedule for PAUSED ad sets; activation (separate, reviewed step) resets it. */
const PAUSED_START_OFFSET_MS = 24 * 60 * 60 * 1000;

interface BoostMedia {
  inventory_id?: string;
  item_name?: string;
  image_url: string;
}

interface BoostCreativeRow {
  id: string;
  format: 'image' | 'carousel';
  language: string;
  headline: string;
  primary_text: string;
  description: string | null;
  call_to_action: 'ORDER_NOW' | 'SHOP_NOW' | 'LEARN_MORE';
  media: BoostMedia[];
  meta_creative_id: string | null;
  meta_ad_id: string | null;
}

export interface BoostForMeta {
  id: string;
  status: string;
  business_id: string;
  business_location_id: string;
  meta_spend_cad: number | string;
  duration_days: number;
  target_radius_km: number;
  approved_at: string | null;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_ad_ids: string[] | null;
  business: { name: string } | null;
  business_location: { id: string; name: string; is_restaurant: boolean | null; address: BoostAddress | null } | null;
  creatives: BoostCreativeRow[];
}

const BOOST_FOR_META_GQL = `
  query BoostForMeta($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id status business_id business_location_id meta_spend_cad duration_days target_radius_km approved_at
      meta_campaign_id meta_adset_id meta_ad_ids
      business { name }
      business_location { id name is_restaurant address { city state country latitude longitude } }
      creatives(
        where: { is_selected: { _eq: true }, policy_status: { _eq: "passed" } }
        order_by: [{ created_at: asc }]
      ) {
        id format language headline primary_text description call_to_action media meta_creative_id meta_ad_id
      }
    }
  }
`;

const SAVE_BOOST_META_GQL = `
  mutation SaveBoostMeta($id: uuid!, $set: business_boosts_set_input!) {
    update_business_boosts_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

const SAVE_CREATIVE_META_GQL = `
  mutation SaveBoostCreativeMeta($id: uuid!, $set: business_boost_creatives_set_input!) {
    update_business_boost_creatives_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

// Partial index idx_business_boosts_live_status (status, updated_at).
const SYNC_CANDIDATES_GQL = `
  query BoostsToSyncReview($statuses: [String!]!, $limit: Int!) {
    business_boosts(
      where: { status: { _in: $statuses }, meta_ad_ids: { _is_null: false } }
      order_by: [{ updated_at: asc }]
      limit: $limit
    ) { id status meta_ad_ids }
  }
`;

/**
 * Turns an ops-approved boost into PAUSED Meta objects (campaign → ad set → creatives → ads),
 * polls Meta review status, and pauses/archives. Idempotent: every Meta id is saved as soon as
 * it exists, so a retry resumes instead of duplicating.
 *
 * SPENDING SAFETY: nothing here activates an ad. Objects are created PAUSED and only a later,
 * reviewed activation step (payment PR, needs Samuel's OK) can turn them on.
 */
@Injectable()
export class BoostMetaService {
  private readonly logger = new Logger(BoostMetaService.name);
  private syncing = false;

  constructor(
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly config: ConfigService<Configuration>
  ) {}

  get clientKind(): 'stub' | 'graph' {
    return this.meta.kind;
  }

  async loadBoost(boostId: string): Promise<BoostForMeta> {
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: BoostForMeta | null }>(BOOST_FOR_META_GQL, { id: boostId });
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new BadRequestException('Boost not found');
    return boost;
  }

  /** Radius around the pin, else the city, else the region. Never country-wide. */
  async resolveGeo(addr: BoostAddress | null | undefined, radiusKm: number): Promise<MetaGeoTargeting> {
    const radius = radiusGeoTargeting(addr, radiusKm);
    if (radius) return radius;
    const country = boostCountryCode(addr);
    if (country && addr?.city?.trim()) {
      const cities = await this.meta.searchGeoLocation({ q: addr.city.trim(), countryCode: country, type: 'city' });
      const city = cities.find((c) => !c.country_code || c.country_code === country);
      if (city) return cityGeoTargeting(city.key, radiusKm);
    }
    if (country && addr?.state?.trim()) {
      const regions = await this.meta.searchGeoLocation({ q: addr.state.trim(), countryCode: country, type: 'region' });
      const region = regions.find((r) => !r.country_code || r.country_code === country);
      if (region) return regionGeoTargeting(region.key);
    }
    throw new BadRequestException('Cannot target this store: no map pin, city or region Meta recognises');
  }

  /** Creates the PAUSED Meta objects for an ops-approved boost and moves it in_review → submitted. */
  async submitToMeta(boostId: string): Promise<{ campaignId: string; adSetId: string; adIds: string[] }> {
    const boost = await this.loadBoost(boostId);
    if (boost.status !== 'in_review' || !boost.approved_at) {
      throw new BadRequestException('Only ops-approved boosts in review can be sent to Meta');
    }
    if (!boost.business_location) throw new BadRequestException('Boost location missing');
    if (boost.creatives.length === 0) throw new BadRequestException('No approved creative for this boost');
    const names = { boostId: boost.id, businessId: boost.business_id, businessName: boost.business?.name ?? '' };
    const spendCad = Number(boost.meta_spend_cad);

    let campaignId = boost.meta_campaign_id;
    if (!campaignId) {
      campaignId = (
        await this.meta.createCampaign({
          name: boostMetaName('campaign', names),
          ...(spendCad >= META_MIN_CAMPAIGN_SPEND_CAP_CAD ? { spendCapMinor: cadToMinorUnits(spendCad) } : {}),
        })
      ).id;
      await this.saveBoost(boost.id, { meta_campaign_id: campaignId });
    }

    let adSetId = boost.meta_adset_id;
    if (!adSetId) {
      const geo = await this.resolveGeo(boost.business_location.address, boost.target_radius_km);
      const targeting = buildBoostTargeting(geo, { instagram: Boolean(this.config.get('metaMarketing', { infer: true })?.instagramUserId) });
      const start = new Date(Date.now() + PAUSED_START_OFFSET_MS);
      const end = new Date(start.getTime() + boost.duration_days * 24 * 60 * 60 * 1000);
      adSetId = (
        await this.meta.createAdSet({
          name: boostMetaName('adset', names),
          campaignId,
          lifetimeBudgetMinor: cadToMinorUnits(spendCad),
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          targeting,
        })
      ).id;
      await this.saveBoost(boost.id, { meta_adset_id: adSetId, targeting });
    }

    const origin = this.config.get('publicWebAppUrl', { infer: true }) || 'https://rendasua.com';
    const adIds: string[] = [];
    for (const creative of boost.creatives) {
      if (creative.meta_ad_id) {
        adIds.push(creative.meta_ad_id);
        continue;
      }
      const link = boostStoreLink({
        origin,
        locationId: boost.business_location.id,
        boostId: boost.id,
        isRestaurant: boost.business_location.is_restaurant,
        content: creative.id,
      });
      let creativeId = creative.meta_creative_id;
      if (!creativeId) {
        const media = (creative.media ?? []).slice(0, creative.format === 'carousel' ? 10 : 1);
        if (media.length === 0 || (creative.format === 'carousel' && media.length < 2)) {
          throw new BadRequestException(`Creative ${creative.id} has too few photos`);
        }
        const cards = [];
        for (const [i, m] of media.entries()) {
          const { hash } = await this.meta.uploadImage({
            bytesBase64: await this.fetchImageBase64(m.image_url),
            name: `boost_${boost.id}_${creative.id}_${i}`,
          });
          cards.push({ link, imageHash: hash, name: m.item_name?.slice(0, 45) });
        }
        creativeId = (
          await this.meta.createCreative({
            name: boostMetaName('creative', { ...names, suffix: `${creative.format}/${creative.language}` }),
            format: creative.format,
            link,
            message: creative.primary_text,
            headline: creative.headline,
            description: creative.description,
            callToAction: creative.call_to_action,
            cards,
          })
        ).id;
        await this.saveCreative(creative.id, { meta_creative_id: creativeId });
      }
      const adId = (
        await this.meta.createAd({
          name: boostMetaName('ad', { ...names, suffix: `${creative.format}/${creative.language}` }),
          adSetId,
          creativeId,
        })
      ).id;
      await this.saveCreative(creative.id, { meta_ad_id: adId });
      adIds.push(adId);
    }

    await this.boosts.transition(
      boost.id,
      'submitted',
      { meta_ad_ids: adIds, meta_effective_status: 'PAUSED', meta_last_synced_at: new Date().toISOString() },
      'in_review'
    );
    this.logger.log(`Boost ${boost.id}: PAUSED on Meta (${this.meta.kind}) campaign ${campaignId}, ad set ${adSetId}, ${adIds.length} ad(s)`);
    return { campaignId, adSetId, adIds };
  }

  /** Stops delivery without deleting (ops pause, payment reversal, spend guard). */
  async pause(boostId: string): Promise<void> {
    const boost = await this.loadBoost(boostId);
    if (boost.meta_campaign_id) await this.meta.setStatus(boost.meta_campaign_id, 'PAUSED');
    await this.saveBoost(boostId, { meta_effective_status: 'PAUSED', meta_last_synced_at: new Date().toISOString() });
  }

  /** Ends the Meta campaign for good (rejected / refunded / finished boosts). */
  async archive(boostId: string): Promise<void> {
    const boost = await this.loadBoost(boostId);
    if (boost.meta_campaign_id) await this.meta.setStatus(boost.meta_campaign_id, 'ARCHIVED');
    await this.saveBoost(boostId, { meta_effective_status: 'ARCHIVED', meta_last_synced_at: new Date().toISOString() });
  }

  /** Every 15 minutes: ads under Meta review or running. No-op with the stub client or no rows. */
  @Cron('7,22,37,52 * * * *')
  async syncReviewStatusesCron(): Promise<void> {
    if (this.meta.kind === 'stub' || this.syncing) return;
    this.syncing = true;
    try {
      await this.syncReviewStatuses();
    } catch (error) {
      this.logger.error(`Boost review sync failed: ${(error as Error).message}`);
    } finally {
      this.syncing = false;
    }
  }

  async syncReviewStatuses(limit = 50): Promise<{ checked: number; changed: number }> {
    const res = await this.hasura.executeQuery<{
      business_boosts: Array<{ id: string; status: string; meta_ad_ids: string[] | null }>;
    }>(SYNC_CANDIDATES_GQL, { statuses: [...BUSINESS_BOOST_SYNC_STATUSES], limit });
    let changed = 0;
    const rows = res?.business_boosts ?? [];
    for (const row of rows) {
      const adIds = row.meta_ad_ids ?? [];
      if (adIds.length === 0) continue;
      const statuses = await this.meta.getAdStatuses(adIds);
      const effective = statuses.map((s) => s.effective_status);
      const outcome = reviewOutcome(effective);
      const feedback = statuses.find((s) => s.ad_review_feedback)?.ad_review_feedback ?? null;
      const base = {
        meta_effective_status: effective.join(',').slice(0, 200),
        meta_last_synced_at: new Date().toISOString(),
        ...(feedback ? { meta_review_feedback: feedback } : {}),
      };
      if (outcome === 'rejected') {
        if (await this.boosts.transition(row.id, 'rejected', { ...base, rejection_reason: reviewFeedbackReason(feedback) ?? 'Rejected by Meta review' })) changed++;
      } else if (outcome === 'active' && row.status === 'in_meta_review') {
        if (await this.boosts.transition(row.id, 'active', base, 'in_meta_review')) changed++;
      } else {
        await this.saveBoost(row.id, base);
      }
    }
    return { checked: rows.length, changed };
  }

  private async fetchImageBase64(url: string): Promise<string> {
    if (!/^https:\/\//i.test(url)) throw new BadRequestException('Boost images must be https URLs');
    const res = await axios.get<ArrayBuffer>(url, { responseType: 'arraybuffer', timeout: 20000, maxContentLength: MAX_IMAGE_BYTES });
    return Buffer.from(res.data).toString('base64');
  }

  private async saveBoost(id: string, set: Record<string, unknown>) {
    await this.hasura.executeMutation(SAVE_BOOST_META_GQL, { id, set });
  }

  private async saveCreative(id: string, set: Record<string, unknown>) {
    await this.hasura.executeMutation(SAVE_CREATIVE_META_GQL, { id, set });
  }
}
