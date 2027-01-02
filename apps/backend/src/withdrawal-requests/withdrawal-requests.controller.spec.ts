import { WithdrawalRequestsController } from './withdrawal-requests.controller';

describe('WithdrawalRequestsController', () => {
  const row = {
    id: 'req-1',
    account_id: 'acc-1',
    user_id: 'user-1',
    amount: 5000,
    currency: 'CDF',
    status: 'pending',
    payout_method: 'bank_transfer',
    payout_details: 'Bank ABC',
    idempotency_key: 'secret-key',
    admin_note: 'internal',
    approved_by_user_id: 'admin-1',
    paid_by_user_id: 'admin-2',
    rejected_by_user_id: 'admin-3',
  };

  const makeController = () => {
    const service = {
      listForUser: jest.fn().mockResolvedValue([row]),
      create: jest.fn().mockResolvedValue(row),
      cancelByUser: jest.fn().mockResolvedValue(row),
    };
    const hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({ id: 'user-1' }),
    };
    const controller = new WithdrawalRequestsController(
      service as any,
      hasuraUserService as any
    );
    return { controller, service };
  };

  it('strips internal bookkeeping fields from user-facing list, create, and cancel responses', async () => {
    const { controller } = makeController();
    const ctx = { userId: 'user-1' } as any;

    const listed = await controller.mine(ctx);
    const created = await controller.create(ctx, {
      accountId: 'acc-1',
      amount: 5000,
      payoutMethod: 'bank_transfer',
      payoutDetails: 'Bank ABC',
    });
    const cancelled = await controller.cancel(
      ctx,
      '11111111-1111-4111-8111-111111111111'
    );

    for (const payload of [listed.data[0], created.data, cancelled.data]) {
      expect(payload).toEqual(
        expect.objectContaining({
          id: 'req-1',
          amount: 5000,
          payout_details: 'Bank ABC',
        })
      );
      expect(payload).not.toHaveProperty('idempotency_key');
      expect(payload).not.toHaveProperty('admin_note');
      expect(payload).not.toHaveProperty('approved_by_user_id');
      expect(payload).not.toHaveProperty('paid_by_user_id');
      expect(payload).not.toHaveProperty('rejected_by_user_id');
    }
  });
});
