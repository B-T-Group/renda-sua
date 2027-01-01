import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  isMetaPermissionError,
  META_PRODUCT_SET_PERMISSION_MESSAGE,
} from '../meta-marketing/meta-http-error';
import {
  META_MARKETING_CLIENT,
  MetaApiError,
  type MetaGeoTargeting,
  type MetaMarketingClient,
  type MetaTargeting,
} from '../meta-marketing/meta-marketing.types';
import { BoostCatalogService } from './boost-catalog.service';
import { BoostMerchantNotifyService } from '../notifications/boost-merchant-notify.service';
import {
  BOOST_MIN_CATALOG_PROBE,
  boostCatalogMessage,
  boostProductSetFilter,
  boostUrlTags,
  MAX_EXCLUDED_ALCOHOL_ITEMS,
} from './boost-catalog.util';
import { cadToMinorUnits } from './business-boost-pricing';
import { BUSINESS_BOOST_SYNC_STATUSES } from './business-boost-status';
import { normalizeCountryCode } from '../country-currency/country-currency.util';
import { normalizeCityMatchKey } from './boost-city.util';
import { BusinessBoostsService } from './business-boosts.service';
import {
  boostAdSetPromotedObject,
  boostCountryCode,
  boostFacebookOnly,
  boostMetaName,
  boostStoreLink,
  buildBoostTargeting,
  facebookOnlyResumeTargeting,
  cityGeoTargeting,
  wholeCityGeoTargeting,
  META_MIN_CAMPAIGN_SPEND_CAP_CAD,
  radiusGeoTargeting,
  regionGeoTargeting,
  reviewFeedbackReason,
  reviewOutcome,
  type BoostAddress,
} from './boost-meta.util';

/** Placeholder schedule while the objects are still PAUSED during creation; ops approval resets it. */
const PAUSED_START_OFFSET_MS = 24 * 60 * 60 * 1000;
/** Real schedule set on ops approval: delivery window starts 5 minutes after approval. */
export const BOOST_START_DELAY_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Delivery window for a boost starting now: now + 5 min … + duration_days. */
export function boostDeliveryWindow(durationDays: number, now = Date.now()): { start: Date; end: Date } {
  const start = new Date(now + BOOST_START_DELAY_MS);
  return { start, end: new Date(start.getTime() + durationDays * DAY_MS) };
}

export interface BoostForMeta {
  id: string;
  status: string;
  business_id: string;
  business_location_id: string;
  meta_spend_cad: number | string;
  duration_days: number;
  target_mode?: 'area' | 'city' | null;
  target_city?: string | null;
  target_country?: string | null;
  target_radius_km: number | null;
  approved_at: string | null;
  meta_product_set_id: string | null;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_creative_id: string | null;
  meta_ad_ids: string[] | null;
  /** Targeting saved when the ad set was created (resume keeps its area). */
  targeting: MetaTargeting | null;
  business: { name: string } | null;
  business_location: { id: string; name: string; is_restaurant: boolean | null; address: BoostAddress | null } | null;
}

const BOOST_FOR_META_GQL = `
  query BoostForMeta($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id status business_id business_location_id meta_spend_cad duration_days target_mode target_city target_country target_radius_km approved_at
      meta_product_set_id meta_campaign_id meta_adset_id meta_creative_id meta_ad_ids targeting
      business { name }
      business_location { id name is_restaurant address { city state country latitude longitude } }
    }
  }
`;

const BOOST_STATE_GQL = `
  query BoostState($id: uuid!) {
    business_boosts_by_pk(id: $id) { id status }
  }
`;

const SAVE_BOOST_META_GQL = `
  mutation SaveBoostMeta($id: uuid!, $set: business_boosts_set_input!) {
    update_business_boosts_by_pk(pk_columns: { id: $id }, _set: $set) { id }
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
 * Turns an ops-approved boost into a catalog ad copied from Samuel's "Generic Sales
 * Campaign" template (product set → campaign → ad set → catalog creative → ad),
 * polls Meta review status, and pauses/archives. Idempotent: every Meta id is saved as soon as
 * it exists, so a retry resumes instead of duplicating.
 *
 * Since 2026-12-17 (Samuel) ops approval also starts the boost: objects are still created PAUSED
 * (so a half-finished approval never spends), then the real schedule is set and the ads, ad set
 * and campaign are turned ACTIVE, and the boost goes straight to in_meta_review. Meta holds
 * delivery while it reviews (PENDING_REVIEW) and starts by itself once the ad is approved.
 * The ad set lifetime_budget is the hard spend cap.
 */
@Injectable()
export class BoostMetaService {
  private readonly logger = new Logger(BoostMetaService.name);
  private syncing = false;

  constructor(
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly catalog: BoostCatalogService,
    private readonly config: ConfigService<Configuration>,
    private readonly boostNotify: BoostMerchantNotifyService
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

  /** Whole city (no radius) when target_mode = 'city', else area around the store. */
  async resolveBoostGeo(boost: Pick<BoostForMeta, 'target_mode' | 'target_city' | 'target_country' | 'target_radius_km' | 'business_location'>): Promise<MetaGeoTargeting> {
    if (boost.target_mode === 'city') {
      const cityName = boost.target_city?.trim();
      const country = normalizeCountryCode(boost.target_country) ?? boostCountryCode(boost.business_location?.address);
      if (!cityName || !country) {
        throw new BadRequestException('Cannot target this boost: missing target city or country');
      }
      const cities = await this.meta.searchGeoLocation({ q: cityName, countryCode: country, type: 'city' });
      const inCountry = cities.filter((c) => !c.country_code || c.country_code.toUpperCase() === country);
      const want = normalizeCityMatchKey(cityName);
      const match = inCountry.find((c) => normalizeCityMatchKey(c.name) === want) ?? inCountry[0];
      if (!match) {
        throw new BadRequestException(`Cannot target city "${cityName}" in ${country}: Meta did not recognise this city`);
      }
      return wholeCityGeoTargeting(match.key);
    }
    return this.resolveGeo(boost.business_location?.address, boost.target_radius_km ?? 10);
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

  /**
   * Creates the Meta objects for an ops-approved boost, starts them (schedule + ACTIVE) and moves
   * it in_review → in_meta_review. Refuses (before any campaign exists) when the business has no
   * non-alcohol catalog products. Retry-safe: a retry resumes from the saved Meta ids.
   */
  async submitToMeta(boostId: string): Promise<{
    productSetId: string;
    campaignId: string;
    adSetId: string;
    adIds: string[];
    status: string;
    starts_at: string;
    ends_at: string;
  }> {
    const boost = await this.loadBoost(boostId);
    if (boost.status !== 'in_review' || !boost.approved_at) {
      throw new BadRequestException('Only ops-approved boosts in review can be sent to Meta');
    }
    if (!boost.business_location) throw new BadRequestException('Boost location missing');
    const mm = this.config.get('metaMarketing', { infer: true });
    if (!mm?.catalogId || !mm.appId) throw new BadRequestException('Meta catalog or app id is not configured');
    const names = { boostId: boost.id, businessId: boost.business_id, businessName: boost.business?.name ?? '' };
    const spendCad = Number(boost.meta_spend_cad);
    // No Rendasua Instagram account: Facebook-only placements, else Meta refuses the ad
    // (code 100 / 1772103 "Instagram Account Is Missing").
    const facebookOnly = boostFacebookOnly(mm.instagramUserId);

    let productSetId = boost.meta_product_set_id;
    if (!productSetId) {
      const alcohol = await this.catalog.alcoholRetailerIds(boost.business_id);
      if (alcohol.length > MAX_EXCLUDED_ALCOHOL_ITEMS) {
        throw new BadRequestException(`This business has ${alcohol.length} alcohol items; too many to exclude from a boost ad. Review it by hand.`);
      }
      const filter = boostProductSetFilter(boost.business_id, alcohol);
      const products = await this.meta.findCatalogProducts({ catalogId: mm.catalogId, filter, limit: BOOST_MIN_CATALOG_PROBE });
      if (products.length === 0) {
        throw new BadRequestException(
          `No products of this business in the Meta catalog ${mm.catalogId} (alcohol excluded). Its items must be active, in stock and in the catalog feed (custom_label_0 = business id) before the boost can be sent to Meta. Nothing was created on Meta and no money moved.`
        );
      }
      productSetId = await this.createCatalogProductSet({
        catalogId: mm.catalogId,
        name: boostMetaName('productset', names),
        filter,
      });
      await this.saveBoost(boost.id, { meta_product_set_id: productSetId });
    }

    let campaignId = boost.meta_campaign_id;
    if (!campaignId) {
      campaignId = (
        await this.meta.createCampaign({
          name: boostMetaName('campaign', names),
          productCatalogId: mm.catalogId,
          ...(spendCad >= META_MIN_CAMPAIGN_SPEND_CAP_CAD ? { spendCapMinor: cadToMinorUnits(spendCad) } : {}),
        })
      ).id;
      await this.saveBoost(boost.id, { meta_campaign_id: campaignId });
    }

    let adSetId = boost.meta_adset_id;
    if (!adSetId) {
      const geo = await this.resolveBoostGeo(boost);
      const targeting = buildBoostTargeting(geo, { facebookOnly });
      adSetId = await this.createPausedAdSet({
        names,
        campaignId,
        spendCad,
        durationDays: boost.duration_days,
        targeting,
        productSetId,
        appId: mm.appId,
        appStoreUrls: mm.appStoreUrls ?? [],
      });
      await this.saveBoost(boost.id, { meta_adset_id: adSetId, targeting });
    } else if ((boost.meta_ad_ids ?? []).length === 0) {
      // Resume of an ad set created with Advantage+ placements before the Instagram account was
      // removed/unset: switch it to Facebook-only before creating the ad. Meta accepts this edit.
      const stored = boost.targeting ?? (await this.rebuildTargeting(boost));
      const resumeTargeting = facebookOnlyResumeTargeting(stored, facebookOnly);
      if (resumeTargeting) {
        await this.meta.updateAdSetTargeting(adSetId, resumeTargeting);
        await this.saveBoost(boost.id, { targeting: resumeTargeting });
      }
    }

    let creativeId = boost.meta_creative_id;
    if (!creativeId) {
      const origin = this.config.get('publicAppUrl', { infer: true }) || 'https://app.rendasua.com';
      const location = boost.business_location;
      creativeId = (
        await this.metaCall('creative', () => this.meta.createCatalogCreative({
          name: boostMetaName('creative', { ...names, suffix: 'catalog' }),
          productSetId,
          link: boostStoreLink({
            origin,
            locationId: location.id,
            boostId: boost.id,
            isRestaurant: location.is_restaurant,
            content: 'catalog',
          }),
          message: boostCatalogMessage(names.businessName),
          headline: '{{product.name}}',
          callToAction: 'ORDER_NOW',
          appId: mm.appId,
          urlTags: boostUrlTags(boost.id),
        }))
      ).id;
      await this.saveBoost(boost.id, { meta_creative_id: creativeId });
    }

    let adIds = boost.meta_ad_ids ?? [];
    if (adIds.length === 0) {
      const adId = (
        await this.metaCall('ad', () =>
          this.meta.createAd({ name: boostMetaName('ad', { ...names, suffix: 'catalog' }), adSetId, creativeId })
        )
      ).id;
      adIds = [adId];
      // Saved before the transition so a retry never creates a second ad.
      await this.saveBoost(boost.id, { meta_ad_ids: adIds });
    }

    // Real schedule, then ACTIVE: Meta reviews first and starts delivery on its own once approved.
    const { start, end } = boostDeliveryWindow(boost.duration_days);
    await this.meta.updateAdSetSchedule(adSetId, start.toISOString(), end.toISOString());
    for (const adId of adIds) await this.meta.activate(adId);
    await this.meta.activate(adSetId);
    await this.meta.activate(campaignId);
    const moved = await this.boosts.transition(
      boost.id,
      'in_meta_review',
      {
        meta_ad_ids: adIds,
        meta_effective_status: 'PENDING_REVIEW',
        meta_last_synced_at: new Date().toISOString(),
        submitted_at: new Date().toISOString(),
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
      },
      'in_review'
    );
    if (!moved) {
      // Lost a race (e.g. ops rejected meanwhile): never leave a rejected / refunded boost delivering.
      const state = await this.hasura.executeQuery<{ business_boosts_by_pk: { status: string } | null }>(BOOST_STATE_GQL, { id: boost.id });
      const status = state?.business_boosts_by_pk?.status ?? 'unknown';
      if (!['in_meta_review', 'active', 'submitted'].includes(status)) {
        await this.meta.setStatus(campaignId, 'PAUSED');
        throw new BadRequestException(`Boost is ${status}; its Meta campaign was paused again`);
      }
    }
    this.logger.warn(`Boost ${boost.id}: catalog ad ACTIVE on Meta (${this.meta.kind}), in Meta review, until ${end.toISOString()}; product set ${productSetId}, campaign ${campaignId}, ad set ${adSetId}, ad ${adIds.join(',')}`);
    return {
      productSetId,
      campaignId,
      adSetId,
      adIds,
      status: 'in_meta_review',
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
    };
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
        // Only in_meta_review → active. A paused boost stays paused even when Meta shows the ad approved.
        if (await this.boosts.transition(row.id, 'active', base, 'in_meta_review')) {
          changed++;
          // Meta approved the ad and it is delivering: tell the business once (never throws).
          await this.boostNotify.notifyApproved(row.id).catch(() => undefined);
        }
      } else {
        await this.saveBoost(row.id, base);
      }
    }
    return { checked: rows.length, changed };
  }

  private async saveBoost(id: string, set: Record<string, unknown>) {
    await this.hasura.executeMutation(SAVE_BOOST_META_GQL, { id, set });
  }

  private async createCatalogProductSet(input: {
    catalogId: string;
    name: string;
    filter: Record<string, unknown>;
  }): Promise<string> {
    try {
      return (await this.meta.createProductSet(input)).id;
    } catch (error: any) {
      if (isMetaPermissionError(error)) {
        throw new BadRequestException(META_PRODUCT_SET_PERMISSION_MESSAGE);
      }
      throw error;
    }
  }

  /** Stored targeting if present; otherwise rebuild it from the store address (no placements set). */
  private async rebuildTargeting(boost: BoostForMeta): Promise<MetaTargeting | null> {
    if (!boost.business_location) return null;
    try {
      return buildBoostTargeting(await this.resolveBoostGeo(boost));
    } catch {
      return null;
    }
  }

  /** Meta HTTP 400 / #100 on creative or ad creation → HTTP 400 with Meta's message (retry resumes). */
  private async metaCall<T>(what: 'creative' | 'ad', fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      throw remapMetaWriteError(error, what);
    }
  }

  private async createPausedAdSet(params: {
    names: { boostId: string; businessId: string; businessName: string };
    campaignId: string;
    spendCad: number;
    durationDays: number;
    targeting: MetaTargeting;
    productSetId: string;
    appId: string;
    appStoreUrls: string[];
  }): Promise<string> {
    const { startTime, endTime } = pausedAdSetWindow(params.durationDays);
    try {
      const created = await this.meta.createAdSet({
        name: boostMetaName('adset', params.names),
        campaignId: params.campaignId,
        lifetimeBudgetMinor: cadToMinorUnits(params.spendCad),
        startTime,
        endTime,
        targeting: params.targeting,
        promotedObject: boostAdSetPromotedObject(params.productSetId, params.appId, params.appStoreUrls),
      });
      return created.id;
    } catch (error: any) {
      throw remapAdSetMetaError(error);
    }
  }
}

function pausedAdSetWindow(durationDays: number): { startTime: string; endTime: string } {
  const start = new Date(Date.now() + PAUSED_START_OFFSET_MS);
  const end = new Date(start.getTime() + durationDays * 24 * 60 * 60 * 1000);
  return { startTime: start.toISOString(), endTime: end.toISOString() };
}

function remapMetaWriteError(error: unknown, what: 'ad set' | 'creative' | 'ad'): never {
  if (error instanceof MetaApiError && (error.httpStatus === 400 || error.code === 100)) {
    throw new BadRequestException(
      `Meta refused the ${what}: ${error.message}. Earlier Meta objects were saved; retrying approve will resume.`
    );
  }
  throw error;
}

function remapAdSetMetaError(error: unknown): never {
  return remapMetaWriteError(error, 'ad set');
}
