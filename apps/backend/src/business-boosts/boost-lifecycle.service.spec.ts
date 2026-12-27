import { BadRequestException, NotFoundException } from '@nestjs/common';
import { StubMetaMarketingClient } from '../meta-marketing/stub-meta-marketing.client';
import { BoostLifecycleService, isBoostBudgetExhausted } from './boost-lifecycle.service';

const BIZ = 'biz1';
const U = '11111111-1111-4111-8111-111111111111';

describe('BoostLifecycleService (pause / resume)', () => {
  let meta: StubMetaMarketingClient;
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const boosts = { transition: jest.fn(), getPublicBoost: jest.fn(), assertEligible: jest.fn().mockResolvedValue(undefined) };
  const boostMeta = { pause: jest.fn().mockResolvedValue(undefined) };
  let service: BoostLifecycleService;
  let row: Record<string, unknown>;

  const base = (o: Record<string, unknown> = {}) => ({
    id: '11111111-1111-4111-8111-111111111111', business_id: BIZ, status: 'active', duration_days: 7, meta_spend_cad: '57.00', meta_spend_to_date_cad: '10.00',
    meta_campaign_id: 'c1', meta_adset_id: 's1', meta_ad_ids: ['a1'], starts_at: '2026-12-17T10:00:00Z',
    ends_at: '2026-12-24T10:00:00Z', paused_at: null, paused_by: null, ...o,
  });

  let boostNotify: { notifyApproved: jest.Mock };
  beforeEach(() => {
    boostNotify = { notifyApproved: jest.fn().mockResolvedValue(undefined) };
    jest.clearAllMocks();
    meta = new StubMetaMarketingClient();
    row = base();
    hasura.executeQuery.mockImplementation(async () => ({ business_boosts_by_pk: { ...row } }));
    boosts.getPublicBoost.mockImplementation(async () => ({ id: '11111111-1111-4111-8111-111111111111', status: row.status }));
    boosts.transition.mockImplementation(async (_id: string, to: string, extra: Record<string, unknown>) => {
      row = { ...row, status: to, ...extra };
      return true;
    });
    service = new BoostLifecycleService(meta, hasura as never, boosts as never, boostMeta as never, boostNotify as never);
  });

  describe('pause', () => {
    it('business: pauses the Meta campaign and moves active → paused with paused_by business', async () => {
      const out = await service.pause({ boostId: U, businessId: BIZ, by: 'business' });
      expect(boostMeta.pause).toHaveBeenCalledWith(U);
      expect(boosts.transition).toHaveBeenCalledWith(
        U, 'paused', expect.objectContaining({ paused_by: 'business', paused_at: expect.any(String) }), 'active'
      );
      expect(out).toMatchObject({ id: '11111111-1111-4111-8111-111111111111', status: 'paused', changed: true, paused_by: 'business' });
    });

    it('superuser on behalf: records paused_by superuser, also from in_meta_review', async () => {
      row = base({ status: 'in_meta_review' });
      const out = await service.pause({ boostId: U, businessId: BIZ, by: 'superuser' });
      expect(boosts.transition).toHaveBeenCalledWith(U, 'paused', expect.objectContaining({ paused_by: 'superuser' }), 'in_meta_review');
      expect(out.status).toBe('paused');
    });

    it('is idempotent: an already paused boost is returned unchanged (Meta paused again, no transition)', async () => {
      row = base({ status: 'paused', paused_at: '2026-12-18T00:00:00Z', paused_by: 'business' });
      const out = await service.pause({ boostId: U, businessId: BIZ, by: 'business' });
      expect(boostMeta.pause).toHaveBeenCalledWith(U);
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(out).toMatchObject({ status: 'paused', changed: false, paused_by: 'business' });
    });

    it.each(['draft', 'in_review', 'submitted', 'completed', 'rejected', 'refunded'])('refuses to pause a %s boost', async (status) => {
      row = base({ status });
      await expect(service.pause({ boostId: U, businessId: BIZ, by: 'business' })).rejects.toBeInstanceOf(BadRequestException);
      expect(boostMeta.pause).not.toHaveBeenCalled();
    });

    it('refuses to pause once the budget is spent', async () => {
      row = base({ meta_spend_to_date_cad: '57.00' });
      await expect(service.pause({ boostId: U, businessId: BIZ, by: 'business' })).rejects.toThrow(/spent its budget/);
      expect(boostMeta.pause).not.toHaveBeenCalled();
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('refuses to pause a boost that has no Meta campaign, and does not call Meta', async () => {
      row = base({ meta_campaign_id: null });
      await expect(service.pause({ boostId: U, businessId: BIZ, by: 'business' })).rejects.toThrow(/no Meta campaign/);
      expect(boostMeta.pause).not.toHaveBeenCalled();
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('treats a concurrent pause that already landed as unchanged', async () => {
      boosts.transition.mockImplementationOnce(async () => {
        row = { ...row, status: 'paused', paused_by: 'superuser', paused_at: '2026-12-18T01:00:00Z' };
        return false;
      });
      const out = await service.pause({ boostId: U, businessId: BIZ, by: 'business' });
      expect(out).toMatchObject({ status: 'paused', changed: false, paused_by: 'superuser' });
    });

    it('does not query Hasura for a non-uuid id', async () => {
      await expect(service.pause({ boostId: 'not-a-uuid', businessId: BIZ, by: 'business' })).rejects.toBeInstanceOf(NotFoundException);
      expect(hasura.executeQuery).not.toHaveBeenCalled();
      expect(boostMeta.pause).not.toHaveBeenCalled();
    });

    it('does not touch another business boost', async () => {
      await expect(service.pause({ boostId: U, businessId: 'other', by: 'business' })).rejects.toBeInstanceOf(NotFoundException);
      expect(boostMeta.pause).not.toHaveBeenCalled();
    });

    it('reports the current status when the boost moved concurrently', async () => {
      boosts.transition.mockImplementationOnce(async () => {
        row = { ...row, status: 'completed' };
        return false;
      });
      await expect(service.pause({ boostId: U, businessId: BIZ, by: 'business' })).rejects.toThrow(/completed/);
    });
  });

  describe('resume', () => {
    beforeEach(() => {
      row = base({ status: 'paused', paused_at: '2026-12-18T00:00:00Z', paused_by: 'business' });
    });

    it('moves the end to now + duration_days, turns ads, ad set and campaign ACTIVE, clears pause fields, back to active', async () => {
      const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
      const activate = jest.spyOn(meta, 'activate');
      const before = Date.now();
      const out = await service.resume({ boostId: U, businessId: BIZ });
      const call = boosts.transition.mock.calls[0];
      expect(call.slice(0, 2)).toEqual([U, 'active']);
      expect(call[2]).toEqual({ ends_at: expect.any(String), paused_at: null, paused_by: null, activated_at: expect.any(String), meta_effective_status: 'ACTIVE', meta_last_synced_at: expect.any(String) });
      expect(call[3]).toBe('paused');
      const end = new Date(call[2].ends_at).getTime();
      expect(end).toBeGreaterThanOrEqual(before + 7 * 24 * 3600 * 1000 - 1000);
      expect(end).toBeLessThanOrEqual(Date.now() + 7 * 24 * 3600 * 1000 + 1000);
      expect(schedule).toHaveBeenCalledWith('s1', null, call[2].ends_at);
      expect(activate.mock.calls.map((c) => c[0])).toEqual(['a1', 's1', 'c1']);
      expect(out).toMatchObject({ status: 'active', changed: true, paused_at: null, paused_by: null });
    });

    it('refuses (400) when the budget is already spent', async () => {
      row = base({ status: 'paused', meta_spend_to_date_cad: '57.00' });
      await expect(service.resume({ boostId: U, businessId: BIZ })).rejects.toBeInstanceOf(BadRequestException);
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('refuses before any Meta call when the ad set is missing', async () => {
      const schedule = jest.spyOn(meta, 'updateAdSetSchedule');
      const activate = jest.spyOn(meta, 'activate');
      row = base({ status: 'paused', meta_adset_id: null });
      await expect(service.resume({ boostId: U, businessId: BIZ })).rejects.toThrow(/no Meta ad set/);
      expect(schedule).not.toHaveBeenCalled();
      expect(activate).not.toHaveBeenCalled();
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('keeps the original activated_at and skips a null ad list', async () => {
      const activate = jest.spyOn(meta, 'activate');
      row = base({ status: 'paused', meta_ad_ids: null, activated_at: '2026-12-01T00:00:00.000Z' });
      await service.resume({ boostId: U, businessId: BIZ });
      expect(activate.mock.calls.map((c) => c[0])).toEqual(['s1', 'c1']);
      expect(boosts.transition.mock.calls[0][2].activated_at).toBe('2026-12-01T00:00:00.000Z');
    });

    it('is idempotent on a running boost (active or in_meta_review): nothing changes on Meta', async () => {
      const activate = jest.spyOn(meta, 'activate');
      for (const status of ['active', 'in_meta_review']) {
        row = base({ status });
        await expect(service.resume({ boostId: U, businessId: BIZ })).resolves.toMatchObject({ status, changed: false });
      }
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(activate).not.toHaveBeenCalled();
    });

    it.each(['completed', 'submitted', 'rejected', 'refunded'])('refuses to resume a %s boost', async (status) => {
      row = base({ status });
      await expect(service.resume({ boostId: U, businessId: BIZ })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('stays paused (no status change) if Meta fails, so the caller can retry', async () => {
      jest.spyOn(meta, 'updateAdSetSchedule').mockRejectedValueOnce(new Error('meta down'));
      await expect(service.resume({ boostId: U, businessId: BIZ })).rejects.toThrow('meta down');
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('does not change the boost if activating on Meta fails midway', async () => {
      jest.spyOn(meta, 'activate').mockRejectedValueOnce(new Error('meta down'));
      await expect(service.resume({ boostId: U, businessId: BIZ })).rejects.toThrow('meta down');
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('pauses the campaign again if the boost ended while Meta was being resumed', async () => {
      const setStatus = jest.spyOn(meta, 'setStatus');
      boosts.transition.mockImplementationOnce(async () => {
        row = { ...row, status: 'completed' };
        return false;
      });
      await expect(service.resume({ boostId: U, businessId: BIZ })).rejects.toThrow(/completed/);
      expect(setStatus).toHaveBeenCalledWith('c1', 'PAUSED');
    });


    it('concurrent resume: the loser sees the boost already active and returns unchanged', async () => {
      boosts.transition.mockImplementationOnce(async () => {
        row = { ...row, status: 'active' };
        return false;
      });
      await expect(service.resume({ boostId: U, businessId: BIZ })).resolves.toMatchObject({ status: 'active', changed: false });
    });
  });

  describe('admin pause', () => {
    it('moves a running boost to paused with paused_by superuser', async () => {
      const out = await service.adminPause(U);
      expect(boostMeta.pause).toHaveBeenCalledWith(U);
      expect(boosts.transition).toHaveBeenCalledWith(U, 'paused', expect.objectContaining({ paused_by: 'superuser' }), 'active');
      expect(out).toMatchObject({ status: 'paused', paused_by: 'superuser' });
    });

    it('keeps the old Meta-only pause for other statuses (e.g. submitted) and returns success', async () => {
      row = base({ status: 'submitted' });
      await expect(service.adminPause(U)).resolves.toEqual({ id: '11111111-1111-4111-8111-111111111111', status: 'submitted', changed: false, meta_paused: true });
      expect(boostMeta.pause).toHaveBeenCalledWith(U);
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('does not transition an already paused boost again', async () => {
      row = base({ status: 'paused', paused_by: 'business', paused_at: '2026-12-18T00:00:00Z' });
      const out = await service.adminPause(U);
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(boostMeta.pause).toHaveBeenCalledWith(U);
      expect(out).toMatchObject({ status: 'paused', changed: false, paused_by: 'business' });
    });

    it('stops Meta without moving status when the budget is spent or there is no campaign', async () => {
      row = base({ meta_spend_to_date_cad: '57.00' });
      await expect(service.adminPause(U)).resolves.toMatchObject({ status: 'active', changed: false, meta_paused: true });
      expect(boostMeta.pause).toHaveBeenCalledWith(U);
      expect(boosts.transition).not.toHaveBeenCalled();
      boostMeta.pause.mockClear();
      row = base({ meta_campaign_id: null });
      await expect(service.adminPause(U)).resolves.toMatchObject({ status: 'active', changed: false, meta_paused: true });
      expect(boosts.transition).not.toHaveBeenCalled();
    });
  });

  it('budget exhausted means spent >= budget, and never for a missing budget', () => {
    expect(isBoostBudgetExhausted('23', '23')).toBe(true);
    expect(isBoostBudgetExhausted('23.00', '23')).toBe(true);
    expect(isBoostBudgetExhausted('23', '23.01')).toBe(true);
    expect(isBoostBudgetExhausted('23', '22.99')).toBe(false);
    expect(isBoostBudgetExhausted('0', '5')).toBe(false);
    expect(isBoostBudgetExhausted('-1', '5')).toBe(false);
    expect(isBoostBudgetExhausted('23', 'NaN')).toBe(false);
  });

  describe('approval notification on resume', () => {
    it('notifies the business when a boost paused under Meta review is resumed for the first time (activated_at null)', async () => {
      row = base({ status: 'paused', activated_at: null });
      await service.resume({ boostId: U, businessId: BIZ });
      expect(boostNotify.notifyApproved).toHaveBeenCalledWith(U);
    });

    it('does not notify when resuming a boost that was already active before the pause', async () => {
      row = base({ status: 'paused', activated_at: '2026-12-18T00:00:00Z' });
      await service.resume({ boostId: U, businessId: BIZ });
      expect(boostNotify.notifyApproved).not.toHaveBeenCalled();
    });

    it('does not notify when the resume transition lost the race', async () => {
      row = base({ status: 'paused', activated_at: null });
      boosts.transition.mockResolvedValueOnce(false);
      await service.resume({ boostId: U, businessId: BIZ }).catch(() => undefined);
      expect(boostNotify.notifyApproved).not.toHaveBeenCalled();
    });
  });

});
