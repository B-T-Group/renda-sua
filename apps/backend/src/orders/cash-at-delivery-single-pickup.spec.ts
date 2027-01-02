import { Kind, parse, valueFromASTUntyped } from 'graphql';
import { OrdersService } from './orders.service';
import { OrderStatusService } from './order-status.service';

function project(db: Record<string, any>, selections: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const field of selections.selections) {
    const key = field.alias?.value ?? field.name.value;
    if (field.name.value in db) out[key] = db[field.name.value];
  }
  return out;
}

function matches(db: Record<string, any>, where: Record<string, any>): boolean {
  return Object.entries(where).every(([key, condition]: [string, any]) => {
    if (key === '_or') return condition.some((c: any) => matches(db, c));
    if (key === '_and') return condition.every((c: any) => matches(db, c));
    const value = db[key] ?? null;
    return Object.entries(condition).every(([op, expected]) => {
      if (op === '_eq') return value === expected;
      if (op === '_is_null') return (value === null) === expected;
      throw new Error('Unsupported condition ' + op);
    });
  });
}

function harness(overrides: Record<string, any> = {}) {
  const db: Record<string, any> = {
    id: 'order-cod-1',
    order_number: 'RS-COD-001',
    payment_method: 'cash_at_delivery',
    payment_source: 'cash',
    payment_timing: 'pay_at_delivery',
    payment_status: 'pending',
    currency: 'XAF',
    current_status: 'assigned_to_agent',
    assigned_agent_id: 'agent-int-1',
    business_id: 'biz-1',
    client_id: 'client-1',
    client: { user_id: 'user-client-1' },
    business: { user_id: 'user-biz-1' },
    subtotal: 5350,
    commission_amount: 350,
    business_net_total: 5000,
    merchant_cash_amount: null,
    merchant_cash_paid_at: null,
    merchant_cash_paid_by_user_id: null,
    merchant_cash_received_at: null,
    service_fee: 100,
    total_amount: 5950,
    order_items: [],
    ...overrides,
  };
  const user = {
    id: 'user-agent-1',
    user_type_id: 'agent',
    active_persona: 'agent',
    agent: { id: 'agent-int-1', is_internal: true, is_verified: true },
  };
  const writes: Record<string, any>[] = [];
  const mutations: Record<string, any>[] = [];
  const hooks: {
    beforePickup?: () => void;
    failBefore?: boolean;
    loseResponse?: boolean;
  } = {};

  const execute = async (document: string, vars: any = {}) => {
    const op = parse(document).definitions[0] as any;
    if (op.operation === 'query') {
      const field = op.selectionSet.selections[0];
      if (field.name.value === 'orders_by_pk') {
        const row = {
          ...db,
          assigned_agent: db.assigned_agent_id
            ? {
                user_id:
                  db.assigned_agent_id === 'agent-int-1'
                    ? 'user-agent-1'
                    : 'other-user',
              }
            : null,
        };
        return { orders_by_pk: project(row, field.selectionSet) };
      }
      return { delivery_failure_reasons_by_pk: { id: 'reason-1', is_active: true } };
    }

    if (op.name?.value === 'CashDeliveryPickup') {
      mutations.push({ document, vars });
      const before = hooks.beforePickup;
      hooks.beforePickup = undefined;
      before?.();
      if (hooks.failBefore) {
        hooks.failBefore = false;
        throw new Error('database unavailable');
      }
    }
    const backup = { ...db };
    const result: Record<string, any> = {};
    try {
      for (const field of op.selectionSet.selections) {
        const key = field.alias?.value ?? field.name.value;
        if (field.name.value !== 'update_orders') {
          result[key] = { affected_rows: 1 };
          continue;
        }
        const args: Record<string, any> = {};
        for (const arg of field.arguments) {
          args[arg.name.value] = valueFromASTUntyped(arg.value, vars);
        }
        if (matches(db, args.where)) {
          Object.assign(db, args._set);
          writes.push({ ...args._set });
          const returning = field.selectionSet.selections.find(
            (s: any) => s.kind === Kind.FIELD && s.name.value === 'returning'
          );
          result[key] = {
            affected_rows: 1,
            returning: [returning ? project(db, returning.selectionSet) : { ...db }],
          };
        } else {
          result[key] = { affected_rows: 0, returning: [] };
        }
      }
    } catch (e) {
      Object.assign(db, backup);
      throw e;
    }
    if (op.name?.value === 'CashDeliveryPickup' && hooks.loseResponse) {
      hooks.loseResponse = false;
      throw new Error('connection lost after commit');
    }
    return result;
  };

  const hasuraSystemService = {
    executeQuery: jest.fn(execute),
    executeMutation: jest.fn(execute),
  };
  const hasuraUserService = { getUser: jest.fn().mockResolvedValue(user) };
  const queue = { sendOrderStatusUpdatedMessage: jest.fn().mockResolvedValue(undefined) };
  const status = new OrderStatusService(
    hasuraSystemService as any,
    hasuraUserService as any,
    queue as any,
    {} as any,
    {} as any
  );
  const ledger = {
    recordDeliveryOwed: jest.fn().mockResolvedValue({ inserted: true }),
    recordRefusalReimbursement: jest.fn().mockResolvedValue({ inserted: true }),
  };
  const history = jest.fn().mockResolvedValue(undefined);
  const bump = jest.fn().mockResolvedValue(undefined);
  const pay = jest.fn();
  const service = Object.create(OrdersService.prototype) as OrdersService;
  Object.assign(service as any, {
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
    hasuraUserService,
    hasuraSystemService,
    orderStatusService: status,
    agentCashLedgerService: ledger,
    agentCashReimbursementsService: {
      requestForFailedOrder: jest.fn().mockImplementation(async (p: any) => ({
        id: 'reimb-1',
        order_id: p.orderId,
        amount: p.merchantCashPaid,
        currency: 'XAF',
        status: 'pending',
        rejection_reason: null,
      })),
    },
    requireActivePersona: jest.fn(),
    requireAgentRecord: jest.fn().mockImplementation((u: any) => u.agent),
    assertNotCarrierShipping: jest.fn(),
    captureStripeAuthorizedOrderIfNeeded: pay,
    processOrderPayment: pay,
    createStatusHistoryEntry: history,
    orderPickupMonitorService: { markRecovered: jest.fn() },
    bumpAgentPickupCompleted: bump,
  });
  const pickup = () => service.pickUpOrder({ orderId: db.id });
  return { db, user, service, status, writes, mutations, hooks, queue, history, bump, pay, ledger, pickup };
}

describe('One-step Cash at Delivery pickup', () => {
  it('records the merchant cash and picked-up status in a single write', async () => {
    const h = harness();
    await expect(h.pickup()).resolves.toMatchObject({
      success: true,
      order: { current_status: 'out_for_delivery' },
    });
    expect(h.writes).toEqual([
      {
        current_status: 'picked_up',
        merchant_cash_paid_at: expect.any(String),
        merchant_cash_paid_by_user_id: 'user-agent-1',
        merchant_cash_amount: 5000,
        updated_at: 'now()',
      },
      { current_status: 'out_for_delivery', updated_at: 'now()' },
    ]);
    expect(h.history).toHaveBeenCalledWith(
      h.db.id,
      'assigned_to_agent',
      'Internal agent confirmed paying 5000 XAF in cash to merchant',
      'agent',
      'user-agent-1'
    );
    expect(h.history).toHaveBeenCalledTimes(3);
    expect(h.history).toHaveBeenCalledWith(
      h.db.id,
      'picked_up',
      'Order picked up by agent',
      'agent',
      'user-agent-1',
      undefined
    );
    expect(h.history).toHaveBeenCalledWith(
      h.db.id,
      'out_for_delivery',
      'Agent out for delivery to customer',
      'agent',
      'user-agent-1',
      undefined
    );
    // picked_up sends no status event; only out_for_delivery notifies.
    expect(h.queue.sendOrderStatusUpdatedMessage).toHaveBeenCalledTimes(1);
    expect(h.queue.sendOrderStatusUpdatedMessage).toHaveBeenCalledWith(
      h.db.id,
      'picked_up',
      'out_for_delivery',
      'user-agent-1'
    );
    expect(h.pay).not.toHaveBeenCalled();
    expect(h.ledger.recordDeliveryOwed).not.toHaveBeenCalled();
    expect((h.service as any).agentCashReimbursementsService.requestForFailedOrder).not.toHaveBeenCalled();
  });

  it('returns success for repeated and concurrent pickups without duplicate writes or history', async () => {
    const h = harness();
    const results = await Promise.all([h.pickup(), h.pickup(), h.pickup()]);
    expect(results.every((r) => r.success)).toBe(true);
    const first = { ...h.db };
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.db).toEqual(first);
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up', 'out_for_delivery']);
    expect(h.db.current_status).toBe('out_for_delivery');
    expect(h.history).toHaveBeenCalledTimes(3);
    expect(h.bump).toHaveBeenCalledTimes(1);
    expect(h.queue.sendOrderStatusUpdatedMessage).toHaveBeenCalledTimes(1);
  });

  it('keeps the separate confirmation for older apps and preserves its payment', async () => {
    const h = harness();
    await h.service.confirmMerchantCashPaidByAgent(h.db.id);
    const paidAt = h.db.merchant_cash_paid_at;
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.db).toMatchObject({
      current_status: 'out_for_delivery',
      merchant_cash_paid_at: paidAt,
      merchant_cash_paid_by_user_id: 'user-agent-1',
      merchant_cash_amount: 5000,
    });
    expect(h.writes[1]).toEqual({ current_status: 'picked_up', updated_at: 'now()' });
    expect(h.history).toHaveBeenCalledTimes(3);
    await expect(h.service.confirmMerchantCashPaidByAgent(h.db.id)).resolves.toMatchObject({
      already_confirmed: true,
    });
  });

  it('preserves a legacy confirmation that wins a race with pickup', async () => {
    const h = harness();
    const paidAt = '2027-01-01T03:10:16.556Z';
    h.hooks.beforePickup = () => {
      Object.assign(h.db, {
        merchant_cash_paid_at: paidAt,
        merchant_cash_paid_by_user_id: 'user-agent-1',
        merchant_cash_amount: 5000,
      });
    };
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.db.merchant_cash_paid_at).toBe(paidAt);
    expect(h.db.current_status).toBe('out_for_delivery');
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up', 'out_for_delivery']);
    expect(h.history).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['cancelled', { current_status: 'cancelled' }],
    ['reassigned', { assigned_agent_id: 'agent-2' }],
    [
      'paid by another agent',
      {
        merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
        merchant_cash_paid_by_user_id: 'other-user',
      },
    ],
  ])('writes nothing when the order was concurrently %s', async (_label, change) => {
    const h = harness();
    h.hooks.beforePickup = () => Object.assign(h.db, change);
    await expect(h.pickup()).rejects.toBeDefined();
    expect(h.writes).toHaveLength(0);
    expect(h.db.current_status).not.toBe('picked_up');
    expect(h.history).not.toHaveBeenCalled();
    expect(h.bump).not.toHaveBeenCalled();
  });

  it('leaves neither payment nor pickup recorded when every write fails', async () => {
    const h = harness();
    const original = (h.service as any).hasuraSystemService.executeMutation;
    original.mockRejectedValue(new Error('database unavailable'));
    await expect(h.pickup()).rejects.toThrow('database unavailable');
    expect(h.db).toMatchObject({
      current_status: 'assigned_to_agent',
      merchant_cash_paid_at: null,
      merchant_cash_paid_by_user_id: null,
    });
    expect(h.history).not.toHaveBeenCalled();
  });

  it('does not duplicate the payment when the response is lost after commit', async () => {
    const h = harness();
    h.hooks.loseResponse = true;
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.writes.filter((w) => w.merchant_cash_paid_at)).toHaveLength(1);
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up', 'out_for_delivery']);
    expect(h.db.current_status).toBe('out_for_delivery');
    expect(h.db.merchant_cash_paid_by_user_id).toBe('user-agent-1');
  });

  it('recovers from a transient failure before the write', async () => {
    const h = harness();
    h.hooks.failBefore = true;
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up', 'out_for_delivery']);
    expect(h.history).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['another assigned agent', { assigned_agent_id: 'agent-2' }],
    [
      'a different paying agent',
      {
        merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
        merchant_cash_paid_by_user_id: 'other-user',
      },
    ],
    ['a cancelled order', { current_status: 'cancelled' }],
    ['a failed order', { current_status: 'failed' }],
  ])('refuses pickup for %s', async (_label, change) => {
    const h = harness(change);
    await expect(h.pickup()).rejects.toBeDefined();
    expect(h.writes).toHaveLength(0);
  });

  it('refuses non-internal agents and unauthorized replays', async () => {
    const h = harness();
    h.user.agent.is_internal = false;
    await expect(h.pickup()).rejects.toBeDefined();
    expect(h.writes).toHaveLength(0);
    h.user.agent.is_internal = true;
    await h.pickup();
    h.db.assigned_agent_id = 'agent-2';
    await expect(h.pickup()).rejects.toBeDefined();
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up', 'out_for_delivery']);
  });

  it('locks the order to the paying agent and reimburses that agent if delivery fails', async () => {
    const h = harness();
    await h.pickup();
    await expect(h.service.dropOrder({ orderId: h.db.id })).rejects.toMatchObject({
      response: 'Order is not in assigned_to_agent status',
    });
    expect(h.db.assigned_agent_id).toBe('agent-int-1');
    h.db.current_status = 'out_for_delivery';
    await expect(
      h.service.failDelivery({ orderId: h.db.id, failure_reason_id: 'reason-1' } as any)
    ).resolves.toMatchObject({ success: true });
    expect((h.service as any).agentCashReimbursementsService.requestForFailedOrder).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: 'agent-int-1', merchantCashPaid: 5000 })
    );
  });

  it('keeps batch pickup from recording cash without showing each amount', async () => {
    const h = harness();
    const res = await h.service.pickUpOrderBatch({ orderIds: [h.db.id] });
    expect(res.results[0]).toMatchObject({
      success: false,
      code: 'MERCHANT_CASH_PAYMENT_REQUIRED',
    });
    expect(h.writes).toHaveLength(0);
    await h.service.confirmMerchantCashPaidByAgent(h.db.id);
    const second = await h.service.pickUpOrderBatch({ orderIds: [h.db.id] });
    expect(second.results[0].success).toBe(true);
    expect(h.db.current_status).toBe('out_for_delivery');
  });

  it('does not record merchant cash for other payment methods', async () => {
    const h = harness({ payment_method: 'mobile_money' });
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.db.current_status).toBe('out_for_delivery');
    expect(h.db.merchant_cash_paid_at).toBeNull();
    expect(h.mutations).toHaveLength(0);
  });

})

describe('Pickup continues straight to out for delivery', () => {
  const statuses = (h: ReturnType<typeof harness>) =>
    h.history.mock.calls.map((c: any[]) => c[1]);

  it('records picked_up then out_for_delivery, with one status event', async () => {
    const h = harness({ payment_method: 'mobile_money', payment_timing: 'pay_now' });
    const res = await h.pickup();
    expect(res).toMatchObject({ success: true, order: { current_status: 'out_for_delivery' } });
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up', 'out_for_delivery']);
    expect(statuses(h)).toEqual(['picked_up', 'out_for_delivery']);
    expect(h.queue.sendOrderStatusUpdatedMessage.mock.calls.map((c: any[]) => [c[1], c[2]])).toEqual([
      ['picked_up', 'out_for_delivery'],
    ]);
    expect((h.service as any).orderPickupMonitorService.markRecovered).toHaveBeenCalledWith(h.db.id);
    expect(h.bump).toHaveBeenCalledTimes(1);
  });

  it('leaves store pickup orders in picked_up', async () => {
    const h = harness({ payment_method: 'mobile_money', fulfillment_method: 'pickup' });
    await expect(h.pickup()).resolves.toMatchObject({
      success: true,
      order: { current_status: 'picked_up' },
    });
    expect(h.writes.map((w) => w.current_status)).toEqual(['picked_up']);
    expect(h.queue.sendOrderStatusUpdatedMessage).toHaveBeenCalledWith(
      h.db.id,
      'assigned_to_agent',
      'picked_up',
      'user-agent-1'
    );
  });

  it('moves an order left in picked_up on to out_for_delivery when pickup is repeated', async () => {
    const h = harness({
      current_status: 'picked_up',
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
      merchant_cash_paid_by_user_id: 'user-agent-1',
      merchant_cash_amount: 5000,
    });
    await expect(h.pickup()).resolves.toMatchObject({
      success: true,
      order: { current_status: 'out_for_delivery' },
    });
    expect(h.writes.map((w) => w.current_status)).toEqual(['out_for_delivery']);
    expect(statuses(h)).toEqual(['out_for_delivery']);
    expect(h.bump).not.toHaveBeenCalled();
  });

  it.each(['out_for_delivery', 'in_transit'])(
    'returns success without writes when pickup is repeated on a %s order',
    async (status) => {
      const h = harness({
        current_status: status,
        merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
        merchant_cash_paid_by_user_id: 'user-agent-1',
      });
      await expect(h.pickup()).resolves.toMatchObject({ success: true });
      expect(h.writes).toHaveLength(0);
      expect(h.history).not.toHaveBeenCalled();
      expect(h.queue.sendOrderStatusUpdatedMessage).not.toHaveBeenCalled();
    }
  );

  it('still refuses a repeated pickup by another agent', async () => {
    const h = harness({ current_status: 'out_for_delivery', assigned_agent_id: 'agent-2' });
    await expect(h.pickup()).rejects.toBeDefined();
    expect(h.writes).toHaveLength(0);
  });

  it('keeps the order picked_up when the follow-up step fails, and older out_for_delivery finishes it', async () => {
    const h = harness();
    const real = h.status.updateOrderStatus.bind(h.status);
    jest
      .spyOn(h.status, 'updateOrderStatus')
      .mockImplementation(async (id: string, status: string, options?: any) => {
        if (status === 'out_for_delivery') throw new Error('database unavailable');
        return real(id, status, options);
      });
    await expect(h.pickup()).resolves.toMatchObject({
      success: true,
      order: { current_status: 'picked_up' },
    });
    expect(h.db.current_status).toBe('picked_up');
    expect(statuses(h)).toEqual(['assigned_to_agent', 'picked_up']);
    (h.status.updateOrderStatus as jest.Mock).mockRestore();
    await expect(h.service.outForDelivery({ orderId: h.db.id })).resolves.toMatchObject({
      success: true,
    });
    expect(h.db.current_status).toBe('out_for_delivery');
  });

  it('lets older app builds call out_for_delivery and start_transit after pickup without new writes', async () => {
    const h = harness();
    await h.pickup();
    const writes = h.writes.length;
    const events = h.queue.sendOrderStatusUpdatedMessage.mock.calls.length;
    await expect(h.service.outForDelivery({ orderId: h.db.id })).resolves.toMatchObject({
      success: true,
      order: { current_status: 'out_for_delivery' },
    });
    await expect(h.service.startTransit({ orderId: h.db.id })).resolves.toMatchObject({
      success: true,
      order: { current_status: 'out_for_delivery' },
    });
    await expect(h.pickup()).resolves.toMatchObject({ success: true });
    expect(h.writes).toHaveLength(writes);
    expect(h.queue.sendOrderStatusUpdatedMessage).toHaveBeenCalledTimes(events);
    expect(statuses(h)).toEqual(['assigned_to_agent', 'picked_up', 'out_for_delivery']);
  });

  it('refuses older-app out_for_delivery from another agent', async () => {
    const h = harness();
    await h.pickup();
    h.db.assigned_agent_id = 'agent-2';
    await expect(h.service.outForDelivery({ orderId: h.db.id })).rejects.toBeDefined();
    await expect(h.service.startTransit({ orderId: h.db.id })).rejects.toBeDefined();
  });
});
