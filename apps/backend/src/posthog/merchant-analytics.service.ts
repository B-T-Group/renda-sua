import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { BOOST_MIN_ITEMS } from '../business-boosts/boost-eligibility';
import { isoCountryCode } from '../orders/delivery-pricing.util';
import { PostHogService } from './posthog.service';

export type ListingType = 'product' | 'rental';

export interface ListingCreatedInput {
  businessId: string;
  listingId: string;
  listingType: ListingType;
  currency?: string | null;
  categoryId?: string | number | null;
  isCookedFood?: boolean;
  source?: string;
}

const BUSINESS_FIELDS = `
  id
  user_id
  user { country }
  business_locations(
    where: { is_active: { _eq: true } }
    order_by: { is_primary: desc }
    limit: 1
  ) {
    address { country }
  }
`;

// businesses_by_pk: primary key.
// items(business_id): idx_items_business_id.
// business_locations(business_id): idx_business_locations_business.
const LISTING_CREATED_QUERY = `
  query PostHogListingCreated($businessId: uuid!) {
    businesses_by_pk(id: $businessId) { ${BUSINESS_FIELDS} }
    total: items_aggregate(where: { business_id: { _eq: $businessId } }) {
      aggregate { count }
    }
    active: items_aggregate(
      where: { business_id: { _eq: $businessId }, status: { _eq: active } }
    ) {
      aggregate { count }
    }
    threshold: items(
      where: { business_id: { _eq: $businessId }, status: { _eq: active } }
      order_by: [{ created_at: asc }, { id: asc }]
      offset: ${BOOST_MIN_ITEMS - 1}
      limit: 1
    ) {
      id
    }
  }
`;

const MILESTONE_QUERY = `
  query PostHogBoostMilestone($businessId: uuid!) {
    businesses_by_pk(id: $businessId) { ${BUSINESS_FIELDS} }
    active: items_aggregate(
      where: { business_id: { _eq: $businessId }, status: { _eq: active } }
    ) {
      aggregate { count }
    }
    threshold: items(
      where: { business_id: { _eq: $businessId }, status: { _eq: active } }
      order_by: [{ created_at: asc }, { id: asc }]
      offset: ${BOOST_MIN_ITEMS - 1}
      limit: 1
    ) {
      id
    }
    supported_payment_systems(where: { active: { _eq: true } }) {
      name
      country
    }
  }
`;

interface BusinessRow {
  id: string;
  user_id: string | null;
  user?: { country?: string | null } | null;
  business_locations?: Array<{ address?: { country?: string | null } | null }>;
}

function countryOf(b: BusinessRow): string | null {
  return isoCountryCode(
    b.user?.country ?? b.business_locations?.[0]?.address?.country ?? null
  );
}

const MAX_REMEMBERED = 10000;

/** Non-blocking merchant lifecycle analytics. Never throws into business flows. */
@Injectable()
export class MerchantAnalyticsService {
  private readonly logger = new Logger(MerchantAnalyticsService.name);
  private readonly milestones = new Set<string>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly posthog: PostHogService
  ) {}

  listingCreated(input: ListingCreatedInput): void {
    this.enqueue('business:' + input.businessId, async () => {
      const res = await this.hasura.executeQuery<{
        businesses_by_pk: BusinessRow | null;
        total?: { aggregate?: { count?: number } | null };
        active?: { aggregate?: { count?: number } | null };
        threshold?: Array<{ id: string }>;
      }>(LISTING_CREATED_QUERY, { businessId: input.businessId });
      const business = res?.businesses_by_pk;
      if (!business) return;
      const total = Number(res.total?.aggregate?.count ?? 0) || 0;
      const active = Number(res.active?.aggregate?.count ?? 0) || 0;
      this.posthog.capture({
        distinctId: business.user_id,
        event: 'listing_created',
        properties: {
          listing_id: input.listingId,
          business_id: input.businessId,
          listing_type: input.listingType,
          currency: input.currency ?? null,
          category_id:
            input.categoryId != null ? String(input.categoryId) : null,
          is_cooked_food: input.isCookedFood === true,
          creation_source: input.source ?? 'catalog',
          country_code: countryOf(business),
          business_item_count: total,
          active_item_count: active,
          is_first_listing: input.listingType === 'product' && active === 1,
        },
      });
      // Boost eligibility counts non-deleted product items (items.status = active).
      if (
        input.listingType === 'product' &&
        active >= BOOST_MIN_ITEMS &&
        res.threshold?.[0]?.id === input.listingId &&
        !this.milestones.has(input.businessId)
      ) {
        await this.checkMilestone(
          input.businessId,
          input.listingId,
          input.source ?? 'catalog'
        );
      }
    });
  }

  private async checkMilestone(
    businessId: string,
    itemId: string,
    via: string
  ): Promise<void> {
    if (this.milestones.has(businessId)) return;
    const res = await this.hasura.executeQuery<{
      businesses_by_pk: BusinessRow | null;
      active?: { aggregate?: { count?: number } | null };
      threshold?: Array<{ id: string }>;
      supported_payment_systems?: Array<{
        name?: string | null;
        country?: string | null;
      }>;
    }>(MILESTONE_QUERY, { businessId });
    const business = res?.businesses_by_pk;
    if (!business) return;
    const active = Number(res.active?.aggregate?.count ?? 0) || 0;
    if (active < BOOST_MIN_ITEMS) return;
    // The fifth non-deleted item (ordered by creation) owns the milestone, even
    // when several items are created concurrently.
    if (res.threshold?.[0]?.id !== itemId) return;

    const country = countryOf(business);
    const stripeCountries = (process.env.STRIPE_ENABLED_COUNTRIES || 'CA,US,PH')
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);
    const paymentSupported =
      !!country &&
      (res.supported_payment_systems ?? []).some((row) => {
        if (
          String(row.country ?? '')
            .trim()
            .toUpperCase() !== country
        )
          return false;
        const name = String(row.name ?? '')
          .trim()
          .toLowerCase();
        if (name === 'stripe') return stripeCountries.includes(country);
        return !!name && ['CM', 'GA'].includes(country);
      });

    this.remember(businessId);
    this.posthog.capture({
      distinctId: business.user_id,
      event: 'business_reached_5_items',
      properties: {
        business_id: businessId,
        listing_id: itemId,
        active_item_count: active,
        min_items_required: BOOST_MIN_ITEMS,
        country_code: country,
        payment_supported: paymentSupported,
        boost_eligible: paymentSupported,
        creation_source: via,
      },
    });
  }

  private remember(businessId: string): void {
    if (this.milestones.size >= MAX_REMEMBERED) {
      const first = this.milestones.values().next().value;
      if (first !== undefined) this.milestones.delete(first);
    }
    this.milestones.add(businessId);
  }

  private enabled(): boolean {
    try {
      return this.posthog?.isEnabled() === true;
    } catch {
      return false;
    }
  }

  private enqueue(key: string, task: () => Promise<void>): void {
    if (!this.enabled()) return;
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next: Promise<void> = previous
      .then(task)
      .catch(() => {
        this.logger.warn('PostHog merchant analytics failed');
      })
      .finally(() => {
        if (this.queues.get(key) === next) this.queues.delete(key);
      });
    this.queues.set(key, next);
  }
}
