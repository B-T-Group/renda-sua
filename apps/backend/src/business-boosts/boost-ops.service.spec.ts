import { BadRequestException } from '@nestjs/common';
import { BoostOpsService } from './boost-ops.service';

describe('BoostOpsService', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({}) };
  const boosts = { transition: jest.fn() };
  const boostMeta = { submitToMeta: jest.fn().mockResolvedValue({ campaignId: 'c', adSetId: 's', adIds: ['a'] }) };
  let service: BoostOpsService;

  const boost = (o: Record<string, unknown> = {}) => ({
    business_boosts_by_pk: { id: 'b1', status: 'in_review', approved_at: null, creatives: [{ id: 'cr1', policy_status: 'passed' }], ...o },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BoostOpsService(hasura as never, boosts as never, boostMeta as never);
  });

  it('approves a boost in review and creates its PAUSED Meta objects', async () => {
    hasura.executeQuery.mockResolvedValue(boost());
    await expect(service.approve({ boostId: 'b1', adminUserId: 'ops1' })).resolves.toMatchObject({ campaignId: 'c' });
    expect(hasura.executeMutation.mock.calls[0][1].set).toMatchObject({ approved_by_user_id: 'ops1' });
    expect(boostMeta.submitToMeta).toHaveBeenCalledWith('b1');
  });

  it('refuses boosts that are not in review (e.g. unpaid)', async () => {
    hasura.executeQuery.mockResolvedValue(boost({ status: 'draft' }));
    await expect(service.approve({ boostId: 'b1', adminUserId: 'ops1' })).rejects.toBeInstanceOf(BadRequestException);
    expect(boostMeta.submitToMeta).not.toHaveBeenCalled();
  });

  it('needs an explicit override for flagged creatives', async () => {
    hasura.executeQuery.mockResolvedValue(boost({ creatives: [{ id: 'cr1', policy_status: 'flagged' }] }));
    await expect(service.approve({ boostId: 'b1', adminUserId: 'ops1' })).rejects.toBeInstanceOf(BadRequestException);
    await service.approve({ boostId: 'b1', adminUserId: 'ops1', overridePolicy: true });
    expect(hasura.executeMutation.mock.calls[0][1].ids).toEqual(['cr1']);
    expect(boostMeta.submitToMeta).toHaveBeenCalledTimes(1);
  });

  it('resumes a half-done approval without re-stamping it', async () => {
    hasura.executeQuery.mockResolvedValue(boost({ approved_at: '2026-12-16T00:00:00Z' }));
    await service.approve({ boostId: 'b1', adminUserId: 'ops1' });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(boostMeta.submitToMeta).toHaveBeenCalled();
  });

  it('rejects with a reason from in_review only', async () => {
    boosts.transition.mockResolvedValue(true);
    await expect(service.reject({ boostId: 'b1', adminUserId: 'ops1', reason: 'Blurry photos' })).resolves.toEqual({ rejected: true });
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'rejected', expect.objectContaining({ rejection_reason: 'Blurry photos' }), 'in_review');
    boosts.transition.mockResolvedValue(false);
    await expect(service.reject({ boostId: 'b1', adminUserId: 'ops1', reason: 'x y z' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
