import { BusinessClawbackService } from './business-clawback.service';
import type { RefundOrderContext } from './refund.types';

describe('BusinessClawbackService', () => {
  const paymentId = '00000000-0000-0000-0000-000000000002';
  const order: RefundOrderContext = {
    id: '00000000-0000-0000-0000-000000000020',
    order_number: 'ORD-2',
    current_status: 'refund_processing',
    subtotal: 100,
    base_delivery_fee: 10,
    per_km_delivery_fee: 0,
    currency: 'CAD',
    completed_at: new Date().toISOString(),
    client_id: 'client-2',
    business_id: 'business-2',
    business_location_id: 'location-2',
    payment_source: 'credit_card',
    payment_status: 'paid',
    client: { user_id: 'client-user-2' },
    business: { user_id: 'business-user-2' },
  };

  function setup(ledger: {
    business?: number;
    commission?: number;
    priorBusiness?: number;
    priorCommission?: number;
    used?: boolean;
    claim?: boolean;
  }) {
    const hasuraSystem = {
      getAccount: jest.fn(async (userId: string) => ({ id: `acct-${userId}` })),
      executeQuery: jest.fn().mockResolvedValue({
        business: { aggregate: { sum: { amount: ledger.business ?? 0 } } },
        commission: { aggregate: { sum: { amount: ledger.commission ?? 0 } } },
        prior: {
          aggregate: {
            sum: {
              business_amount: ledger.priorBusiness ?? 0,
              commission_reversed_amount: ledger.priorCommission ?? 0,
            },
          },
        },
        used: ledger.used ? [{ id: 'x' }] : [],
        hq: [{ id: 'hq-user' }],
      }),
      executeMutation: jest.fn().mockResolvedValue({
        insert_order_refund_clawbacks_one: ledger.claim === false ? null : { id: 'row' },
      }),
    };
    const accountsService = {
      registerTransaction: jest.fn().mockResolvedValue({ success: true }),
    };
    const service = new BusinessClawbackService(hasuraSystem as never, accountsService as never);
    return { service, hasuraSystem, accountsService };
  }

  const debits = (accountsService: { registerTransaction: jest.Mock }) =>
    accountsService.registerTransaction.mock.calls.map(([req]) => [req.accountId, req.amount]);

  it('takes back what the business was credited, not the gross refund, and reverses commission', async () => {
    const { service, accountsService } = setup({ business: 98.8, commission: 12 });
    await service.clawbackItemSubtotal(order, 110, paymentId); // refund incl. 10 delivery
    expect(debits(accountsService)).toEqual([
      ['acct-business-user-2', 98.8],
      ['acct-hq-user', 12],
    ]);
    expect(accountsService.registerTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ referenceId: paymentId, transactionType: 'withdrawal' })
    );
  });

  it('is pro-rata for a partial refund', async () => {
    const { service, accountsService } = setup({ business: 98.8, commission: 12 });
    await service.clawbackItemSubtotal(order, 25, paymentId);
    expect(debits(accountsService)).toEqual([
      ['acct-business-user-2', 24.7],
      ['acct-hq-user', 3],
    ]);
  });

  it('never takes back more than was credited across refunds', async () => {
    const { service, accountsService } = setup({
      business: 98.8,
      commission: 12,
      priorBusiness: 90,
      priorCommission: 11,
    });
    await service.clawbackItemSubtotal(order, 50, paymentId);
    expect(debits(accountsService)).toEqual([
      ['acct-business-user-2', 8.8],
      ['acct-hq-user', 1],
    ]);
  });

  it('does nothing when the business was never credited', async () => {
    const { service, accountsService } = setup({});
    await service.clawbackItemSubtotal(order, 50, paymentId);
    expect(accountsService.registerTransaction).not.toHaveBeenCalled();
  });

  it('does not debit twice for a replayed refund payment', async () => {
    const replay = setup({ business: 98.8, commission: 12, used: true });
    await replay.service.clawbackItemSubtotal(order, 50, paymentId);
    expect(replay.accountsService.registerTransaction).not.toHaveBeenCalled();
    const raced = setup({ business: 98.8, commission: 12, claim: false });
    await raced.service.clawbackItemSubtotal(order, 50, paymentId);
    expect(raced.accountsService.registerTransaction).not.toHaveBeenCalled();
  });
});
