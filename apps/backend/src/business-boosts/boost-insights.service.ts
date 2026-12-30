import { ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import type { Configuration } from '../config/configuration';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { META_MARKETING_CLIENT, type MetaMarketingClient } from '../meta-marketing/meta-marketing.types';
import { BoostMetaService } from './boost-meta.service';
import { BOOST_FEE_TAX_INCLUDED } from './business-boost-pricing';
import { BusinessBoostsService } from './business-boosts.service';
import {
  BOOST_ATTRIBUTION_WINDOW_DAYS,
  budgetUsedPercent,
  insightsRange,
  mapInsightsRow,
} from './boost-insights.util';
import { absoluteImageUrl } from './boost-catalog.util';

interface SyncRow {
  id: string;
  status: string;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_spend_cad: number | string;
  duration_days: number;
  starts_at: string | null;
  activated_at: string | null;
  ends_at: string | null;
}

const SYNC_FIELDS = 'id status meta_campaign_id meta_adset_id meta_spend_cad duration_days starts_at activated_at ends_at';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Rolling window: an active boost this close to (or past) ends_at with budget left gets a new end date. */
export const BOOST_ROLLING_EXTENSION_LEAD_MS = 12 * 60 * 60 * 1000;

// Live: partial idx_business_boosts_live_status; recent: partial idx_business_boosts_recently_completed.
const SYNC_CANDIDATES_GQL = `
  query BoostsForInsights($since: timestamptz!, $limit: Int!) {
    live: business_boosts(
      where: { status: { _in: ["active", "paused"] }, meta_campaign_id: { _is_null: false } }
      order_by: [{ updated_at: asc }]
      limit: $limit
    ) { ${SYNC_FIELDS} }
    recent: business_boosts(
      where: { status: { _eq: "completed" }, completed_at: { _gt: $since }, meta_campaign_id: { _is_null: false } }
      order_by: [{ completed_at: asc }]
      limit: $limit
    ) { ${SYNC_FIELDS} }
  }
`;

// Only while still active: a concurrent pause / completion is not overwritten.
const EXTEND_ENDS_AT_GQL = `
  mutation ExtendBoostEnd($id: uuid!, $end: timestamptz!) {
    update_business_boosts(where: { id: { _eq: $id }, status: { _eq: "active" } }, _set: { ends_at: $end }) {
      affected_rows
    }
  }
`;

const UPSERT_SNAPSHOTS_GQL = `
  mutation UpsertBoostSnapshots($objects: [business_boost_stats_snapshots_insert_input!]!, $id: uuid!, $set: business_boosts_set_input!) {
    insert_business_boost_stats_snapshots(
      objects: $objects
      on_conflict: {
        constraint: uq_business_boost_stats_day
        update_columns: [impressions, reach, clicks, link_clicks, ctr, spend_cad, cpc_cad, raw, captured_at]
      }
    ) { affected_rows }
    update_business_boosts_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

// uq_business_boost_stats_day (boost_id, snapshot_date) backs the nested order/limit.
const STATS_GQL = `
  query BoostStats($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id business_id business_location_id status currency ad_budget_amount fee_amount total_amount meta_spend_cad meta_spend_to_date_cad
      starts_at ends_at activated_at completed_at created_at meta_last_synced_at meta_insights_totals
      stats_snapshots(order_by: [{ snapshot_date: asc }], limit: 62) {
        snapshot_date impressions reach clicks link_clicks ctr spend_cad cpc_cad store_visits attributed_orders
      }
    }
  }
`;

/**
 * Store views = accumulated item views (item_view_events) across every inventory row of the whole
 * business (all of its locations) inside the boost window (Samuel, 2026-12-19; business-wide since
 * 2026-12-20, because a multi-location business can be boosted on a location that holds no inventory,
 * e.g. Blasong - Joliette whose books live under CoachBlaise - Joliette). item_view_events keeps
 * one row per item + viewer and moves last_viewed_at forward on repeat views, so a count is
 * "distinct viewer-item views whose latest view falls in the window".
 *
 * Reads the business's locations (idx_business_locations_business) with their business_inventory
 * rows (idx_business_inventory_location) and, per
 * inventory row, through the item_view_events array relationship, which Postgres serves with an
 * Index Only Scan on item_view_events_inventory_item_id_last_viewed_at_idx (inventory_item_id,
 * last_viewed_at). The flat item_view_events_aggregate filtered through business_inventory instead
 * seq-scans item_view_events. Inactive (e.g. sold-out) inventory rows are included on purpose: views
 * earned during the boost still count. item_view_events has no platform, so app views = total views.
 * Rows are read (last_viewed_at only, capped per inventory row) to bucket views per Douala day,
 * matching the Meta daily snapshots.
 */
const STORE_VIEWS_GQL = `
  query BoostStoreViews($businessId: uuid!, $since: timestamptz!, $until: timestamptz!, $limit: Int!) {
    business_locations(where: { business_id: { _eq: $businessId } }) {
      id
      business_inventory {
        id
        views: item_view_events_aggregate(
          where: { last_viewed_at: { _gte: $since, _lte: $until } }
        ) { aggregate { count } }
        item_view_events(
          where: { last_viewed_at: { _gte: $since, _lte: $until } }
          order_by: [{ last_viewed_at: asc }]
          limit: $limit
        ) { last_viewed_at }
      }
    }
  }
`;

/** Upper bound on rows read for the daily store-view breakdown; totals stay exact from aggregates. */
export const STORE_VIEWS_DAILY_ROW_LIMIT = 5000;

/** How many items the boost details "Most viewed items" list shows. */
export const TOP_VIEWED_ITEMS_LIMIT = 5;

/**
 * Name + primary photo (lowest display_order, thumbnail when ready) for the top viewed inventory rows
 * only. Reads business_inventory by primary key (at most TOP_VIEWED_ITEMS_LIMIT ids) and item_images
 * through idx_item_images_item_id; scoped to the boost's business as a safety net.
 */
const TOP_VIEWED_ITEMS_GQL = `
  query BoostTopViewedItems($ids: [uuid!]!, $businessId: uuid!) {
    business_inventory(
      where: { id: { _in: $ids }, business_location: { business_id: { _eq: $businessId } } }
    ) {
      id
      item_id
      item {
        name
        item_images(order_by: [{ display_order: asc }], limit: 1) { image_url display_url }
      }
    }
  }
`;

const DOUALA_OFFSET_MS = 60 * 60 * 1000;

/** Douala (UTC+1, no DST) calendar day of a timestamp, same day convention as Meta snapshots. */
export function doualaDay(iso: string): string | null {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + DOUALA_OFFSET_MS).toISOString().slice(0, 10);
}

export interface BoostStoreViewsDaily {
  date: string;
  store_views: number;
  store_app_views: number;
}

export interface BoostStoreViews {
  store_views_since_start: number;
  store_app_views_since_start: number;
  store_views_since: string | null;
  store_views_until: string | null;
  store_views_daily: BoostStoreViewsDaily[];
  store_views_daily_truncated: boolean;
  /** Up to TOP_VIEWED_ITEMS_LIMIT inventory rows with the most views in the boost window. */
  top_viewed_items: BoostTopViewedItem[];
}

export interface BoostTopViewedItem {
  inventory_item_id: string;
  item_id: string | null;
  name: string;
  image_url: string | null;
  views_since_start: number;
}

const EMPTY_STORE_VIEWS: BoostStoreViews = {
  store_views_since_start: 0,
  store_app_views_since_start: 0,
  store_views_since: null,
  store_views_until: null,
  store_views_daily: [],
  store_views_daily_truncated: false,
  top_viewed_items: [],
};

/**
 * Pulls Meta insights for running and paused boosts (and for 3 days after they end, for Meta's late
 * restatements) into our own tables, so the business stats screen never calls Meta live.
 * Also the spend guard and the end rule (Samuel, 2026-12-17): a boost ends only when its CAD budget
 * is spent (ad set lifetime_budget is the hard cap). An active boost close to ends_at with budget
 * left gets its ad set end_time rolled forward by duration_days instead of being completed.
 */
@Injectable()
export class BoostInsightsService {
  private readonly logger = new Logger(BoostInsightsService.name);
  private running = false;

  constructor(
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly boostMeta: BoostMetaService,
    @Optional() private readonly config?: ConfigService<Configuration>
  ) {}

  /** Every 2 hours. No-op with the stub client. */
  @Cron('13 */2 * * *')
  async syncCron(): Promise<void> {
    if (this.meta.kind === 'stub' || this.running) return;
    this.running = true;
    try {
      const out = await this.syncAll();
      if (out.synced > 0) this.logger.log(`Boost insights: ${out.synced} synced, ${out.paused} paused, ${out.completed} completed`);
    } catch (error) {
      this.logger.error(`Boost insights sync failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  async syncAll(now = new Date(), limit = 100): Promise<{ synced: number; paused: number; completed: number }> {
    const since = new Date(now.getTime() - BOOST_ATTRIBUTION_WINDOW_DAYS * 24 * 3600 * 1000).toISOString();
    const res = await this.hasura.executeQuery<{ live: SyncRow[]; recent: SyncRow[] }>(SYNC_CANDIDATES_GQL, { since, limit });
    const rows = [...(res?.live ?? []), ...(res?.recent ?? [])];
    let synced = 0;
    let paused = 0;
    let completed = 0;
    for (const row of rows) {
      try {
        const out = await this.syncOne(row, now);
        synced++;
        if (out.paused) paused++;
        if (out.completed) completed++;
      } catch (error) {
        this.logger.warn(`Boost ${row.id} insights failed: ${(error as Error).message}`);
      }
    }
    return { synced, paused, completed };
  }

  async syncOne(row: SyncRow, now = new Date()): Promise<{ paused: boolean; completed: boolean }> {
    if (!row.meta_campaign_id) return { paused: false, completed: false };
    const range = insightsRange({ startsAt: row.starts_at, activatedAt: row.activated_at, endsAt: row.ends_at, now });
    const [daily, total] = await Promise.all([
      range ? this.meta.getCampaignInsightsDaily(row.meta_campaign_id, range.since, range.until) : Promise.resolve([]),
      this.meta.getCampaignInsightsTotal(row.meta_campaign_id),
    ]);
    const capturedAt = now.toISOString();
    const objects = daily.map((d) => ({ boost_id: row.id, snapshot_date: d.date_start, ...mapInsightsRow(d), raw: d, captured_at: capturedAt }));
    const totals = total ? mapInsightsRow(total) : null;
    const spent = totals?.spend_cad ?? objects.reduce((sum, o) => sum + o.spend_cad, 0);
    const set = {
      meta_spend_to_date_cad: Math.round(spent * 100) / 100,
      meta_last_synced_at: capturedAt,
      ...(totals ? { meta_insights_totals: { ...totals, synced_at: capturedAt } } : {}),
    };
    await this.hasura.executeMutation(UPSERT_SNAPSHOTS_GQL, { objects, id: row.id, set });

    let paused = false;
    let completed = false;
    if (row.status === 'active' || row.status === 'paused') {
      const from = row.status as 'active' | 'paused';
      const budget = Number(row.meta_spend_cad);
      if (budget > 0 && spent >= budget) {
        // Spend guard: never let Meta spend past what the business paid for. The budget is the only end.
        await this.boostMeta.pause(row.id);
        paused = true;
        completed = await this.boosts.transition(
          row.id,
          'completed',
          from === 'paused' ? { paused_at: null, paused_by: null } : {},
          from
        );
      } else if (from === 'active' && this.needsRollingExtension(row, now)) {
        await this.extendRollingWindow(row, now);
      }
    }
    return { paused, completed };
  }

  /** Active, budget left, and within 12 h of (or past) ends_at. */
  private needsRollingExtension(row: SyncRow, now: Date): boolean {
    if (!row.ends_at || !(row.duration_days > 0) || !row.meta_adset_id) return false;
    const endsAt = new Date(row.ends_at).getTime();
    if (!Number.isFinite(endsAt)) return false;
    return endsAt - now.getTime() <= BOOST_ROLLING_EXTENSION_LEAD_MS;
  }

  /** Same lifetime budget (spend so far still counts); only the end date moves to now + duration_days. */
  private async extendRollingWindow(row: SyncRow, now: Date): Promise<void> {
    const end = new Date(now.getTime() + row.duration_days * DAY_MS).toISOString();
    await this.meta.updateAdSetSchedule(row.meta_adset_id as string, null, end);
    await this.hasura.executeMutation(EXTEND_ENDS_AT_GQL, { id: row.id, end });
    this.logger.log(`Boost ${row.id}: budget not spent yet, end moved to ${end}`);
  }

  /**
   * Store views (accumulated item views) of the whole business, all locations, from the boost start (activated_at, else starts_at, else
   * created_at) until completed_at, or now while it runs. Best-effort: a failure returns zeros so
   * the Meta stats still load.
   */
  private async getStoreViews(b: {
    business_id?: string | null;
    activated_at?: string | null;
    starts_at?: string | null;
    created_at?: string | null;
    completed_at?: string | null;
  }): Promise<BoostStoreViews> {
    const businessId = b.business_id;
    const since = b.activated_at || b.starts_at || b.created_at || null;
    if (!businessId || !isUuid(businessId) || !since || !Number.isFinite(new Date(since).getTime())) {
      return { ...EMPTY_STORE_VIEWS };
    }
    const sinceIso = new Date(since).toISOString();
    const untilIso =
      b.completed_at && Number.isFinite(new Date(b.completed_at).getTime())
        ? new Date(b.completed_at).toISOString()
        : new Date().toISOString();
    try {
      type InventoryViews = {
        id: string;
        views?: { aggregate?: { count?: number | null } | null } | null;
        item_view_events?: Array<{ last_viewed_at: string }> | null;
      };
      const res = await this.hasura.executeQuery<{
        business_locations?: Array<{ id: string; business_inventory?: InventoryViews[] | null }> | null;
      }>(STORE_VIEWS_GQL, {
        businessId,
        since: sinceIso,
        until: untilIso,
        limit: STORE_VIEWS_DAILY_ROW_LIMIT,
      });
      const inventory = (res?.business_locations ?? []).flatMap((l) => l?.business_inventory ?? []);
      const topViewed = rankTopViewedInventory(inventory);
      const topViewedItems =
        topViewed.length > 0 ? await this.loadTopViewedItems(businessId, topViewed) : [];
      let total = 0;
      let truncated = false;
      const stamps: string[] = [];
      for (const inv of inventory) {
        total += Number(inv?.views?.aggregate?.count ?? 0) || 0;
        const rows = inv?.item_view_events ?? [];
        if (rows.length >= STORE_VIEWS_DAILY_ROW_LIMIT) truncated = true;
        for (const r of rows) stamps.push(r.last_viewed_at);
      }
      if (stamps.length > STORE_VIEWS_DAILY_ROW_LIMIT) {
        stamps.sort((x, y) => new Date(x).getTime() - new Date(y).getTime());
        stamps.length = STORE_VIEWS_DAILY_ROW_LIMIT;
        truncated = true;
      }
      const byDay = new Map<string, BoostStoreViewsDaily>();
      for (const iso of stamps) {
        const day = doualaDay(iso);
        if (!day) continue;
        const d = byDay.get(day) ?? { date: day, store_views: 0, store_app_views: 0 };
        d.store_views += 1;
        d.store_app_views += 1;
        byDay.set(day, d);
      }
      return {
        store_views_since_start: total,
        // item_view_events does not record the platform, so app views equal total views.
        store_app_views_since_start: total,
        store_views_since: sinceIso,
        store_views_until: b.completed_at ? untilIso : null,
        store_views_daily: [...byDay.values()].sort((x, y) => x.date.localeCompare(y.date)),
        store_views_daily_truncated: truncated,
        top_viewed_items: topViewedItems,
      };
    } catch (error) {
      this.logger.warn(
        'Boost store views lookup failed for business ' + businessId + ': ' + ((error as Error)?.message ?? String(error))
      );
      return { ...EMPTY_STORE_VIEWS, store_views_since: sinceIso };
    }
  }

  /**
   * Loads name + primary image only for the (at most 5) ranked inventory rows, which all have views > 0.
   * Best-effort: a failure returns [] so the rest of the stats still load.
   */
  private async loadTopViewedItems(
    businessId: string,
    ranked: Array<{ id: string; views: number }>
  ): Promise<BoostTopViewedItem[]> {
    try {
      type Row = {
        id: string;
        item_id?: string | null;
        item?: {
          name?: string | null;
          item_images?: Array<{ image_url?: string | null; display_url?: string | null }> | null;
        } | null;
      };
      const res = await this.hasura.executeQuery<{ business_inventory?: Row[] | null }>(TOP_VIEWED_ITEMS_GQL, {
        ids: ranked.map((r) => r.id),
        businessId,
      });
      const byId = new Map((res?.business_inventory ?? []).map((row) => [row.id, row]));
      const origin = this.config?.get('publicAppUrl', { infer: true }) || 'https://app.rendasua.com';
      const out: BoostTopViewedItem[] = [];
      for (const r of ranked) {
        const row = byId.get(r.id);
        if (!row) continue;
        const img = row.item?.item_images?.[0];
        out.push({
          inventory_item_id: row.id,
          item_id: row.item_id ?? null,
          name: (row.item?.name ?? '').trim(),
          image_url: absoluteImageUrl(img?.display_url || img?.image_url, origin),
          views_since_start: r.views,
        });
      }
      return out;
    } catch (error) {
      this.logger.warn(
        'Boost top viewed items lookup failed for business ' + businessId + ': ' + ((error as Error)?.message ?? String(error))
      );
      return [];
    }
  }

  /** Business stats screen: budget, spend, Meta totals and the daily series from our DB. */
  async getStatsForBusiness(businessId: string, boostId: string) {
    if (!isUuid(boostId)) throw new NotFoundException('Boost not found');
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: any }>(STATS_GQL, { id: boostId });
    const b = res?.business_boosts_by_pk;
    if (!b) throw new NotFoundException('Boost not found');
    if (b.business_id !== businessId) throw new ForbiddenException('Not your boost');
    const daily = (b.stats_snapshots ?? []) as Array<Record<string, number | string>>;
    const sum = (k: string) => daily.reduce((acc, d) => acc + (Number(d[k]) || 0), 0);
    const totals = b.meta_insights_totals ?? {
      impressions: sum('impressions'),
      reach: null,
      clicks: sum('clicks'),
      link_clicks: sum('link_clicks'),
      spend_cad: Math.round(sum('spend_cad') * 100) / 100,
    };
    const storeViews = await this.getStoreViews(b);
    return {
      boost: {
        id: b.id,
        status: b.status,
        currency: b.currency,
        ad_budget_amount: Number(b.ad_budget_amount),
        fee_amount: Number(b.fee_amount),
        fee_tax_included: BOOST_FEE_TAX_INCLUDED,
        total_amount: Number(b.total_amount),
        meta_budget_cad: Number(b.meta_spend_cad),
        meta_spent_cad: Number(b.meta_spend_to_date_cad),
        budget_used_percent: budgetUsedPercent(Number(b.meta_spend_to_date_cad), Number(b.meta_spend_cad)),
        starts_at: b.starts_at,
        ends_at: b.ends_at,
        completed_at: b.completed_at,
        updated_at: b.meta_last_synced_at,
      },
      totals: {
        ...totals,
        store_visits: sum('store_visits'),
        attributed_orders: sum('attributed_orders'),
      },
      daily,
      ...storeViews,
    };
  }
}

/**
 * Ranks inventory rows by views in the boost window: only rows with views > 0, most views first,
 * ties broken by inventory id ascending (deterministic), at most TOP_VIEWED_ITEMS_LIMIT.
 */
export function rankTopViewedInventory(
  inventory: Array<{ id: string; views?: { aggregate?: { count?: number | null } | null } | null }>,
  limit = TOP_VIEWED_ITEMS_LIMIT
): Array<{ id: string; views: number }> {
  return inventory
    .filter((inv) => typeof inv?.id === 'string' && inv.id.length > 0)
    .map((inv) => ({ id: inv.id, views: Number(inv.views?.aggregate?.count ?? 0) || 0 }))
    .filter((x) => x.views > 0)
    .sort((a, b) => b.views - a.views || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, limit);
}
