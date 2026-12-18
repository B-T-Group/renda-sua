import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostInsightsService } from './boost-insights.service';
import { BOOST_INSIGHTS_MAX_DAYS, budgetUsedPercent, insightsRange, mapInsightsRow } from './boost-insights.util';

const NOW = new Date('2026-12-20T12:00:00Z');
const BOOST = '11111111-1111-4111-8111-111111111111';

describe('boost insights helpers', () => {
  it('maps Meta strings to numbers', () => {
    expect(mapInsightsRow({ date_start: 'd', date_stop: 'd', impressions: '1200', reach: '900', clicks: '30', inline_link_clicks: '25', ctr: '2.5', spend: '4.567', cpc: '0.152' })).toEqual({
      impressions: 1200, reach: 900, clicks: 30, link_clicks: 25, ctr: 2.5, spend_cad: 4.57, cpc_cad: 0.152,
    });
    expect(mapInsightsRow({ date_start: 'd', date_stop: 'd', clicks: '0', spend: '1' }).cpc_cad).toBeNull();
  });

  it('ranges from a day before start to end + 1 day, capped at today', () => {
    expect(insightsRange({ startsAt: '2026-12-17T10:00:00Z', endsAt: '2026-12-24T10:00:00Z', now: NOW })).toEqual({ since: '2026-12-16', until: '2026-12-20' });
    expect(insightsRange({ startsAt: '2026-12-10T10:00:00Z', endsAt: '2026-12-13T10:00:00Z', now: NOW })).toEqual({ since: '2026-12-09', until: '2026-12-14' });
    expect(insightsRange({ now: NOW })).toBeNull();
  });

  it('computes budget used', () => {
    expect(budgetUsedPercent(11.5, 23)).toBe(50);
    expect(budgetUsedPercent(30, 23)).toBe(100);
    expect(budgetUsedPercent(1, 0)).toBe(0);
    expect(budgetUsedPercent(1, 3)).toBe(33.3);
    expect(budgetUsedPercent(0, 23)).toBe(0);
  });

  it('drops negative or non-numeric Meta figures and computes CPC when Meta omits it', () => {
    expect(mapInsightsRow({ date_start: 'd', date_stop: 'd', impressions: '-5', clicks: 'NaN', ctr: '-1', spend: '-2.5' })).toMatchObject({
      impressions: 0, clicks: 0, ctr: 0, spend_cad: 0, cpc_cad: null,
    });
    expect(mapInsightsRow({ date_start: 'd', date_stop: 'd', clicks: '3', spend: '1' }).cpc_cad).toBe(0.3333);
    expect(mapInsightsRow({ date_start: 'd', date_stop: 'd', clicks: '4', spend: '2', cpc: '-1' }).cpc_cad).toBe(0);
  });

  it('uses the activation time, refuses a backwards range, and caps the window at 62 days', () => {
    expect(insightsRange({ activatedAt: '2026-12-17T10:00:00Z', endsAt: '2026-12-24T10:00:00Z', now: NOW })).toEqual({
      since: '2026-12-16', until: '2026-12-20',
    });
    expect(insightsRange({ startsAt: '2026-12-22T00:00:00Z', now: NOW })).toBeNull();
    const capped = insightsRange({ startsAt: '2020-01-01T00:00:00Z', now: NOW });
    const maxStart = new Date(NOW.getTime() - BOOST_INSIGHTS_MAX_DAYS * 24 * 3600 * 1000);
    expect(capped).toEqual({ since: maxStart.toISOString().slice(0, 10), until: '2026-12-20' });
  });
});

describe('BoostInsightsService', () => {
  let meta: StubMetaMarketingClient;
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const boosts = { transition: jest.fn().mockResolvedValue(true) };
  const boostMeta = { pause: jest.fn().mockResolvedValue(undefined) };
  let service: BoostInsightsService;
  const row = { id: 'b1', status: 'active', meta_campaign_id: 'c1', meta_adset_id: 's1', duration_days: 7, meta_spend_cad: '23.00', starts_at: '2026-12-17T10:00:00Z', activated_at: null, ends_at: '2026-12-24T10:00:00Z' };

  beforeEach(() => {
    jest.clearAllMocks();
    meta = new StubMetaMarketingClient();
    service = new BoostInsightsService(meta, hasura as never, boosts as never, boostMeta as never);
  });

  it('upserts daily snapshots and lifetime totals', async () => {
    jest.spyOn(meta, 'getCampaignInsightsDaily').mockResolvedValue([
      { date_start: '2026-12-17', date_stop: '2026-12-17', impressions: '500', reach: '400', clicks: '10', spend: '3' },
      { date_start: '2026-12-18', date_stop: '2026-12-18', impressions: '700', reach: '600', clicks: '12', spend: '4' },
    ]);
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: '2026-12-17', date_stop: '2026-12-18', impressions: '1200', reach: '850', clicks: '22', spend: '7' });
    await expect(service.syncOne(row, NOW)).resolves.toEqual({ paused: false, completed: false });
    const vars = hasura.executeMutation.mock.calls[0][1];
    expect(vars.objects.map((o: any) => o.snapshot_date)).toEqual(['2026-12-17', '2026-12-18']);
    expect(vars.set.meta_spend_to_date_cad).toBe(7);
    expect(vars.set.meta_insights_totals.reach).toBe(850);
  });

  it('pauses and completes a boost that reached its CAD budget (spend guard)', async () => {
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '23.01' });
    await expect(service.syncOne(row, NOW)).resolves.toEqual({ paused: true, completed: true });
    expect(boostMeta.pause).toHaveBeenCalledWith('b1');
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'completed', {}, 'active');
  });

  it('pauses when spend equals the budget and does not pause one cent under', async () => {
    const total = jest.spyOn(meta, 'getCampaignInsightsTotal');
    total.mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '23.00' });
    await expect(service.syncOne(row, NOW)).resolves.toEqual({ paused: true, completed: true });
    boostMeta.pause.mockClear();
    boosts.transition.mockClear();
    total.mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '22.99' });
    await expect(service.syncOne(row, NOW)).resolves.toEqual({ paused: false, completed: false });
    expect(boostMeta.pause).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('does not pause when the CAD budget is missing, zero, or not a number', async () => {
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '50' });
    for (const meta_spend_cad of ['0', '', 'abc', null]) {
      await expect(service.syncOne({ ...row, meta_spend_cad: meta_spend_cad as never }, NOW)).resolves.toEqual({
        paused: false, completed: false,
      });
    }
    expect(boostMeta.pause).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('does not pause or complete a boost that is not active', async () => {
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '100' });
    await expect(service.syncOne({ ...row, status: 'in_meta_review', ends_at: '2026-12-01T00:00:00Z' }, NOW)).resolves.toEqual({
      paused: false, completed: false,
    });
    expect(boostMeta.pause).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
    expect(hasura.executeMutation).toHaveBeenCalled();
  });

  it('sums daily spend when Meta has no lifetime total, and that sum can trip the guard', async () => {
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue(null);
    jest.spyOn(meta, 'getCampaignInsightsDaily').mockResolvedValue([
      { date_start: '2026-12-17', date_stop: '2026-12-17', spend: '12' },
      { date_start: '2026-12-18', date_stop: '2026-12-18', spend: '11' },
    ]);
    await expect(service.syncOne(row, NOW)).resolves.toEqual({ paused: true, completed: true });
    expect(hasura.executeMutation.mock.calls[0][1].set.meta_spend_to_date_cad).toBe(23);
  });

  it('does not mark the boost completed when the pause itself fails', async () => {
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '23.01' });
    boostMeta.pause.mockRejectedValueOnce(new Error('meta down'));
    await expect(service.syncOne(row, NOW)).rejects.toThrow('meta down');
    expect(hasura.executeMutation).toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('does not complete at the end time: the ad set end rolls forward to now + duration_days instead', async () => {
    const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
    await expect(service.syncOne({ ...row, ends_at: NOW.toISOString() }, NOW)).resolves.toEqual({ paused: false, completed: false });
    const rolled = new Date(NOW.getTime() + 7 * 24 * 3600 * 1000).toISOString();
    expect(schedule).toHaveBeenCalledWith('s1', null, rolled);
    const extend = hasura.executeMutation.mock.calls.find((c) => String(c[0]).includes('ExtendBoostEnd'));
    expect(extend?.[1]).toEqual({ id: 'b1', end: rolled });
    expect(String(extend?.[0])).toContain('status: { _eq: "active" }');
    expect(boosts.transition).not.toHaveBeenCalled();
    expect(boostMeta.pause).not.toHaveBeenCalled();
  });

  it('rolls the end forward within 12 h of ends_at (boundary), but not earlier, and never on a bad timestamp', async () => {
    const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
    const h = 3600 * 1000;
    await service.syncOne({ ...row, ends_at: new Date(NOW.getTime() + 12 * h).toISOString() }, NOW);
    expect(schedule).toHaveBeenCalledTimes(1);
    await service.syncOne({ ...row, ends_at: new Date(NOW.getTime() + 12 * h + 1).toISOString() }, NOW);
    expect(schedule).toHaveBeenCalledTimes(1);
    await service.syncOne({ ...row, ends_at: 'not-a-date' }, NOW);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('paused boost: spend is synced, budget spent completes it (paused → completed), time never completes or extends it', async () => {
    const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
    const total = jest.spyOn(meta, 'getCampaignInsightsTotal');
    total.mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '10' });
    await expect(service.syncOne({ ...row, status: 'paused', ends_at: '2026-12-01T00:00:00Z' }, NOW)).resolves.toEqual({ paused: false, completed: false });
    expect(hasura.executeMutation.mock.calls[0][1].set.meta_spend_to_date_cad).toBe(10);
    expect(schedule).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
    total.mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '23' });
    await expect(service.syncOne({ ...row, status: 'paused' }, NOW)).resolves.toEqual({ paused: true, completed: true });
    expect(boostMeta.pause).toHaveBeenCalledWith('b1');
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'completed', { paused_at: null, paused_by: null }, 'paused');
  });

  it('syncs active and paused boosts (plus recently completed)', async () => {
    hasura.executeQuery.mockResolvedValue({ live: [], recent: [] });
    await service.syncAll(NOW);
    expect(hasura.executeQuery.mock.calls[0][0]).toContain('status: { _in: ["active", "paused"] }');
  });

  it('does nothing when the boost has no Meta campaign', async () => {
    await expect(service.syncOne({ ...row, meta_campaign_id: null }, NOW)).resolves.toEqual({ paused: false, completed: false });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(boostMeta.pause).not.toHaveBeenCalled();
  });

  it('does not complete a boost whose end time has passed while budget is left; rolls the end forward', async () => {
    const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
    await expect(service.syncOne({ ...row, ends_at: '2026-12-19T00:00:00Z' }, NOW)).resolves.toEqual({ paused: false, completed: false });
    expect(boostMeta.pause).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
    expect(schedule).toHaveBeenCalledWith('s1', null, new Date(NOW.getTime() + 7 * 24 * 3600 * 1000).toISOString());
  });

  it('does not move the ad set end when duration is not positive, the ad set is missing, or ends_at is missing', async () => {
    const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
    for (const extra of [{ duration_days: 0 }, { duration_days: -3 }, { meta_adset_id: null }, { ends_at: null }]) {
      await service.syncOne({ ...row, ends_at: NOW.toISOString(), ...extra }, NOW);
    }
    expect(schedule).not.toHaveBeenCalled();
    expect(hasura.executeMutation.mock.calls.some((c) => String(c[0]).includes('ExtendBoostEnd'))).toBe(false);
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('does not write a new end when Meta refuses the schedule change', async () => {
    jest.spyOn(meta, 'updateAdSetSchedule').mockRejectedValueOnce(new Error('meta down'));
    await expect(service.syncOne({ ...row, ends_at: NOW.toISOString() }, NOW)).rejects.toThrow('meta down');
    expect(hasura.executeMutation.mock.calls.some((c) => String(c[0]).includes('ExtendBoostEnd'))).toBe(false);
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('reports the completion as lost when the status write loses the race, after Meta is paused', async () => {
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '23' });
    boosts.transition.mockResolvedValueOnce(false);
    await expect(service.syncOne(row, NOW)).resolves.toEqual({ paused: true, completed: false });
    expect(boostMeta.pause).toHaveBeenCalledWith('b1');
  });

  it('completes an active boost that spent its budget even when its end is near (no extension)', async () => {
    const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
    jest.spyOn(meta, 'getCampaignInsightsTotal').mockResolvedValue({ date_start: 'a', date_stop: 'b', spend: '23' });
    await expect(service.syncOne({ ...row, ends_at: NOW.toISOString() }, NOW)).resolves.toEqual({ paused: true, completed: true });
    expect(schedule).not.toHaveBeenCalled();
  });

  it('keeps syncing completed boosts during the attribution window but never re-completes them', async () => {
    hasura.executeQuery.mockResolvedValue({ live: [], recent: [{ ...row, status: 'completed' }] });
    await expect(service.syncAll(NOW)).resolves.toEqual({ synced: 1, paused: 0, completed: 0 });
    expect(hasura.executeQuery.mock.calls[0][1].since).toBe('2026-12-17T12:00:00.000Z');
  });

  it('skips the cron with the stub client', async () => {
    await service.syncCron();
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('returns stats only to the owning business', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_boosts_by_pk: {
        id: BOOST, business_id: 'biz1', status: 'active', currency: 'XAF', ad_budget_amount: '10000', fee_amount: '2000', total_amount: '12000',
        meta_spend_cad: '23', meta_spend_to_date_cad: '11.5', meta_insights_totals: null,
        stats_snapshots: [{ snapshot_date: '2026-12-17', impressions: 500, clicks: 10, link_clicks: 8, spend_cad: '11.5', store_visits: 0, attributed_orders: 0 }],
      },
    });
    const stats = await service.getStatsForBusiness('biz1', BOOST);
    expect(stats.boost).toMatchObject({ ad_budget_amount: 10000, fee_amount: 2000, fee_tax_included: true, budget_used_percent: 50 });
    expect(stats.totals).toMatchObject({ impressions: 500, reach: null, clicks: 10 });
    await expect(service.getStatsForBusiness('other', BOOST)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.getStatsForBusiness('biz1', 'not-a-uuid')).rejects.toBeInstanceOf(NotFoundException);
    expect(hasura.executeQuery).toHaveBeenCalledTimes(2);
  });
});
