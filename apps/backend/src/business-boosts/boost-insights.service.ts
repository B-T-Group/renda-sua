import { ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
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

interface SyncRow {
  id: string;
  status: string;
  meta_campaign_id: string | null;
  meta_spend_cad: number | string;
  starts_at: string | null;
  activated_at: string | null;
  ends_at: string | null;
}

const SYNC_FIELDS = 'id status meta_campaign_id meta_spend_cad starts_at activated_at ends_at';

// Live: partial idx_business_boosts_live_status; recent: partial idx_business_boosts_recently_completed.
const SYNC_CANDIDATES_GQL = `
  query BoostsForInsights($since: timestamptz!, $limit: Int!) {
    live: business_boosts(
      where: { status: { _eq: "active" }, meta_campaign_id: { _is_null: false } }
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
      id business_id status currency ad_budget_amount fee_amount total_amount meta_spend_cad meta_spend_to_date_cad
      starts_at ends_at activated_at completed_at meta_last_synced_at meta_insights_totals
      stats_snapshots(order_by: [{ snapshot_date: asc }], limit: 62) {
        snapshot_date impressions reach clicks link_clicks ctr spend_cad cpc_cad store_visits attributed_orders
      }
    }
  }
`;

/**
 * Pulls Meta insights for running boosts (and for 3 days after they end, for Meta's late
 * restatements) into our own tables, so the business stats screen never calls Meta live.
 * Also the spend guard: a campaign that reaches its CAD budget is paused.
 */
@Injectable()
export class BoostInsightsService {
  private readonly logger = new Logger(BoostInsightsService.name);
  private running = false;

  constructor(
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly boostMeta: BoostMetaService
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
    if (row.status === 'active') {
      const budget = Number(row.meta_spend_cad);
      if (budget > 0 && spent >= budget) {
        // Spend guard: never let Meta spend past what the business paid for.
        await this.boostMeta.pause(row.id);
        paused = true;
      }
      if (paused || (row.ends_at && new Date(row.ends_at) <= now)) {
        completed = await this.boosts.transition(row.id, 'completed', {}, 'active');
      }
    }
    return { paused, completed };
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
    };
  }
}
