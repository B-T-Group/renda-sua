jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { OrdersService } from './orders.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { FailedDeliveriesService } from './failed-deliveries.service';
import { AgentCashReimbursementsService } from '../agent-cash-reimbursements/agent-cash-reimbursements.service';

function harness(overrides: Record<string, any> = {}) {
  const order: any = {
    id: 'order-1',
    order_number: '1001',
    current_status: 'out_for_delivery',
    assigned_agent_id: 'agent-1',
    payment_method: 'cash_at_delivery',
    payment_status: 'pending',
    merchant_cash_paid_at: '2027-01-01T17:00:00Z',
    merchant_cash_amount: 5000,
    currency: 'XAF',
    client_id: 'client-1',
    client: { user_id: 'client-user' },
    business_id: 'business-1',
    business_location_id: 'location-1',
    ...overrides,
  };
  const wallet = new Map<string, any>();
  const reimbursements = new Map<string, any>();
  const adminNotices: string[] = [];
  const failures: any[] = [];
  const strikes = new Set<string>();
  let failRecord = false;
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('ValidateFailureReason')) {
        return { delivery_failure_reasons_by_pk: { id: 'reason-1', is_active: true } };
      }
      if (q.includes('AgentCashReimbursementByOrder')) {
        return { agent_cash_reimbursements: [] };
      }
      if (q.includes('FailedDeliveryCaseExists')) {
        return {
          failed_deliveries: failures,
          delivery_failure_reasons_by_pk: { id: 'reason-1' },
        };
      }
      throw new Error('Unexpected query ' + q);
    }),
    executeMutation: jest.fn(async (q: string, vars: any) => {
      if (q.includes('RequestFailedCashDeliveryReimbursement')) {
        const key = vars.args.order_id;
        if (!reimbursements.has(key)) {
          reimbursements.set(key, {
            id: 'reimb-' + key,
            order_id: key,
            amount: vars.args.merchant_cash_paid,
            currency: 'XAF',
            status: wallet.has(key) ? 'approved' : 'pending',
            rejection_reason: null,
          });
        }
        return { request_failed_cash_delivery_reimbursement: [reimbursements.get(key)] };
      }
      if (q.includes('ReimburseFailedCashDelivery')) {
        const key = vars.args.order_id;
        if (!wallet.has(key)) {
          wallet.set(key, {
            id: 'wallet-credit-1',
            amount: vars.args.merchant_cash_paid,
            reference_id: key,
          });
        }
        return { reimburse_failed_cash_delivery: [wallet.get(key)] };
      }
      if (q.includes('CreateFailedDelivery') || q.includes('RestoreFailedDeliveryCase')) {
        if (failRecord) {
          failRecord = false;
          throw new Error('Could not save failed delivery');
        }
        if (!failures.length) failures.push({ id: 'failure-1', ...vars.failedDelivery });
        return { insert_failed_deliveries_one: failures[0] };
      }
      throw new Error('Unexpected mutation ' + q);
    }),
  };
  const history = jest.fn();
  const updateOrderStatus = jest.fn(async (_id: string, status: string, options: any) => {
    if (order.current_status === status) {
      options?.onSameStatusReplay?.();
      return { ...order };
    }
    if (order.current_status !== 'out_for_delivery') {
      throw new Error('Order status already changed');
    }
    order.current_status = status;
    return { ...order };
  });
  const service: any = Object.create(OrdersService.prototype);
  Object.assign(service, {
    logger: { error: jest.fn(), warn: jest.fn(), log: jest.fn() },
    hasuraSystemService: hasura,
    hasuraUserService: { getUser: async () => ({ id: 'agent-user' }) },
    requireActivePersona: jest.fn(),
    requireAgentRecord: () => ({ id: 'agent-1' }),
    getOrderDetails: async () => ({ ...order }),
    orderStatusService: { updateOrderStatus },
    createStatusHistoryEntry: history,
    agentCashLedgerService: new AgentCashLedgerService(hasura as any),
    agentCashReimbursementsService: new AgentCashReimbursementsService(hasura as any, {
      notifyAdminsAgentCashReimbursementPending: async (p: any) => {
        adminNotices.push(p.orderId);
      },
    } as any),
    cashAtPickupService: {
      recordNoShowStrike: async (p: any) => {
        expect(p.userId).toBe('client-user');
        strikes.add(p.orderId);
      },
    },
  });
  const fail = () =>
    service.failDelivery({
      orderId: order.id,
      failure_reason_id: 'reason-1',
      notes: 'Client refused to pay',
    });
  return {
    order, wallet, reimbursements, adminNotices, failures, strikes, hasura, history, service, fail,
    failNextRecord: () => { failRecord = true; },
  };
}

describe('Agent reports a failed delivery', () => {
  it('opens one pending reimbursement and credits nothing until Rendasua approves', async () => {
    const h = harness();
    const first = await h.fail();
    const second = await h.fail();
    const pending = {
      amount: 5000,
      currency: 'XAF',
      status: 'pending',
      rejection_reason: null,
    };
    expect(first.reimbursement).toEqual(pending);
    expect(second.reimbursement).toEqual(pending);
    expect(h.reimbursements.size).toBe(1);
    expect(h.wallet.size).toBe(0);
    expect(h.failures).toHaveLength(1);
    expect(h.strikes.size).toBe(1);
    expect(h.history).toHaveBeenCalledTimes(1);
    expect(h.hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('request_failed_cash_delivery_reimbursement'),
      {
        args: expect.objectContaining({
          order_id: 'order-1',
          agent_id: 'agent-1',
          merchant_cash_paid: 5000,
        }),
      }
    );
    expect(
      h.hasura.executeMutation.mock.calls.some(([q]: [string]) =>
        q.includes('reimburse_failed_cash_delivery(')
      )
    ).toBe(false);
  });

  it('returns a rejected reimbursement unchanged on retry and never reopens it', async () => {
    const h = harness();
    await h.fail();
    h.reimbursements.get('order-1').status = 'rejected';
    h.reimbursements.get('order-1').rejection_reason = 'Receipt missing';
    const retry = await h.fail();
    expect(retry.reimbursement).toEqual({
      amount: 5000,
      currency: 'XAF',
      status: 'rejected',
      rejection_reason: 'Receipt missing',
    });
    expect(h.reimbursements.size).toBe(1);
    expect(h.wallet.size).toBe(0);
  });

  it('treats a concurrent duplicate as a replay without recording another failure', async () => {
    const h = harness();
    const results = await Promise.all([h.fail(), h.fail()]);
    expect(results.every((r) => r.success)).toBe(true);
    expect(h.wallet.size).toBe(0);
    expect(h.reimbursements.size).toBe(1);
    expect(h.failures).toHaveLength(1);
    expect(h.history).toHaveBeenCalledTimes(1);
    expect(h.strikes.size).toBe(1);
  });

  it('still opens the pending reimbursement when saving the failure case fails, and restores the case on retry', async () => {
    const h = harness();
    h.failNextRecord();
    await expect(h.fail()).rejects.toThrow('Could not save failed delivery');
    expect(h.wallet.size).toBe(0);
    expect(h.reimbursements.size).toBe(1);
    expect(h.failures).toHaveLength(0);
    await expect(h.fail()).resolves.toMatchObject({
      success: true,
      reimbursement: { amount: 5000, currency: 'XAF', status: 'pending' },
    });
    expect(h.failures).toHaveLength(1);
    expect(h.reimbursements.size).toBe(1);
    expect(h.wallet.size).toBe(0);
  });

  it.each([
    { payment_status: 'paid' },
    { cash_collected_at: '2027-01-01T18:00:00Z' },
    { current_status: 'complete' },
    { current_status: 'picked_up' },
    { assigned_agent_id: 'another-agent' },
  ])('does not reimburse an ineligible order: %o', async (overrides) => {
    const h = harness(overrides);
    await expect(h.fail()).rejects.toBeDefined();
    expect(h.wallet.size).toBe(0);
    expect(h.strikes.size).toBe(0);
  });

  it('does not reimburse when payment completes the order before the failure is saved', async () => {
    const h = harness();
    h.service.orderStatusService.updateOrderStatus.mockImplementation(async () => {
      h.order.current_status = 'complete';
      throw new Error('Order status already changed');
    });
    await expect(h.fail()).rejects.toThrow('Order status already changed');
    expect(h.wallet.size).toBe(0);
  });

  it('does not claim a reimbursement when opening the pending reimbursement fails', async () => {
    const h = harness();
    const original = h.hasura.executeMutation.getMockImplementation()!;
    h.hasura.executeMutation.mockImplementation(async (q, vars) => {
      if (q.includes('RequestFailedCashDeliveryReimbursement')) {
        return { request_failed_cash_delivery_reimbursement: [] } as any;
      }
      return original(q, vars);
    });
    await expect(h.fail()).rejects.toThrow('reimbursement request returned no row');
    expect(h.strikes.size).toBe(0);
    h.hasura.executeMutation.mockImplementation(original);
    await expect(h.fail()).resolves.toMatchObject({ reimbursement: { amount: 5000, status: 'pending' } });
    expect(h.wallet.size).toBe(0);
    expect(h.reimbursements.size).toBe(1);
  });

  it('treats a concurrent duplicate on a prepaid order as success', async () => {
    const h = harness({
      payment_method: 'mobile_money',
      payment_status: 'paid',
      merchant_cash_paid_at: null,
    });
    const results = await Promise.all([h.fail(), h.fail()]);
    expect(results.every((r) => r.success)).toBe(true);
    expect(results.every((r) => r.reimbursement === undefined)).toBe(true);
    expect(h.failures).toHaveLength(1);
    expect(h.wallet.size).toBe(0);
  });

  it('keeps prepaid failed deliveries free of cash reimbursement', async () => {
    const h = harness({
      payment_method: 'mobile_money',
      payment_status: 'paid',
      merchant_cash_paid_at: null,
    });
    const res = await h.fail();
    expect(res.success).toBe(true);
    expect(res.reimbursement).toBeUndefined();
    expect(h.wallet.size).toBe(0);
    expect(h.failures).toHaveLength(1);
  });
});

describe('Resolving a failed Pay on Delivery order', () => {
  it.each(['agent_fault', 'client_fault', 'item_fault'] as const)(
    'moves no wallet money for %s and keeps the return flow',
    async (resolutionType) => {
      const service: any = Object.create(FailedDeliveriesService.prototype);
      const order = {
        id: 'order-1',
        current_status: 'failed',
        payment_method: 'cash_at_delivery',
        order_items: [{ item: { is_perishable: false } }],
      };
      const accounts = { registerTransaction: jest.fn() };
      const loadMoney = jest.fn();
      const openReturn = jest.fn().mockResolvedValue(true);
      const completeResolution = jest.fn().mockResolvedValue(true);
      const executeMutation = jest.fn().mockResolvedValue({
        update_order_holds: { affected_rows: 1 },
      });
      Object.assign(service, {
        hasuraUserService: { getUser: async () => ({ id: 'business-user' }) },
        failedDeliveries: null,
        getFailedDelivery: async () => ({ id: 'failure-1', status: 'pending', order }),
        claimResolution: async () => false,
        completeResolution,
        loadMoney,
        accountsService: accounts,
        hasuraSystemService: { executeMutation },
        returns: { openReturn },
      });
      const actor = { userId: 'business-user', businessId: undefined };
      (order as any).business_id = 'business-1';
      actor.businessId = 'business-1' as any;
      const res = await service.resolveFailedDeliveryForActor(
        'order-1',
        { resolution_type: resolutionType, outcome: 'Returned' },
        actor
      );
      expect(res.success).toBe(true);
      expect(loadMoney).not.toHaveBeenCalled();
      expect(accounts.registerTransaction).not.toHaveBeenCalled();
      expect(executeMutation).toHaveBeenCalledTimes(1);
      expect(executeMutation.mock.calls[0][0]).toContain('CloseFailedCashDeliveryHold');
      expect(openReturn).toHaveBeenCalledWith(
        expect.objectContaining({ clawbackAmount: 0, fault: resolutionType })
      );
      expect(completeResolution).toHaveBeenCalledTimes(1);
    }
  );
});
