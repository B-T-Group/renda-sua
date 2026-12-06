import { FailedDeliveriesService } from './failed-deliveries.service';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';

jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../common/utils/money-alert.util', () => ({
  reportMoneyAnomaly: jest.fn(),
}));

/**
 * Failed-delivery resolution money (settled items, captured cards, platform-funded
 * refund, ops follow-up, no hold row, claim / retry / concurrency). Amounts: items 1000,
 * delivery 400, total 1400; merchant earnings 880 (12% commission); client-fault fee
 * 30% = 300. The seller is never touched at resolution.
 */
type World = ReturnType<typeof world>;

function world(
  opts: {
    type?: 'agent_fault' | 'item_fault' | 'client_fault';
    paymentSource?: 'credit_card' | 'mobile_payment' | 'wallet';
    settled?: boolean;
    hold?: Record<string, unknown> | null;
    card?: { status: string; amount?: number } | null;
    hqMissing?: boolean;
    clientAvailable?: number;
    claim?: number;
    resume?: number;
    complete?: number;
    priorRefund?: boolean;
    existingKeys?: Record<string, number>;
    orderStatus?: string;
    refundResult?: { success: boolean; message: string };
    withReturns?: boolean;
    perishable?: boolean | 'mixed';
    recoverShortfall?: number;
    returnOpens?: boolean;
  } = {}
) {
  const settled = opts.settled ?? true;
  const getUser = jest.fn();
  const executeQuery = jest.fn(async (q: string, vars?: any) => {
    if (q.includes('GetFailedDelivery(')) {
      return {
        failed_deliveries: [
          {
            id: 'fd-1',
            status: 'pending',
            resolution_type: null,
            updated_at: '2026-12-01T00:00:00Z',
            order: {
              id: 'order-1',
              order_number: 'RS-1',
              current_status: opts.orderStatus ?? 'failed',
              currency: 'XAF',
              total_amount: 1400,
              base_delivery_fee: 400,
              per_km_delivery_fee: 0,
              delivery_fee_waived: false,
              tax_amount: 0,
              payment_source: opts.paymentSource ?? 'mobile_payment',
              payment_status: 'paid',
              business_id: 'biz-1',
              business_location_id: 'loc-1',
              delivery_address: { country: 'Cameroon' },
              client: { user: { id: 'client-user' } },
              assigned_agent: { user: { id: 'agent-user' } },
              business: { user_id: 'biz-user' },
              order_items: [
                {
                  id: 'oi-1',
                  business_inventory_id: 'inv-1',
                  quantity: 1,
                  item: { is_perishable: !!opts.perishable },
                },
                ...(opts.perishable === 'mixed'
                  ? [
                      {
                        id: 'oi-2',
                        business_inventory_id: 'inv-2',
                        quantity: 1,
                        item: { is_perishable: false },
                      },
                    ]
                  : []),
              ],
            },
          },
        ],
      };
    }
    if (q.includes('FailedDeliveryMoney')) {
      const hold =
        opts.hold === null
          ? []
          : [
              {
                id: 'hold-1',
                client_hold_amount: settled ? 0 : 1000,
                agent_hold_amount: 700,
                delivery_fees: 400,
                item_settlement_completed_at: settled
                  ? '2026-11-30T10:00:00Z'
                  : null,
                item_settlement_claimed_at: settled
                  ? '2026-11-30T10:00:00Z'
                  : null,
                delivery_settlement_completed_at: null,
                ...opts.hold,
              },
            ];
      return {
        order_holds: hold,
        item_payments: settled
          ? [{ account_id: 'client-acc', amount: '1000.00' }]
          : [],
        merchant_earnings: settled
          ? [{ account_id: 'seller-loc-acc', amount: '880.00' }]
          : [],
        order_refund_payments: [],
        stripe_refunds: opts.priorRefund ? [{ id: 'r0' }] : [],
      };
    }
    if (q.includes('FeePercentRows')) {
      return {
        application_configurations: [{ country_code: 'CM', number_value: 30 }],
      };
    }
    if (q.includes('FailedDeliveryAccountBalance')) {
      return { accounts_by_pk: { available_balance: 1400 } };
    }
    if (q.includes('FindTransactionByIdempotencyKey')) {
      const key = vars.keys[0];
      const amount = opts.existingKeys?.[key];
      return { account_transactions: amount === undefined ? [] : [{ amount }] };
    }
    return {};
  });
  const executeMutation = jest.fn(async (q: string) => {
    const affected = (n: number | undefined, d = 1) => ({
      update_failed_deliveries: { affected_rows: n ?? d },
    });
    if (q.includes('ClaimFailedDeliveryResolution'))
      return affected(opts.claim);
    if (q.includes('ResumeFailedDeliveryResolution'))
      return affected(opts.resume, 0);
    if (q.includes('ReleaseFailedDeliveryResolution')) return affected(1);
    if (q.includes('CompleteFailedDeliveryResolution'))
      return affected(opts.complete);
    if (q.includes('ForfeitAgentOrderHold'))
      return { forfeit_agent_order_hold: [{ id: 'f', amount: 700 }] };
    if (q.includes('ReleaseAgentOrderHold'))
      return { release_agent_order_hold: [{ id: 'r', amount: 700 }] };
    return {};
  });
  const getAccount = jest.fn(async (userId: string) => {
    if (userId === 'client-user')
      return {
        id: 'client-acc',
        available_balance: opts.clientAvailable ?? 1400,
      };
    if (userId === 'agent-user') return { id: 'agent-acc' };
    if (userId === 'hq-user') return { id: 'hq-acc' };
    return { id: 'biz-acc' };
  });
  const getRendasuaHQUser = jest.fn(async () =>
    opts.hqMissing ? null : { id: 'hq-user' }
  );
  const notifyOpsFailedDeliveryFollowup = jest.fn().mockResolvedValue(1);
  const registerTransaction = jest.fn().mockResolvedValue({ success: true });
  const registerWithdrawalIfNotExists = jest
    .fn()
    .mockResolvedValue({ success: true });
  const updateReservedQuantities = jest.fn().mockResolvedValue(undefined);
  const initiateOrderRefund = jest
    .fn()
    .mockResolvedValue(
      opts.refundResult ?? { success: true, message: 'Refund initiated' }
    );
  const getTransactionByEntityId = jest.fn().mockResolvedValue(
    opts.card === null || opts.card === undefined
      ? null
      : {
          id: 'stx-1',
          account_id: 'client-acc',
          amount: opts.card.amount ?? 1400,
          status: opts.card.status,
        }
  );
  const recoverEarnings = jest.fn(
    async (_o: unknown, _f: string, expected: number) => {
      const shortfall = opts.recoverShortfall ?? 0;
      return { expected, taken: expected - shortfall, shortfall };
    }
  );
  const openReturn = jest.fn().mockResolvedValue(opts.returnOpens ?? true);
  const service = new FailedDeliveriesService(
    { getUser } as never,
    { executeQuery, executeMutation, getAccount, getRendasuaHQUser } as never,
    { registerTransaction, registerWithdrawalIfNotExists } as never,
    { updateReservedQuantities } as never,
    { initiateOrderRefund } as never,
    { getTransactionByEntityId } as never,
    { notifyOpsFailedDeliveryFollowup } as never,
    { load: jest.fn().mockResolvedValue(undefined) } as never,
    opts.withReturns ? ({ openReturn, recoverEarnings } as never) : undefined
  );
  const resolve = (type = opts.type ?? 'agent_fault', restore = true) =>
    service.resolveFailedDelivery(
      'order-1',
      { resolution_type: type, outcome: 'x', restore_inventory: restore },
      { userId: 'biz-user', businessId: 'biz-1' } as never
    );
  return {
    service,
    resolve,
    executeQuery,
    executeMutation,
    registerTransaction,
    registerWithdrawalIfNotExists,
    updateReservedQuantities,
    initiateOrderRefund,
    notifyOpsFailedDeliveryFollowup,
    openReturn,
    recoverEarnings,
  };
}

const completeUpdates = (w: World) =>
  w.executeMutation.mock.calls.find(([q]) =>
    String(q).includes('CompleteFailedDeliveryResolution')
  )?.[1]?.updates;

const tx = (w: World, accountId: string, type: string) =>
  w.registerTransaction.mock.calls
    .map(([r]) => r)
    .filter(
      (r: any) => r.accountId === accountId && r.transactionType === type
    );
const mutationNames = (w: World) =>
  w.executeMutation.mock.calls.map(
    ([q]) => /mutation (\w+)/.exec(String(q))?.[1]
  );
const anomaly = reportMoneyAnomaly as jest.Mock;
const markers = () => anomaly.mock.calls.map((c) => c[1]);

beforeEach(() => anomaly.mockClear());

describe('failed delivery resolution: settled wallet / MoMo order (seller already paid)', () => {
  const noSellerWithdrawal = (w: World) =>
    expect(tx(w, 'seller-loc-acc', 'withdrawal')).toHaveLength(0);

  it('agent fault: platform funds the client refund, seller untouched, agent hold forfeited to Rendasua', async () => {
    const w = world({ type: 'agent_fault' });
    await w.resolve();
    expect(tx(w, 'client-acc', 'release')).toEqual([
      expect.objectContaining({
        amount: 400,
        idempotencyKey: 'failed-delivery:agent-fault:delivery-release:order-1',
      }),
    ]);
    expect(tx(w, 'hq-acc', 'payment')).toEqual([
      expect.objectContaining({
        amount: 1000,
        allowNegative: true,
        referenceId: 'order-1',
        idempotencyKey: 'failed-delivery:agent-fault:platform-funding:order-1',
        memo: expect.stringContaining('Platform-funded refund'),
      }),
    ]);
    expect(tx(w, 'client-acc', 'refund')).toEqual([
      expect.objectContaining({
        amount: 1000,
        idempotencyKey: 'failed-delivery:agent-fault:items-refund:order-1',
      }),
    ]);
    noSellerWithdrawal(w);
    expect(mutationNames(w)).toContain('ForfeitAgentOrderHold');
    expect(w.initiateOrderRefund).not.toHaveBeenCalled();
  });

  const forfeitVars = (w: World) =>
    w.executeMutation.mock.calls
      .filter(([q]) => String(q).includes('ForfeitAgentOrderHold'))
      .map(([, v]) => v);

  it('agent fault, seller already paid: the forfeited hold goes to Rendasua (HQ), not to the business', async () => {
    const w = world({ type: 'agent_fault' });
    await w.resolve();
    expect(forfeitVars(w)).toEqual([
      expect.objectContaining({
        agentAccountId: 'agent-acc',
        businessAccountId: 'hq-acc',
        cap: 700,
        businessMemo: expect.stringContaining(
          'offsets the platform-funded refund'
        ),
      }),
    ]);
  });

  it('agent fault, seller not paid yet: the forfeited hold still goes to the business', async () => {
    const w = world({ type: 'agent_fault', settled: false });
    await w.resolve();
    expect(forfeitVars(w)).toEqual([
      expect.objectContaining({ businessAccountId: 'biz-acc', cap: 700 }),
    ]);
  });

  it('records the platform refund and opens an ops follow-up in the completing CAS, and alerts once', async () => {
    const w = world({ type: 'agent_fault' });
    await w.resolve();
    expect(completeUpdates(w)).toEqual(
      expect.objectContaining({
        status: 'completed',
        platform_refund_amount: 1000,
        seller_followup_state: 'open',
      })
    );
    expect(w.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledTimes(1);
    expect(w.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: 'RS-1',
        reason: 'platform_refund',
        fault: 'agent_fault',
      })
    );
  });

  it('a request that loses the completion CAS does not alert again', async () => {
    const w = world({ type: 'agent_fault', complete: 0 });
    await w.resolve();
    expect(w.notifyOpsFailedDeliveryFollowup).not.toHaveBeenCalled();
  });

  it('an alert failure never fails the resolution', async () => {
    const w = world({ type: 'agent_fault' });
    w.notifyOpsFailedDeliveryFollowup.mockRejectedValueOnce(
      new Error('push down')
    );
    await expect(w.resolve()).resolves.toMatchObject({ success: true });
  });

  it('platform debit comes before the client credit (never mints the refund)', async () => {
    const w = world({ type: 'agent_fault' });
    await w.resolve();
    const order = w.registerTransaction.mock.calls.map(
      ([r]) => `${r.accountId}:${r.transactionType}`
    );
    expect(order.indexOf('hq-acc:payment')).toBeLessThan(
      order.indexOf('client-acc:refund')
    );
  });

  it('item fault: same platform-funded refund, NO clawback at resolution, agent hold released, stock not restored yet', async () => {
    const w = world({ type: 'item_fault' });
    await w.resolve();
    expect(tx(w, 'client-acc', 'refund')[0].amount).toBe(1000);
    expect(tx(w, 'hq-acc', 'payment')[0].amount).toBe(1000);
    noSellerWithdrawal(w);
    expect(mutationNames(w)).not.toContain('ForfeitAgentOrderHold');
    expect(mutationNames(w)).toContain('ReleaseAgentOrderHold');
    expect(w.updateReservedQuantities).not.toHaveBeenCalled();
    expect(completeUpdates(w).seller_followup_state).toBe('open');
  });

  it('client fault: fee from the refunded funds, split 50/50, seller untouched, platform keeps commission', async () => {
    const w = world({ type: 'client_fault' });
    await w.resolve();
    expect(tx(w, 'hq-acc', 'payment')[0].amount).toBe(1000);
    expect(tx(w, 'client-acc', 'refund')[0].amount).toBe(1000);
    expect(tx(w, 'client-acc', 'withdrawal')).toEqual([
      expect.objectContaining({
        amount: 300,
        idempotencyKey: 'failed-delivery:client-fault:fee:order-1',
      }),
    ]);
    expect(tx(w, 'agent-acc', 'deposit')[0].amount).toBe(150);
    expect(tx(w, 'biz-acc', 'deposit')[0].amount).toBe(150);
    noSellerWithdrawal(w);
    expect(markers()).not.toContain('failed_delivery_fee_hold_insufficient');
  });

  it('opens the return after the money moves; stock waits for the seller to accept', async () => {
    const w = world({ type: 'item_fault', withReturns: true, settled: false });
    await w.resolve();
    expect(w.openReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        failedDeliveryId: 'fd-1',
        fault: 'item_fault',
        clawbackAmount: 0,
        restoreInventory: true,
      })
    );
    expect(w.updateReservedQuantities).not.toHaveBeenCalled();
  });

  it('passes the seller net as the clawback for an item fault, and none otherwise', async () => {
    const item = world({ type: 'item_fault', withReturns: true });
    await item.resolve();
    expect(item.openReturn).toHaveBeenCalledWith(
      expect.objectContaining({ clawbackAmount: 880 })
    );
    const agent = world({ type: 'agent_fault', withReturns: true });
    await agent.resolve();
    expect(agent.openReturn).toHaveBeenCalledWith(
      expect.objectContaining({ fault: 'agent_fault', restoreInventory: true })
    );
    expect(tx(agent, 'seller-loc-acc', 'withdrawal')).toHaveLength(0);
  });

  it('keeps the business choice not to restore the item', async () => {
    const w = world({ type: 'item_fault', withReturns: true });
    await w.resolve('item_fault', false);
    expect(w.openReturn).toHaveBeenCalledWith(
      expect.objectContaining({ restoreInventory: false })
    );
  });

  it('no agent to bring it back: falls back to the resolution-time behaviour', async () => {
    const w = world({
      type: 'item_fault',
      withReturns: true,
      returnOpens: false,
      settled: false,
    });
    await w.resolve();
    expect(w.updateReservedQuantities).toHaveBeenCalledTimes(1);
  });

  describe('perishable orders: no return, written off by fault', () => {
    it('item fault, seller paid: earnings taken back at resolution, no return, no restock, follow-up closed', async () => {
      const w = world({
        type: 'item_fault',
        perishable: true,
        withReturns: true,
      });
      await w.resolve();
      expect(w.recoverEarnings).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1' }),
        'item_fault',
        880
      );
      expect(w.openReturn).not.toHaveBeenCalled();
      expect(w.updateReservedQuantities).not.toHaveBeenCalled();
      expect(completeUpdates(w)).toMatchObject({
        seller_followup_state: 'closed',
        seller_followup_note: expect.stringContaining(
          'earnings taken back at resolution'
        ),
      });
      expect(w.notifyOpsFailedDeliveryFollowup).not.toHaveBeenCalled();
    });

    it('item fault, seller already cashed out: shortfall alerted, follow-up stays open', async () => {
      const w = world({
        type: 'item_fault',
        perishable: true,
        withReturns: true,
        recoverShortfall: 300,
      });
      await w.resolve();
      expect(completeUpdates(w)).toMatchObject({
        seller_followup_state: 'open',
        seller_followup_note: expect.stringContaining('300 XAF short'),
      });
      expect(w.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledTimes(1);
      expect(w.notifyOpsFailedDeliveryFollowup).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'clawback_short',
          amountLabel: '300 XAF not recovered',
        })
      );
    });

    it('agent and client fault: platform bears the refund by the fault rules, no return, no restock, no seller money', async () => {
      for (const type of ['agent_fault', 'client_fault'] as const) {
        const w = world({ type, perishable: true, withReturns: true });
        await w.resolve();
        expect(w.openReturn).not.toHaveBeenCalled();
        expect(w.recoverEarnings).not.toHaveBeenCalled();
        expect(w.updateReservedQuantities).not.toHaveBeenCalled();
        expect(tx(w, 'seller-loc-acc', 'withdrawal')).toHaveLength(0);
        expect(tx(w, 'hq-acc', 'payment')[0].amount).toBe(1000);
        expect(completeUpdates(w)).toMatchObject({
          seller_followup_state: 'closed',
          seller_followup_note: expect.stringContaining('written off by fault'),
        });
        expect(w.notifyOpsFailedDeliveryFollowup).not.toHaveBeenCalled();
      }
    });

    it('seller not paid yet: nothing to recover, no return, no restock', async () => {
      const w = world({
        type: 'item_fault',
        perishable: true,
        settled: false,
        withReturns: true,
      });
      await w.resolve();
      expect(w.recoverEarnings).not.toHaveBeenCalled();
      expect(w.openReturn).not.toHaveBeenCalled();
      expect(w.updateReservedQuantities).not.toHaveBeenCalled();
      expect(completeUpdates(w).seller_followup_state).toBeUndefined();
    });

    it('a mixed order (some items not perishable) follows the normal return flow', async () => {
      const w = world({
        type: 'item_fault',
        perishable: 'mixed',
        withReturns: true,
      });
      await w.resolve();
      expect(w.openReturn).toHaveBeenCalledTimes(1);
      expect(w.recoverEarnings).not.toHaveBeenCalled();
      expect(completeUpdates(w).seller_followup_state).toBe('open');
    });
  });

  it('seller not paid yet (nothing settled): no platform funding, no follow-up, item fault restocks', async () => {
    const w = world({ type: 'item_fault', settled: false });
    await w.resolve();
    expect(tx(w, 'hq-acc', 'payment')).toHaveLength(0);
    expect(completeUpdates(w).seller_followup_state).toBeUndefined();
    expect(w.notifyOpsFailedDeliveryFollowup).not.toHaveBeenCalled();
    expect(w.updateReservedQuantities).toHaveBeenCalledTimes(1);
  });

  it('no Rendasua account: refused before anything moves', async () => {
    const w = world({ hqMissing: true });
    await expect(w.resolve()).rejects.toMatchObject({ status: 500 });
    expect(w.registerTransaction).not.toHaveBeenCalled();
    expect(mutationNames(w)).toContain('ReleaseFailedDeliveryResolution');
  });

  it('platform debit refused: client is not credited', async () => {
    const w = world({ type: 'agent_fault' });
    w.registerTransaction.mockImplementation(async (r: any) =>
      r.accountId === 'hq-acc'
        ? { success: false, error: 'nope' }
        : { success: true }
    );
    await expect(w.resolve()).rejects.toMatchObject({ status: 500 });
    expect(tx(w, 'client-acc', 'refund')).toHaveLength(0);
  });
});

describe('failed delivery resolution: card orders', () => {
  it('captured, agent fault: card refunded in full first, wallet mirror withdrawn once with the webhook key', async () => {
    const w = world({
      paymentSource: 'credit_card',
      card: { status: 'success' },
    });
    await w.resolve();
    expect(w.initiateOrderRefund).toHaveBeenCalledWith({
      orderId: 'order-1',
      orderNumber: 'RS-1',
      cancellationFee: 0,
      cancelledBy: 'system',
    });
    const refundOrder = w.initiateOrderRefund.mock.invocationCallOrder[0];
    const firstLedger = w.registerTransaction.mock.invocationCallOrder[0];
    expect(refundOrder).toBeLessThan(firstLedger);
    expect(w.registerWithdrawalIfNotExists).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'client-acc',
        amount: 1400,
        referenceId: 'stx-1',
        idempotencyKey: 'stripe-refund:stx-1',
      })
    );
    expect(tx(w, 'seller-loc-acc', 'withdrawal')).toHaveLength(0);
  });

  it('captured, client fault: card refunded minus the fee, fee collected from what is left', async () => {
    const w = world({
      type: 'client_fault',
      paymentSource: 'credit_card',
      card: { status: 'success' },
      clientAvailable: 300,
    });
    await w.resolve();
    expect(w.initiateOrderRefund).toHaveBeenCalledWith(
      expect.objectContaining({ cancellationFee: 300 })
    );
    expect(w.registerWithdrawalIfNotExists.mock.calls[0][0].amount).toBe(1100);
    expect(tx(w, 'client-acc', 'withdrawal')[0]).toEqual(
      expect.objectContaining({ amount: 300 })
    );
    expect(markers()).not.toContain('failed_delivery_fee_hold_insufficient');
  });

  it('mirror already withdrawn by the refund webhook is not withdrawn again', async () => {
    const w = world({
      paymentSource: 'credit_card',
      card: { status: 'success' },
      existingKeys: { 'stripe-refund:stx-1': 1400 },
    });
    await w.resolve();
    expect(w.registerWithdrawalIfNotExists).not.toHaveBeenCalled();
  });

  it('uncaptured authorization: the same call cancels it, no wallet mirror', async () => {
    const w = world({
      paymentSource: 'credit_card',
      settled: false,
      card: { status: 'authorized' },
      hold: { client_hold_amount: 0, delivery_fees: 0 },
    });
    await w.resolve('client_fault');
    expect(w.initiateOrderRefund).toHaveBeenCalledWith(
      expect.objectContaining({ cancellationFee: 0 })
    );
    expect(w.registerWithdrawalIfNotExists).not.toHaveBeenCalled();
  });

  it('Stripe refuses: nothing moves in the ledger and the claim is given back', async () => {
    const w = world({
      paymentSource: 'credit_card',
      card: { status: 'success' },
      refundResult: { success: false, message: 'declined' },
    });
    await expect(w.resolve()).rejects.toMatchObject({ status: 502 });
    expect(w.registerTransaction).not.toHaveBeenCalled();
    expect(w.registerWithdrawalIfNotExists).not.toHaveBeenCalled();
    expect(mutationNames(w)).toContain('ReleaseFailedDeliveryResolution');
    expect(mutationNames(w)).not.toContain('CompleteFailedDeliveryResolution');
  });

  it('wallet mirror withdrawal fails: throws (never leaves the card AND wallet refunded), claim kept', async () => {
    const w = world({
      paymentSource: 'credit_card',
      card: { status: 'success' },
    });
    w.registerWithdrawalIfNotExists.mockResolvedValueOnce({
      success: false,
      error: 'db',
    });
    await expect(w.resolve()).rejects.toMatchObject({ status: 500 });
    expect(mutationNames(w)).not.toContain('ReleaseFailedDeliveryResolution');
    expect(mutationNames(w)).not.toContain('CompleteFailedDeliveryResolution');
  });

  it('paid card order without a payment record is refused before anything moves', async () => {
    const w = world({ paymentSource: 'credit_card', card: null });
    await expect(w.resolve()).rejects.toMatchObject({ status: 409 });
    expect(w.registerTransaction).not.toHaveBeenCalled();
  });
});

describe('failed delivery resolution: guards, retry and concurrency', () => {
  it('no order_holds row: resolves with zero holds (no 404)', async () => {
    const w = world({ hold: null, settled: false });
    const res = await w.resolve();
    expect(res.success).toBe(true);
    expect(mutationNames(w)).toContain('CompleteFailedDeliveryResolution');
  });

  it('a different resolution already claimed: 409, nothing moves', async () => {
    const w = world({ claim: 0, resume: 0 });
    await expect(w.resolve()).rejects.toMatchObject({ status: 409 });
    expect(w.registerTransaction).not.toHaveBeenCalled();
    expect(w.initiateOrderRefund).not.toHaveBeenCalled();
  });

  it('same-type retry after the lease resumes with the same once-only keys and skips the prior-refund guard', async () => {
    const first = world({
      paymentSource: 'credit_card',
      card: { status: 'success' },
    });
    await first.resolve();
    const retry = world({
      paymentSource: 'credit_card',
      card: { status: 'success' },
      claim: 0,
      resume: 1,
      priorRefund: true,
    });
    await retry.resolve();
    const keys = (w: World) =>
      w.registerTransaction.mock.calls.map(([r]) => r.idempotencyKey).sort();
    expect(keys(retry)).toEqual(keys(first));
    expect(retry.initiateOrderRefund).toHaveBeenCalledTimes(1);
  });

  it('a prior refund on a fresh claim: 409 and the claim is given back', async () => {
    const w = world({ priorRefund: true });
    await expect(w.resolve()).rejects.toMatchObject({ status: 409 });
    expect(w.registerTransaction).not.toHaveBeenCalled();
    expect(mutationNames(w)).toContain('ReleaseFailedDeliveryResolution');
  });

  it('item settlement still running: 409', async () => {
    const w = world({
      settled: false,
      hold: { item_settlement_claimed_at: '2026-12-06T10:00:00Z' },
    });
    await expect(w.resolve()).rejects.toMatchObject({ status: 409 });
    expect(w.registerTransaction).not.toHaveBeenCalled();
  });

  it('delivery already settled: 409', async () => {
    const w = world({
      hold: { delivery_settlement_completed_at: '2026-12-06T10:00:00Z' },
    });
    await expect(w.resolve()).rejects.toMatchObject({ status: 409 });
  });

  it('order not failed (e.g. delivered meanwhile): 409 before any claim', async () => {
    const w = world({ orderStatus: 'delivered' });
    await expect(w.resolve()).rejects.toMatchObject({ status: 409 });
    expect(mutationNames(w)).toEqual([]);
  });

  it('stock is restored only by the request that completed the resolution', async () => {
    const w = world({ type: 'item_fault', settled: false, complete: 0 });
    await w.resolve();
    expect(w.updateReservedQuantities).not.toHaveBeenCalled();
  });
});
