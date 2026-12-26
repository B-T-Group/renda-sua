import { Injectable } from '@nestjs/common';
import { listingBuyerPrice } from '../order-pricing/order-pricing.util';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { ItemViewsService } from '../item-views/item-views.service';
import type { RequestContext } from '../auth/request-context';
import { isUuid } from '../common/uuid.util';
import {
  mergeWatchSignals,
  rankReelsByRelevance,
  type RankableReel,
  type ReelWatchSignal,
} from './reel-feed-rank.util';
import { isMissingReelViewReference } from './reel-view-error.util';

const FEED_SESSION_TTL_SECONDS = 3600;
const SESSION_FEED_CAP = 200;
const CANDIDATE_POOL = 500;
const VIEW_THRESHOLD_MS = 3000;
const WATCH_LOOKBACK_DAYS = 14;

const CANDIDATE_QUERY = `query RankedReelCandidates($where: reels_bool_exp!, $limit: Int!) {
  reels(
    where: $where
    order_by: [{ published_at: desc }, { created_at: desc }]
    limit: $limit
  ) { id business_id like_count published_at }
}`;

const REEL_SUBJECT_QUERY = `query($id:uuid!){
  reels_by_pk(id:$id){
    id subject_type subject_id business_id market_country
  }
}`;

const INVENTORY_FOR_ITEMS_QUERY = `query($itemIds:[uuid!]!, $country:String!){
  business_inventory(
    where:{
      item_id:{_in:$itemIds}
      is_active:{_eq:true}
      item_variant_id:{_is_null:true}
      business_location:{
        is_active:{_eq:true}
        address:{country:{_eq:$country}}
      }
    }
    order_by:[{quantity:desc},{updated_at:desc}]
  ){
    id item_id selling_price commission_bps legacy_client_price legacy_commission_bps
    business_location{business_id commission_pricing_mode}
    item{name currency export_available}
  }
}`;

const RENTAL_LISTINGS_QUERY = `query($itemIds:[uuid!]!, $country:String!){
  rental_location_listings(
    where:{
      rental_item_id:{_in:$itemIds}
      is_active:{_eq:true}
      deleted_at:{_is_null:true}
      moderation_status:{_eq:approved}
      business_location:{
        is_active:{_eq:true}
        address:{country:{_eq:$country}}
      }
    }
    order_by:[{updated_at:desc}]
  ){
    id rental_item_id base_price_per_day
    business_location{business_id}
    rental_item{name currency}
  }
}`;

const SUBJECT_NAMES_QUERY = `query($itemIds:[uuid!]!, $rentalIds:[uuid!]!){
  items(where:{id:{_in:$itemIds}}){id name}
  rental_items(where:{id:{_in:$rentalIds}}){id name}
}`;

export type FeedReel = {
  id: string;
  business_id: string;
  subject_type: string;
  subject_id: string;
  caption: string | null;
  video_url: string | null;
  thumbnail_url: string | null;
  market_country: string;
  like_count: number;
  view_count: number;
  duration_ms: number | null;
  published_at: string | null;
  prompt_preset?: string | null;
  business: { id: string; name: string };
  liked?: boolean;
  purchasable?: boolean;
  /** Resolved `business_inventory.id` for checkout when subject is a catalog item. */
  inventoryItemId?: string | null;
  /** Export-only item: never purchasable (no Buy / cart), in any market. */
  export_only?: boolean;
  /** Catalog or rental product name for the overlay. */
  productName?: string | null;
  /** Live listing price when inventory (or rental listing) is available in this market. */
  price?: number | null;
  currency?: string | null;
  /** Active rental listing in the shopper market when subject is a rental item. */
  rentalListingId?: string | null;
};

type RecordViewParams = {
  reelId: string;
  userId?: string | null;
  sessionId?: string;
  watchTimeMs: number;
};

type ReelSubject = {
  id: string;
  subject_type: string;
  subject_id: string;
  business_id: string;
  market_country: string;
};

type InventoryRow = {
  id: string;
  item_id: string;
  selling_price?: number | string | null;
  commission_bps?: number | string | null;
  legacy_client_price?: number | string | null;
  legacy_commission_bps?: number | string | null;
  business_location: { business_id: string; commission_pricing_mode?: string | null };
  item?: {
    name?: string | null;
    currency?: string | null;
    export_available?: boolean | null;
  } | null;
};

type InventoryRef = {
  id: string;
  exportOnly: boolean;
  productName: string | null;
  price: number | null;
  currency: string | null;
};

type RentalListingRow = {
  id: string;
  rental_item_id: string;
  base_price_per_day?: number | string | null;
  business_location: { business_id: string };
  rental_item?: { name?: string | null; currency?: string | null } | null;
};

type RentalListingRef = {
  id: string;
  productName: string | null;
  price: number | null;
  currency: string | null;
};

type FeedPageParams = {
  userId: string | null;
  country: string;
  sessionId?: string;
  offset: number;
  limit: number;
};

type ItemSubject = {
  subject_type: string;
  subject_id: string;
  business_id: string;
};

@Injectable()
export class ReelsFeedService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly catalogCache: CatalogCacheService,
    private readonly itemViews: ItemViewsService
  ) {}

  async getFeed(params: {
    ctx?: RequestContext;
    country?: string;
    cursor?: string;
    limit?: number;
    sessionId?: string;
  }): Promise<{ items: FeedReel[]; nextCursor: string | null }> {
    const country = this.resolveFeedCountry(params.country);
    if (!country) return { items: [], nextCursor: null };
    const limit = Math.min(Math.max(params.limit ?? 10, 1), 25);
    const userId = this.resolveUserId(params.ctx);
    const page = await this.resolveFeedPage({
      userId,
      country,
      sessionId: params.sessionId,
      offset: this.parseCursor(params.cursor),
      limit,
    });
    const items = await this.hydrateFeedRows(page.ids, country, userId);
    return { items, nextCursor: page.nextCursor };
  }

  async hasFeedContent(country?: string): Promise<{ hasContent: boolean }> {
    const code = this.resolveFeedCountry(country);
    if (!code) return { hasContent: false };
    const result = await this.hasura.executeQuery<{
      reels: Array<{ id: string }>;
    }>(
      `query($where:reels_bool_exp!){
        reels(where:$where,limit:1){id}
      }`,
      { where: this.candidateWhere([], code) }
    );
    return { hasContent: (result.reels?.length ?? 0) > 0 };
  }

  async recordView(params: RecordViewParams): Promise<void> {
    if (params.watchTimeMs < VIEW_THRESHOLD_MS) return;
    if (!isUuid(params.reelId)) return;
    const reel = await this.loadReelSubject(params.reelId);
    if (!reel) return;
    if (!(await this.persistQualifiedView(params))) return;
    await this.trackUnderlyingItemView(reel, params);
  }

  async setLike(userId: string, reelId: string, liked: boolean): Promise<void> {
    if (liked) {
      await this.insertLikeIfNew(userId, reelId);
      return;
    }
    await this.deleteLikeIfPresent(userId, reelId);
  }

  private async persistQualifiedView(params: RecordViewParams): Promise<boolean> {
    try {
      await this.insertViewEvent(params);
      await this.incrementViewCount(params.reelId);
      return true;
    } catch (error: any) {
      if (isMissingReelViewReference(error)) return false;
      throw error;
    }
  }

  private resolveFeedCountry(country?: string): string | null {
    const code = country?.trim().toUpperCase();
    return code || null;
  }

  private parseCursor(cursor?: string): number {
    return cursor ? Number.parseInt(cursor, 10) || 0 : 0;
  }

  private async loadReelSubject(reelId: string): Promise<ReelSubject | null> {
    const result = await this.hasura.executeQuery<{
      reels_by_pk: ReelSubject | null;
    }>(REEL_SUBJECT_QUERY, { id: reelId });
    return result.reels_by_pk?.id ? result.reels_by_pk : null;
  }

  private async trackUnderlyingItemView(
    reel: ReelSubject,
    params: RecordViewParams
  ): Promise<void> {
    if (reel.subject_type !== 'item') return;
    const viewer = this.productViewer(params);
    if (!viewer) return;
    const inventoryId = await this.resolveItemInventoryId(reel);
    if (!inventoryId) return;
    await this.itemViews.trackView(inventoryId, viewer.type, viewer.id);
  }

  private productViewer(params: RecordViewParams): { type: string; id: string } | null {
    if (params.userId && isUuid(params.userId)) {
      return { type: 'user', id: params.userId };
    }
    const sessionId = params.sessionId?.trim();
    return sessionId ? { type: 'anon', id: sessionId } : null;
  }

  private async resolveItemInventoryId(reel: ReelSubject): Promise<string | null> {
    const map = await this.loadInventoryIdsForItemSubjects(
      [reel],
      reel.market_country
    );
    return map.get(`${reel.business_id}:${reel.subject_id}`)?.id ?? null;
  }

  private async insertViewEvent(params: RecordViewParams): Promise<void> {
    await this.hasura.executeMutation(
      `mutation TrackReelView($object: reel_view_events_insert_input!) {
        insert_reel_view_events_one(object: $object) { id }
      }`,
      { object: this.viewEventObject(params) }
    );
  }

  private viewEventObject(params: RecordViewParams) {
    return {
      reel_id: params.reelId,
      user_id: params.userId && isUuid(params.userId) ? params.userId : null,
      session_id: params.sessionId || null,
      watch_time_ms: params.watchTimeMs,
      completed: params.watchTimeMs >= 15000,
      last_served_at: new Date().toISOString(),
    };
  }

  private async incrementViewCount(reelId: string): Promise<void> {
    await this.hasura.executeMutation(
      `mutation IncReelViews($id: uuid!) {
        update_reels_by_pk(pk_columns: { id: $id }, _inc: { view_count: 1 }) { id }
      }`,
      { id: reelId }
    );
  }

  private resolveUserId(ctx?: RequestContext): string | null {
    if (!ctx?.userId || ctx.userId === 'anonymous') return null;
    return ctx.userId;
  }

  private async resolveFeedPage(
    params: FeedPageParams
  ): Promise<{ ids: string[]; nextCursor: string | null }> {
    const sessionKey = this.sessionKey(params);
    if (sessionKey) return this.pageFromSession({ ...params, sessionKey });
    return this.pageWithoutSession(params);
  }

  private sessionKey(params: FeedPageParams): string | null {
    if (!params.sessionId) return null;
    const viewer = params.userId || 'anon';
    return `reels-feed:${params.sessionId}:${viewer}:${params.country}`;
  }

  private async pageWithoutSession(
    params: FeedPageParams
  ): Promise<{ ids: string[]; nextCursor: string | null }> {
    const blockedIds = await this.blockedIdsFor(params.userId);
    const ids = await this.loadRankedReelIds({ ...params, blockedIds });
    const hasMore = ids.length === params.limit;
    return {
      ids,
      nextCursor: hasMore ? String(params.offset + params.limit) : null,
    };
  }

  private async pageFromSession(
    params: FeedPageParams & { sessionKey: string }
  ): Promise<{ ids: string[]; nextCursor: string | null }> {
    let frozen = await this.loadSessionIds(params.sessionKey);
    if (!frozen?.length) frozen = await this.freezeSession(params);
    const remaining = frozen.slice(params.offset);
    const hasMore = remaining.length > params.limit;
    return {
      ids: remaining.slice(0, params.limit),
      nextCursor: hasMore ? String(params.offset + params.limit) : null,
    };
  }

  private async freezeSession(params: FeedPageParams & { sessionKey: string }) {
    const blockedIds = await this.blockedIdsFor(params.userId);
    const frozen = await this.loadRankedReelIds({
      ...params,
      blockedIds,
      limit: SESSION_FEED_CAP,
      offset: 0,
    });
    if (frozen.length) await this.storeSession(params.sessionKey, frozen);
    return frozen;
  }

  private async storeSession(sessionKey: string, ids: string[]): Promise<void> {
    await this.catalogCache.set(sessionKey, JSON.stringify(ids), {
      ttlSeconds: FEED_SESSION_TTL_SECONDS,
    });
  }

  private async blockedIdsFor(userId: string | null): Promise<string[]> {
    return userId ? this.loadBlockedBusinessIds(userId) : [];
  }

  private async loadRankedReelIds(params: {
    blockedIds: string[];
    userId: string | null;
    country: string;
    sessionId?: string;
    limit: number;
    offset: number;
  }): Promise<string[]> {
    const candidates = await this.loadCandidateReels(
      params.blockedIds,
      params.country
    );
    if (!candidates.length) return [];
    return this.rankCandidateIds(candidates, params);
  }

  private async rankCandidateIds(
    candidates: RankableReel[],
    params: {
      userId: string | null;
      sessionId?: string;
      limit: number;
      offset: number;
    }
  ): Promise<string[]> {
    const [followed, watches] = await Promise.all([
      params.userId
        ? this.loadFollowedBusinessIds(params.userId)
        : Promise.resolve(new Set<string>()),
      this.loadWatchSignals({
        userId: params.userId,
        sessionId: params.sessionId,
        reelIds: candidates.map((r) => r.id),
      }),
    ]);
    return rankReelsByRelevance({
      reels: candidates,
      followedBusinessIds: followed,
      watchByReelId: watches,
    })
      .slice(params.offset, params.offset + params.limit)
      .map((r) => r.id);
  }

  private async loadCandidateReels(
    blockedIds: string[],
    country: string
  ): Promise<RankableReel[]> {
    const result = await this.hasura.executeQuery<{ reels: RankableReel[] }>(
      CANDIDATE_QUERY,
      { where: this.candidateWhere(blockedIds, country), limit: CANDIDATE_POOL }
    );
    return result.reels ?? [];
  }

  private candidateWhere(
    blockedIds: string[],
    country: string
  ): Record<string, unknown> {
    const where: Record<string, unknown> = {
      moderation_status: { _eq: 'approved' },
      processing_status: { _eq: 'ready' },
      is_active: { _eq: true },
      video_url: { _is_null: false },
      deleted_at: { _is_null: true },
      market_country: { _eq: country },
    };
    if (blockedIds.length) where.business_id = { _nin: blockedIds };
    return where;
  }

  private async loadFollowedBusinessIds(userId: string): Promise<Set<string>> {
    const result = await this.hasura.executeQuery<{
      business_follows: Array<{ business_id: string }>;
    }>(
      `query($userId:uuid!){
        business_follows(where:{user_id:{_eq:$userId}}){business_id}
      }`,
      { userId }
    );
    return new Set((result.business_follows ?? []).map((r) => r.business_id));
  }

  private async loadWatchSignals(params: {
    userId: string | null;
    sessionId?: string;
    reelIds: string[];
  }): Promise<Map<string, ReelWatchSignal>> {
    if (!params.reelIds.length) return new Map();
    if (!params.userId && !params.sessionId) return new Map();
    const since = new Date(
      Date.now() - WATCH_LOOKBACK_DAYS * 24 * 60 * 60_000
    ).toISOString();
    const viewerFilter = params.userId
      ? { user_id: { _eq: params.userId } }
      : { session_id: { _eq: params.sessionId } };
    const result = await this.hasura.executeQuery<{
      reel_view_events: ReelWatchSignal[];
    }>(
      `query($where:reel_view_events_bool_exp!){
        reel_view_events(where:$where){
          reel_id watch_time_ms completed
        }
      }`,
      {
        where: {
          _and: [
            viewerFilter,
            { reel_id: { _in: params.reelIds } },
            { created_at: { _gte: since } },
          ],
        },
      }
    );
    return mergeWatchSignals(result.reel_view_events ?? []);
  }

  private async loadSessionIds(sessionKey: string): Promise<string[] | null> {
    const raw = await this.catalogCache.get(sessionKey);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as string[];
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async hydrateFeedRows(
    ids: string[],
    country: string,
    userId?: string | null
  ): Promise<FeedReel[]> {
    if (!ids.length) return [];
    const items = await this.loadFeedRows(ids, country);
    return this.attachLikes(items, userId);
  }

  private async loadFeedRows(ids: string[], country: string): Promise<FeedReel[]> {
    const rows = await this.queryFeedRows(ids);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const matched = ids
      .map((id) => byId.get(id))
      .filter((r) => this.isMarketReel(r, country));
    const withSubjects = await this.attachSubjectCommerce(matched, country);
    return withSubjects.map((r) => ({
      ...r,
      purchasable: Boolean(r.inventoryItemId) && r.export_only !== true,
    }));
  }

  private isMarketReel(
    reel: FeedReel | undefined,
    country: string
  ): reel is FeedReel {
    return reel?.market_country?.trim().toUpperCase() === country;
  }

  private async queryFeedRows(ids: string[]): Promise<FeedReel[]> {
    const result = await this.hasura.executeQuery<{ reels: FeedReel[] }>(
      `query($ids:[uuid!]!){
        reels(where:{id:{_in:$ids}}){
          id business_id subject_type subject_id caption video_url thumbnail_url
          market_country like_count view_count duration_ms published_at prompt_preset
          business { id name }
        }
      }`,
      { ids }
    );
    return result.reels ?? [];
  }

  private async attachLikes(
    items: FeedReel[],
    userId?: string | null
  ): Promise<FeedReel[]> {
    if (!userId || !items.length) return items;
    const liked = await this.loadLikedIds(
      userId,
      items.map((i) => i.id)
    );
    return items.map((r) => ({ ...r, liked: liked.has(r.id) }));
  }

  private async attachSubjectCommerce(
    reels: FeedReel[],
    country: string
  ): Promise<FeedReel[]> {
    const [inventoryByKey, rentalByKey, namesByKey] = await Promise.all([
      this.loadInventoryIdsForItemSubjects(reels, country),
      this.loadRentalListingsForSubjects(reels, country),
      this.loadSubjectNames(reels),
    ]);
    return reels.map((r) =>
      this.mergeCommerceOntoReel(r, inventoryByKey, rentalByKey, namesByKey)
    );
  }

  private mergeCommerceOntoReel(
    reel: FeedReel,
    inventoryByKey: Map<string, InventoryRef>,
    rentalByKey: Map<string, RentalListingRef>,
    namesByKey: Map<string, string>
  ): FeedReel {
    const inv = this.inventoryRefFor(reel, inventoryByKey);
    const rental = this.rentalRefFor(reel, rentalByKey);
    const fallbackName =
      namesByKey.get(`${reel.subject_type}:${reel.subject_id}`) ?? null;
    return {
      ...reel,
      inventoryItemId: inv?.id ?? null,
      rentalListingId: rental?.id ?? null,
      productName: inv?.productName ?? rental?.productName ?? fallbackName,
      price: inv?.price ?? rental?.price ?? null,
      currency: inv?.currency ?? rental?.currency ?? null,
      ...(inv?.exportOnly ? { export_only: true } : {}),
    };
  }

  private inventoryRefFor(
    reel: ItemSubject,
    inventoryByKey: Map<string, InventoryRef>
  ): InventoryRef | null {
    if (reel.subject_type !== 'item') return null;
    return inventoryByKey.get(`${reel.business_id}:${reel.subject_id}`) ?? null;
  }

  private rentalRefFor(
    reel: ItemSubject,
    rentalByKey: Map<string, RentalListingRef>
  ): RentalListingRef | null {
    if (reel.subject_type !== 'rental') return null;
    return rentalByKey.get(`${reel.business_id}:${reel.subject_id}`) ?? null;
  }

  private async loadInventoryIdsForItemSubjects(
    reels: ItemSubject[],
    country: string
  ): Promise<Map<string, InventoryRef>> {
    const itemIds = this.subjectIdsForType(reels, 'item');
    if (!itemIds.length) return new Map();
    const rows = await this.queryInventoryForItems(itemIds, country);
    return this.indexInventoryByBusinessItem(rows);
  }

  private async loadRentalListingsForSubjects(
    reels: ItemSubject[],
    country: string
  ): Promise<Map<string, RentalListingRef>> {
    const itemIds = this.subjectIdsForType(reels, 'rental');
    if (!itemIds.length) return new Map();
    const rows = await this.queryRentalListings(itemIds, country);
    return this.indexRentalListings(rows);
  }

  private async loadSubjectNames(
    reels: ItemSubject[]
  ): Promise<Map<string, string>> {
    const itemIds = this.subjectIdsForType(reels, 'item');
    const rentalIds = this.subjectIdsForType(reels, 'rental');
    if (!itemIds.length && !rentalIds.length) return new Map();
    const result = await this.hasura.executeQuery<{
      items: Array<{ id: string; name: string }>;
      rental_items: Array<{ id: string; name: string }>;
    }>(SUBJECT_NAMES_QUERY, { itemIds, rentalIds });
    const map = new Map<string, string>();
    for (const row of result.items ?? []) map.set(`item:${row.id}`, row.name);
    for (const row of result.rental_items ?? []) {
      map.set(`rental:${row.id}`, row.name);
    }
    return map;
  }

  private subjectIdsForType(reels: ItemSubject[], type: string): string[] {
    return [
      ...new Set(
        reels
          .filter((r) => r.subject_type === type)
          .map((r) => r.subject_id)
          .filter(Boolean)
      ),
    ];
  }

  private async queryInventoryForItems(
    itemIds: string[],
    country: string
  ): Promise<InventoryRow[]> {
    const result = await this.hasura.executeQuery<{
      business_inventory: InventoryRow[];
    }>(INVENTORY_FOR_ITEMS_QUERY, { itemIds, country });
    return result.business_inventory ?? [];
  }

  private async queryRentalListings(
    itemIds: string[],
    country: string
  ): Promise<RentalListingRow[]> {
    const result = await this.hasura.executeQuery<{
      rental_location_listings: RentalListingRow[];
    }>(RENTAL_LISTINGS_QUERY, { itemIds, country });
    return result.rental_location_listings ?? [];
  }

  private indexInventoryByBusinessItem(
    rows: InventoryRow[]
  ): Map<string, InventoryRef> {
    const map = new Map<string, InventoryRef>();
    for (const row of rows) {
      const key = `${row.business_location.business_id}:${row.item_id}`;
      if (map.has(key)) continue;
      map.set(key, {
        id: row.id,
        exportOnly: row.item?.export_available === true,
        productName: row.item?.name?.trim() || null,
        price: this.toNumberOrNull(listingBuyerPrice(row)),
        currency: row.item?.currency?.trim()?.toUpperCase() || null,
      });
    }
    return map;
  }

  private indexRentalListings(
    rows: RentalListingRow[]
  ): Map<string, RentalListingRef> {
    const map = new Map<string, RentalListingRef>();
    for (const row of rows) {
      const key = `${row.business_location.business_id}:${row.rental_item_id}`;
      if (map.has(key)) continue;
      map.set(key, {
        id: row.id,
        productName: row.rental_item?.name?.trim() || null,
        price: this.toNumberOrNull(row.base_price_per_day),
        currency: row.rental_item?.currency?.trim()?.toUpperCase() || null,
      });
    }
    return map;
  }

  private toNumberOrNull(value: number | string | null | undefined): number | null {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  private async insertLikeIfNew(userId: string, reelId: string): Promise<void> {
    const res = await this.hasura.executeMutation<{
      insert_reel_likes: { affected_rows: number };
    }>(
      `mutation LikeReel($reelId: uuid!, $userId: uuid!) {
        insert_reel_likes(
          objects: [{ reel_id: $reelId, user_id: $userId }]
          on_conflict: { constraint: reel_likes_pkey, update_columns: [] }
        ) { affected_rows }
      }`,
      { reelId, userId }
    );
    if (!res.insert_reel_likes?.affected_rows) return;
    await this.hasura.executeMutation(
      `mutation IncLike($id: uuid!) {
        update_reels_by_pk(pk_columns: { id: $id }, _inc: { like_count: 1 }) { id }
      }`,
      { id: reelId }
    );
  }

  private async deleteLikeIfPresent(
    userId: string,
    reelId: string
  ): Promise<void> {
    const res = await this.hasura.executeMutation<{
      delete_reel_likes: { affected_rows: number };
    }>(
      `mutation UnlikeReel($reelId: uuid!, $userId: uuid!) {
        delete_reel_likes(
          where: { reel_id: { _eq: $reelId }, user_id: { _eq: $userId } }
        ) { affected_rows }
      }`,
      { reelId, userId }
    );
    if (!res.delete_reel_likes?.affected_rows) return;
    await this.hasura.executeMutation(
      `mutation DecLike($id: uuid!) {
        update_reels_by_pk(pk_columns: { id: $id }, _inc: { like_count: -1 }) { id }
      }`,
      { id: reelId }
    );
  }

  private async loadBlockedBusinessIds(userId: string): Promise<string[]> {
    const res = await this.hasura.executeQuery<{
      business_blocks: Array<{ business_id: string }>;
    }>(
      `query Blocks($userId: uuid!) {
        business_blocks(where: { blocker_user_id: { _eq: $userId } }) {
          business_id
        }
      }`,
      { userId }
    );
    return (res.business_blocks ?? []).map((b) => b.business_id);
  }

  private async loadLikedIds(
    userId: string,
    reelIds: string[]
  ): Promise<Set<string>> {
    if (!reelIds.length) return new Set();
    const res = await this.hasura.executeQuery<{
      reel_likes: Array<{ reel_id: string }>;
    }>(
      `query Liked($userId: uuid!, $ids: [uuid!]!) {
        reel_likes(where: { user_id: { _eq: $userId }, reel_id: { _in: $ids } }) {
          reel_id
        }
      }`,
      { userId, ids: reelIds }
    );
    return new Set((res.reel_likes ?? []).map((l) => l.reel_id));
  }
}
