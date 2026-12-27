import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { isUuid } from '../common/uuid.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { META_MARKETING_CLIENT, type MetaMarketingClient } from '../meta-marketing/meta-marketing.types';
import { BoostMetaService } from './boost-meta.service';
import { BoostMerchantNotifyService } from '../notifications/boost-merchant-notify.service';
import {
  BUSINESS_BOOST_PAUSABLE_STATUSES,
  type BusinessBoostPausedBy,
  type BusinessBoostStatus,
} from './business-boost-status';
import { BusinessBoostsService } from './business-boosts.service';

const DAY_MS = 24 * 60 * 60 * 1000;

interface LifecycleRow {
  id: string;
  business_id: string;
  status: string;
  duration_days: number;
  meta_spend_cad: number | string;
  meta_spend_to_date_cad: number | string;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_ad_ids: string[] | null;
  starts_at: string | null;
  ends_at: string | null;
  paused_at: string | null;
  paused_by: string | null;
  activated_at: string | null;
}

const LIFECYCLE_GQL = `
  query BoostLifecycle($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id business_id status duration_days meta_spend_cad meta_spend_to_date_cad
      meta_campaign_id meta_adset_id meta_ad_ids starts_at ends_at paused_at paused_by activated_at
    }
  }
`;

/** Statuses a paused boost can be resumed from is only `paused`; these are "already running" for idempotent resume. */
const RUNNING_STATUSES = ['in_meta_review', 'active'];

export interface BoostLifecycleResult {
  id: string;
  status: string;
  changed: boolean;
  paused_at: string | null;
  paused_by: string | null;
  starts_at: string | null;
  ends_at: string | null;
  meta_budget_cad: number;
  meta_spent_cad: number;
  boost: Record<string, unknown> | null;
}

/** True once Meta has spent the whole CAD budget of the boost. */
export function isBoostBudgetExhausted(budgetCad: number | string, spentCad: number | string): boolean {
  const budget = Number(budgetCad);
  const spent = Number(spentCad);
  return budget > 0 && Number.isFinite(spent) && spent >= budget;
}

/**
 * Pause / resume a running boost (Samuel, 2026-12-17). The business, a superuser acting for it, or
 * ops can pause while budget is left and resume later; the boost ends only when its budget is spent.
 * Every status change is atomic (update where status in allowed-from), so repeats are idempotent.
 */
@Injectable()
export class BoostLifecycleService {
  private readonly logger = new Logger(BoostLifecycleService.name);

  constructor(
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly boostMeta: BoostMetaService,
    private readonly boostNotify: BoostMerchantNotifyService
  ) {}

  private async load(boostId: string, businessId?: string): Promise<LifecycleRow> {
    if (!isUuid(boostId)) throw new NotFoundException('Boost not found');
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: LifecycleRow | null }>(LIFECYCLE_GQL, { id: boostId });
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new NotFoundException('Boost not found');
    if (businessId && boost.business_id !== businessId) throw new NotFoundException('Boost not found');
    return boost;
  }

  private async result(boostId: string, changed: boolean): Promise<BoostLifecycleResult> {
    const row = await this.load(boostId);
    return {
      id: row.id,
      status: row.status,
      changed,
      paused_at: row.paused_at,
      paused_by: row.paused_by,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      meta_budget_cad: Number(row.meta_spend_cad),
      meta_spent_cad: Number(row.meta_spend_to_date_cad),
      boost: await this.boosts.getPublicBoost(boostId),
    };
  }

  /**
   * Pause delivery on Meta and move the boost to `paused`. Idempotent: an already paused boost
   * is paused again on Meta (harmless) and returned unchanged. Only in_meta_review / active boosts.
   */
  async pause(params: { boostId: string; businessId?: string; by: BusinessBoostPausedBy }): Promise<BoostLifecycleResult> {
    const boost = await this.load(params.boostId, params.businessId);
    if (boost.status === 'paused') {
      await this.boostMeta.pause(boost.id);
      return this.result(boost.id, false);
    }
    if (!(BUSINESS_BOOST_PAUSABLE_STATUSES as readonly string[]).includes(boost.status)) {
      throw new BadRequestException(`Only a boost under Meta review or running can be paused (this one is ${boost.status})`);
    }
    if (isBoostBudgetExhausted(boost.meta_spend_cad, boost.meta_spend_to_date_cad)) {
      throw new BadRequestException('This boost has spent its budget and is ending; it cannot be paused');
    }
    if (!boost.meta_campaign_id) throw new BadRequestException('Boost has no Meta campaign yet');
    // Meta first: if the status write fails, the ad is still stopped and a retry finishes the move.
    await this.boostMeta.pause(boost.id);
    const moved = await this.boosts.transition(
      boost.id,
      'paused',
      { paused_at: new Date().toISOString(), paused_by: params.by },
      boost.status as BusinessBoostStatus
    );
    if (!moved) {
      const now = await this.load(boost.id);
      if (now.status !== 'paused') throw new BadRequestException(`Boost is ${now.status} and can no longer be paused`);
    }
    this.logger.log(`Boost ${boost.id} paused by ${params.by}`);
    return this.result(boost.id, moved);
  }

  /**
   * Ops pause. For in_meta_review / active (or already paused) boosts this is {@link pause} with
   * paused_by 'superuser'. Any other status keeps the old behaviour: pause the Meta campaign only.
   */
  async adminPause(boostId: string): Promise<BoostLifecycleResult | { id: string; status: string; changed: false; meta_paused: true }> {
    const boost = await this.load(boostId);
    const movesStatus =
      boost.status === 'paused' ||
      ((BUSINESS_BOOST_PAUSABLE_STATUSES as readonly string[]).includes(boost.status) &&
        !isBoostBudgetExhausted(boost.meta_spend_cad, boost.meta_spend_to_date_cad) &&
        !!boost.meta_campaign_id);
    if (movesStatus) return this.pause({ boostId, by: 'superuser' });
    await this.boostMeta.pause(boost.id);
    return { id: boost.id, status: boost.status, changed: false, meta_paused: true };
  }

  /**
   * Resume a paused boost: ad set end_time = now + duration_days, ads / ad set / campaign ACTIVE,
   * back to `active`. Refused (400) when the budget is already spent. Idempotent on a running boost.
   */
  async resume(params: { boostId: string; businessId?: string }): Promise<BoostLifecycleResult> {
    const boost = await this.load(params.boostId, params.businessId);
    if (RUNNING_STATUSES.includes(boost.status)) return this.result(boost.id, false);
    if (boost.status !== 'paused') {
      throw new BadRequestException(`Only a paused boost can be resumed (this one is ${boost.status})`);
    }
    if (isBoostBudgetExhausted(boost.meta_spend_cad, boost.meta_spend_to_date_cad)) {
      throw new BadRequestException('This boost has spent its budget; it cannot be resumed');
    }
    if (!boost.meta_campaign_id || !boost.meta_adset_id) throw new BadRequestException('Boost has no Meta ad set to resume');
    await this.boosts.assertEligible(boost.business_id);
    const end = new Date(Date.now() + boost.duration_days * DAY_MS).toISOString();
    // Meta first, while the row is still `paused`: if anything fails (or the process dies) the boost
    // stays paused and a retry redoes the Meta calls, which are idempotent.
    await this.meta.updateAdSetSchedule(boost.meta_adset_id, null, end);
    for (const adId of boost.meta_ad_ids ?? []) await this.meta.activate(adId);
    await this.meta.activate(boost.meta_adset_id);
    await this.meta.activate(boost.meta_campaign_id);
    const moved = await this.boosts.transition(
      boost.id,
      'active',
      {
        ends_at: end,
        paused_at: null,
        paused_by: null,
        activated_at: boost.activated_at ?? new Date().toISOString(),
        meta_effective_status: 'ACTIVE',
        meta_last_synced_at: new Date().toISOString(),
      },
      'paused'
    );
    if (!moved) {
      const now = await this.load(boost.id);
      if (RUNNING_STATUSES.includes(now.status)) return this.result(boost.id, false);
      // Ended or rejected meanwhile: never leave it delivering.
      await this.meta.setStatus(boost.meta_campaign_id, 'PAUSED');
      throw new BadRequestException(`Boost is ${now.status} and can no longer be resumed`);
    }
    this.logger.warn(`Boost ${boost.id} RESUMED on Meta (${this.meta.kind}) until ${end}`);
    // Paused while still under Meta review and approved meanwhile: this is its first activation.
    if (!boost.activated_at) await this.boostNotify.notifyApproved(boost.id).catch(() => undefined);
    return this.result(boost.id, true);
  }
}
