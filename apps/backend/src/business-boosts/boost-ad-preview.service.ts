import { ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { META_MARKETING_CLIENT, type MetaMarketingClient } from '../meta-marketing/meta-marketing.types';

export interface BoostAdPreview {
  available: boolean;
  preview_url: string | null;
}

const UNAVAILABLE: BoostAdPreview = { available: false, preview_url: null };

export const AD_PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;
/** Short negative cache so a Meta hiccup or a not-yet-previewable ad is not re-asked on every tap. */
export const AD_PREVIEW_MISS_TTL_MS = 5 * 60 * 1000;
export const AD_PREVIEW_CACHE_MAX = 500;

const AD_PREVIEW_GQL = `
  query BoostAdPreview($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id business_id meta_ad_ids
    }
  }
`;

interface CacheEntry {
  value: BoostAdPreview;
  expiresAt: number;
}

/**
 * On-demand Meta preview link for a boost's ad (GET /business-boosts/:id/ad-preview).
 * Never part of GET /:id or GET /:id/stats. Returns only { available, preview_url }: no Meta ids,
 * tokens or Meta error text. Cached in memory per boost (bounded LRU).
 */
@Injectable()
export class BoostAdPreviewService {
  private readonly logger = new Logger(BoostAdPreviewService.name);
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<BoostAdPreview>>();

  constructor(
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly hasura: HasuraSystemService
  ) {}

  /** businessId is the caller's boost scope, resolved by BoostScopeService (same as GET /:id and /:id/stats). */
  async getForBusiness(businessId: string, boostId: string, now = Date.now()): Promise<BoostAdPreview> {
    if (!isUuid(boostId)) throw new NotFoundException('Boost not found');
    const res = await this.hasura.executeQuery<{
      business_boosts_by_pk: { id: string; business_id: string; meta_ad_ids: string[] | null } | null;
    }>(AD_PREVIEW_GQL, { id: boostId });
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new NotFoundException('Boost not found');
    if (boost.business_id !== businessId) throw new ForbiddenException('Not your boost');

    const adId = (boost.meta_ad_ids ?? []).map((id) => String(id ?? '').trim()).find(Boolean);
    // Draft, awaiting payment, in Rendasua review or rejected before Meta: no ad exists yet.
    if (!adId) return { ...UNAVAILABLE };

    const cached = this.readCache(boost.id, now);
    if (cached) return cached;

    const pending = this.inFlight.get(boost.id);
    if (pending) return pending;
    const load = this.loadFromMeta(boost.id, adId)
      .then((value) => {
        this.writeCache(boost.id, value, Date.now());
        return value;
      })
      .finally(() => this.inFlight.delete(boost.id));
    this.inFlight.set(boost.id, load);
    return load;
  }

  private async loadFromMeta(boostId: string, adId: string): Promise<BoostAdPreview> {
    let link: string | null = null;
    try {
      link = await this.meta.getAdPreviewShareableLink(adId);
    } catch (error) {
      this.logger.warn(`Boost ${boostId}: ad preview link lookup failed: ${(error as Error).message}`);
    }
    return link ? { available: true, preview_url: link } : { ...UNAVAILABLE };
  }

  private readCache(boostId: string, now: number): BoostAdPreview | null {
    const hit = this.cache.get(boostId);
    if (!hit) return null;
    if (hit.expiresAt <= now) {
      this.cache.delete(boostId);
      return null;
    }
    // Refresh LRU order.
    this.cache.delete(boostId);
    this.cache.set(boostId, hit);
    return { ...hit.value };
  }

  private writeCache(boostId: string, value: BoostAdPreview, now: number): void {
    this.cache.delete(boostId);
    this.cache.set(boostId, { value: { ...value }, expiresAt: now + (value.available ? AD_PREVIEW_TTL_MS : AD_PREVIEW_MISS_TTL_MS) });
    while (this.cache.size > AD_PREVIEW_CACHE_MAX) {
      const oldest = this.cache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  /** Test helper. */
  cacheSize(): number {
    return this.cache.size;
  }
}
