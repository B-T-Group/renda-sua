jest.mock('../business-referrals/business-referrals.service', () => ({
  BusinessReferralsService: jest.fn(),
}));
jest.mock('../business-referral-payouts/referral-projected-payout.service', () => ({
  ReferralProjectedPayoutService: jest.fn(),
}));
jest.mock('../hasura/hasura-user.service', () => ({
  HasuraUserService: jest.fn(),
}));
jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { HttpException } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { checkBusinessName } from './business-name.util';
import { BusinessesController } from './businesses.controller';

describe('checkBusinessName', () => {
  it('trims the name', () => {
    expect(checkBusinessName('  Acme Store  ')).toEqual({
      ok: true,
      name: 'Acme Store',
    });
  });

  it('accepts exactly 2 and exactly 80 characters', () => {
    expect(checkBusinessName('AB').ok).toBe(true);
    expect(checkBusinessName('x'.repeat(80)).ok).toBe(true);
  });

  it.each([undefined, null, 42, '', '   '])('rejects %p as required', (raw) => {
    expect(checkBusinessName(raw)).toEqual({ ok: false, error: 'name_required' });
  });

  it('rejects a single character, even with padding', () => {
    expect(checkBusinessName(' a ')).toEqual({ ok: false, error: 'name_too_short' });
  });

  it('rejects 81 characters', () => {
    expect(checkBusinessName('x'.repeat(81))).toEqual({
      ok: false,
      error: 'name_too_long',
    });
  });

  it('counts accented letters and emoji as one character each', () => {
    expect(checkBusinessName('é'.repeat(80)).ok).toBe(true);
    expect(checkBusinessName('😀'.repeat(80)).ok).toBe(true);
    expect(checkBusinessName('😀'.repeat(81)).ok).toBe(false);
  });
});

describe('HasuraSystemService.updateBusinessName', () => {
  it('sets only the name on the business row', async () => {
    const service = new HasuraSystemService({
      get: () => ({ endpoint: 'http://localhost:8080/v1/graphql', adminSecret: 'test' }),
    } as never);
    const executeMutation = jest.spyOn(service, 'executeMutation').mockResolvedValue({
      update_businesses_by_pk: { id: 'biz-1', name: 'New Name' },
    });
    const res = await service.updateBusinessName('biz-1', 'New Name');
    const [mutation, variables] = executeMutation.mock.calls[0] as [string, any];
    expect(mutation).toContain('update_businesses_by_pk');
    expect(mutation).toContain('_set: { name: $name }');
    expect(variables).toEqual({ id: 'biz-1', name: 'New Name' });
    expect(res).toEqual({ id: 'biz-1', name: 'New Name' });
  });
});

describe('BusinessesController.updateMyName', () => {
  const ctx = {} as never;
  const build = (
    user: Record<string, unknown> | null,
    updated: unknown = { id: 'biz-1', name: 'New Name' }
  ) => {
    const getUser = jest.fn().mockResolvedValue(user);
    const updateBusinessName = jest.fn().mockResolvedValue(updated);
    const incrementGeneration = jest.fn().mockResolvedValue(2);
    const controller = new BusinessesController(
      {} as any,
      { getUser } as any,
      { updateBusinessName } as any,
      {} as any,
      { incrementGeneration } as any
    );
    return { controller, updateBusinessName, incrementGeneration };
  };
  const owner = {
    id: 'u1',
    active_persona: 'business',
    business: { id: 'biz-1' },
  };

  it('renames the caller’s own business with the trimmed name and refreshes catalog caches', async () => {
    const { controller, updateBusinessName, incrementGeneration } = build(owner);
    const res = await controller.updateMyName(ctx, { name: '  New Name ' });
    expect(updateBusinessName).toHaveBeenCalledWith('biz-1', 'New Name');
    expect(incrementGeneration).toHaveBeenCalledWith('global');
    expect(res).toEqual({ success: true, business: { id: 'biz-1', name: 'New Name' } });
  });

  it('still succeeds when the cache refresh fails', async () => {
    const { controller, incrementGeneration } = build(owner);
    incrementGeneration.mockRejectedValue(new Error('redis down'));
    const res = await controller.updateMyName(ctx, { name: 'New Name' });
    expect(res.success).toBe(true);
  });

  it('refuses a user who has no business', async () => {
    const { controller, updateBusinessName } = build({ id: 'u2', active_persona: 'client' });
    await expect(controller.updateMyName(ctx, { name: 'New Name' })).rejects.toMatchObject({
      status: 403,
    });
    expect(updateBusinessName).not.toHaveBeenCalled();
  });

  it('refuses when the business persona is not the active one', async () => {
    const { controller, updateBusinessName } = build({ ...owner, active_persona: 'client' });
    await expect(controller.updateMyName(ctx, { name: 'New Name' })).rejects.toBeInstanceOf(
      HttpException
    );
    expect(updateBusinessName).not.toHaveBeenCalled();
  });

  it.each(['', ' ', 'a', 'x'.repeat(81)])('returns 400 for %p without saving', async (name) => {
    const { controller, updateBusinessName, incrementGeneration } = build(owner);
    await expect(controller.updateMyName(ctx, { name })).rejects.toMatchObject({ status: 400 });
    expect(updateBusinessName).not.toHaveBeenCalled();
    expect(incrementGeneration).not.toHaveBeenCalled();
  });

  it('returns 404 when the business row is gone', async () => {
    const { controller, incrementGeneration } = build(owner, null);
    await expect(controller.updateMyName(ctx, { name: 'New Name' })).rejects.toMatchObject({
      status: 404,
    });
    expect(incrementGeneration).not.toHaveBeenCalled();
  });
});
