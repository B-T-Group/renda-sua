import { Injectable, Logger, Optional } from '@nestjs/common';
import { CatalogCacheService } from '../../catalog-cache/catalog-cache.service';
import { HasuraSystemService } from '../../hasura/hasura-system.service';
import { sellableParentStockWhere } from '../../item-variants/variant-inventory.service';
import { attachClientPrices } from '../client-price.interceptor';
import {
  MERCHANT_PREVIEW_CATEGORIES,
  MERCHANT_PREVIEW_LIMIT,
  normalizePreviewCurrency,
  selectMerchantPreviewItems,
  type MerchantPreviewCandidate,
} from './merchant-preview.selection';

const CANDIDATES_QUERY = `
  query MerchantPreviewCandidates($args: jsonb!) {
    catalog_merchant_preview_candidates(args: { p_args: $args }) {
      result
    }
  }
`;

const LIVE_ITEMS_QUERY = `
  query MerchantPreviewLiveItems($where: business_inventory_bool_exp!, $limit: Int!) {
    business_inventory(where: $where, limit: $limit) {
      id
      item_id
      business_location_id
      selling_price
      commission_bps
      legacy_client_price
      legacy_commission_bps
      is_active
      item {
        id
        name
        currency
        item_sub_category {
          id
          name
          item_category {
            id
            name
          }
        }
        item_images {
          id
          image_url
          image_type
          display_order
        }
      }
      business_location {
        id
        business_id
        commission_pricing_mode
        business {
          id
          name
        }
      }
    }
  }
`;

interface PreviewImage {
  id: string;
  image_url: string;
  image_type: string | null;
  display_order: number | null;
}

interface LiveRow {
  id: string;
  item_id: string;
  business_location_id: string;
  selling_price: number;
  commission_bps: number | null;
  is_active: boolean;
  item: {
    id: string;
    name: string;
    currency: string;
    item_sub_category: {
      id: number;
      name: string;
      item_category: { id: number; name: string };
    };
    item_images: PreviewImage[];
  };
  business_location: {
    id: string;
    business_id: string;
    commission_pricing_mode?: string | null;
    business: { id: string; name: string };
  };
}

export interface MerchantPreviewItem {
  id: string;
  item_id: string;
  selling_price: number;
  client_price: number;
  is_active: true;
  item: {
    id: string;
    name: string;
    currency: string;
    item_sub_category: LiveRow['item']['item_sub_category'];
    item_images: Array<{
      id: string;
      image_url: string;
      display_order: number;
    }>;
  };
  business_location: {
    id: string;
    business_id: string;
    business: { id: string; name: string };
  };
}

interface Entry {
  candidate: MerchantPreviewCandidate;
  item: MerchantPreviewItem;
}

const CACHE_TTL_SECONDS = 600;
const MAX_MEMORY_ENTRIES = 50;

/** Same primary photo as catalog_item_photo_quality(). */
export function primaryPreviewImage(
  images: PreviewImage[]
): PreviewImage | undefined {
  return [...(images ?? [])].sort((a, b) => {
    const main =
      Number(b.image_type === 'main') - Number(a.image_type === 'main');
    return (
      main ||
      (a.display_order ?? 0) - (b.display_order ?? 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  })[0];
}

@Injectable()
export class MerchantPreviewService {
  private readonly logger = new Logger(MerchantPreviewService.name);
  private readonly memory = new Map<
    string,
    { expires: number; candidates: MerchantPreviewCandidate[] }
  >();
  private readonly pending = new Map<string, Promise<MerchantPreviewItem[]>>();

  constructor(
    private readonly hasura: HasuraSystemService,
    @Optional() private readonly cache?: CatalogCacheService
  ) {}

  getPreview(countryCode?: string): Promise<MerchantPreviewItem[]> {
    const country = countryCode?.trim().toUpperCase() || '';
    const existing = this.pending.get(country);
    if (existing) return existing;
    const work = this.load(country).finally(() => this.pending.delete(country));
    this.pending.set(country, work);
    return work;
  }

  private key(country: string) {
    return 'merchant-preview:v2:' + (country || 'all');
  }

  private async candidates(
    country: string,
    fresh = false
  ): Promise<MerchantPreviewCandidate[]> {
    const key = this.key(country);
    if (!fresh) {
      const local = this.memory.get(key);
      if (local && local.expires > Date.now()) return local.candidates;
      try {
        const cached = await this.cache?.get(key);
        if (cached) {
          const parsed = JSON.parse(cached) as MerchantPreviewCandidate[];
          if (Array.isArray(parsed)) {
            this.remember(key, parsed);
            return parsed;
          }
        }
      } catch (error) {
        this.logger.warn(
          'Merchant preview cache read failed: ' + (error as Error).message
        );
      }
    }

    const response = await this.hasura.executeQuery<{
      catalog_merchant_preview_candidates: Array<{
        result: { candidates: MerchantPreviewCandidate[] };
      }>;
    }>(CANDIDATES_QUERY, {
      args: { country, categories: MERCHANT_PREVIEW_CATEGORIES },
    });
    const candidates =
      response?.catalog_merchant_preview_candidates?.[0]?.result?.candidates;
    if (!Array.isArray(candidates))
      throw new Error('Invalid merchant preview candidates');
    this.remember(key, candidates);
    try {
      if (candidates.length) {
        await this.cache?.set(key, JSON.stringify(candidates), {
          ttlSeconds: CACHE_TTL_SECONDS,
        });
      }
    } catch (error) {
      this.logger.warn(
        'Merchant preview cache write failed: ' + (error as Error).message
      );
    }
    return candidates;
  }

  private remember(key: string, candidates: MerchantPreviewCandidate[]) {
    if (this.memory.size >= MAX_MEMORY_ENTRIES && !this.memory.has(key)) {
      const first = this.memory.keys().next().value;
      if (first !== undefined) this.memory.delete(first);
    }
    if (!candidates.length) {
      this.memory.delete(key);
      return;
    }
    this.memory.set(key, {
      expires: Date.now() + CACHE_TTL_SECONDS * 1000,
      candidates,
    });
  }

  private async load(country: string): Promise<MerchantPreviewItem[]> {
    const candidates = await this.candidates(country);
    if (!candidates.length) return [];

    const initial = selectMerchantPreviewItems(
      candidates.map((candidate) => ({ candidate })),
      country
    ).map((e) => e.candidate);
    const live = await this.hydrate(initial);
    if (
      live.length === initial.length &&
      initial.every((candidate) => candidate.currency !== undefined)
    ) {
      return live.map((e) => e.item);
    }

    // A listing changed since the candidates were ranked: revalidate the alternatives.
    const initialIds = new Set(initial.map((c) => c.id));
    const rest = await this.hydrate(
      candidates.filter((c) => !initialIds.has(c.id))
    );
    const selected = selectMerchantPreviewItems(
      [...live, ...rest],
      country,
      MERCHANT_PREVIEW_LIMIT
    );
    // Keep the valid candidates so a persistently ineligible item does not
    // rerun the ranking query on every request.
    const remaining = [...live, ...rest].map((e) => e.candidate);
    const key = this.key(country);
    this.remember(key, remaining);
    try {
      if (remaining.length) {
        await this.cache?.set(key, JSON.stringify(remaining), {
          ttlSeconds: CACHE_TTL_SECONDS,
        });
      } else {
        await this.cache?.del(key);
      }
    } catch (error) {
      this.logger.warn(
        'Merchant preview cache invalidation failed: ' +
          (error as Error).message
      );
    }
    return selected.map((e) => e.item);
  }

  private async hydrate(
    candidates: MerchantPreviewCandidate[]
  ): Promise<Entry[]> {
    if (!candidates.length) return [];
    const response = await this.hasura.executeQuery<{
      business_inventory: LiveRow[];
    }>(LIVE_ITEMS_QUERY, {
      limit: candidates.length,
      where: {
        _and: [
          { id: { _in: candidates.map((c) => c.id) } },
          { is_active: { _eq: true } },
          { item_variant_id: { _is_null: true } },
          sellableParentStockWhere,
          {
            item: {
              is_active: { _eq: true },
              status: { _eq: 'active' },
              moderation_status: { _eq: 'approved' },
            },
          },
          {
            business_location: {
              is_active: { _eq: true },
              business: { is_storefront_visible: { _eq: true } },
            },
          },
        ],
      },
    });
    const rows = new Map(
      (response?.business_inventory ?? []).map((row) => [row.id, row])
    );
    const entries: Entry[] = [];
    for (const candidate of candidates) {
      const row = rows.get(candidate.id);
      if (!row?.item || !row.is_active) continue;
      const image = primaryPreviewImage(row.item.item_images);
      if (
        !image ||
        image.id !== candidate.image_id ||
        image.image_url !== candidate.image_url
      )
        continue;

      const currency = normalizePreviewCurrency(row.item.currency);
      if (
        !currency ||
        (candidate.currency !== undefined &&
          normalizePreviewCurrency(candidate.currency) !== currency)
      )
        continue;

      attachClientPrices(row);
      const buyerPrice = (row as LiveRow & { client_price?: number })
        .client_price;
      // Fail closed: never fall back to the merchant's net price.
      if (
        buyerPrice == null ||
        !Number.isFinite(Number(buyerPrice)) ||
        Number(buyerPrice) <= 0
      )
        continue;
      const price = Number(buyerPrice);
      entries.push({
        candidate: { ...candidate, currency },
        item: {
          id: row.id,
          item_id: row.item_id,
          selling_price: price,
          client_price: price,
          is_active: true,
          item: {
            id: row.item.id,
            name: row.item.name,
            currency: row.item.currency,
            item_sub_category: row.item.item_sub_category,
            item_images: [
              { id: image.id, image_url: image.image_url, display_order: 0 },
            ],
          },
          business_location: {
            id: row.business_location.id,
            business_id: row.business_location.business_id,
            business: {
              id: row.business_location.business.id,
              name: row.business_location.business.name,
            },
          },
        },
      });
    }
    return entries;
  }
}
