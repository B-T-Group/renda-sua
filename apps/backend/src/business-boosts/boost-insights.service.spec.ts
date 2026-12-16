import { ForbiddenException } from '@nestjs/common';
import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostInsightsService } from './boost-insights.service';
import { budgetUsedPercent, insightsRange, mapInsightsRow } from './boost-insights.util';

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
  });
});

describe('BoostInsightsService', () => {
  let meta: StubMetaMarketingClient;
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const boosts = { transition: jest.fn().mockResolvedValue(true) };
  const boostMeta = { pause: jest.fn().mockResolvedValue(undefined) };
  let service: BoostInsightsService;
  const row = { id: 'b1', status: 'active', meta_campaign_id: 'c1', meta_spend_cad: '23.00', starts_at: '2026-12-17T10:00:00Z', activated_at: null, ends_at: '2026-12-24T10:00:00Z' };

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

  it('completes a boost whose end time has passed, without pausing', async () => {
    await service.syncOne({ ...row, ends_at: '2026-12-19T00:00:00Z' }, NOW);
    expect(boostMeta.pause).not.toHaveBeenCalled();
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'completed', {}, 'active');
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
  });
});
