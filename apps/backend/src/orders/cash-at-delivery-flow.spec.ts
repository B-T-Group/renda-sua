import { HttpException } from '@nestjs/common';
import { OrdersService } from './orders.service';
import {
  CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED,
  CASH_AT_DELIVERY_PAYMENT_METHOD,
} from './cash-at-delivery.util';

describe('Cash at Delivery flow (OrdersService)', () => {
  const baseOrder = {
    id: 'order-cod-1',
    order_number: 'RS-COD-001',
    payment_method: CASH_AT_DELIVERY_PAYMENT_METHOD,
    payment_source: 'cash',
    payment_timing: 'pay_at_delivery',
    payment_status: 'pending',
    currency: 'XAF',
    current_status: 'assigned_to_agent',
    assigned_agent_id: 'agent-int-1',
    verified_agent_delivery: true,
    business_id: 'biz-1',
    business_location_id: 'loc-1',
    client_id: 'client-1',
    client: { user_id: 'user-client-1' },
    business: { user_id: 'user-biz-1' },
    subtotal: 10700,
    commission_amount: 700,
    business_net_total: 10000,
    merchant_cash_amount: 10000,
    service_fee: 300,
    base_delivery_fee: 1000,
    per_km_delivery_fee: 500,
    tax_amount: 0,
    item_tax_amount: 0,
    total_amount: 12500,
    order_items: [],
  };

  function makeHarness(overrides: {
    order?: any;
    user?: any;
  } = {}) {
    const order = { ...baseOrder, ...(overrides.order ?? {}) };
    const user = overrides.user ?? {
      id: 'user-agent-1',
      user_type_id: 'agent',
      active_persona: 'agent',
      agent: { id: 'agent-int-1', is_internal: true, is_verified: true },
    };
    const hasuraUserService = {
      getUser: jest.fn().mockResolvedValue(user),
    };
    const hasuraSystemService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({ update_orders: { affected_rows: 1 } }),
    };
    const commissionsService = {
      calculateCommissions: jest.fn().mockResolvedValue({
        baseDeliveryFee: { agent: 800, partner: 0, rendasua: 200 },
        perKmDeliveryFee: { agent: 400, partner: 0, rendasua: 100 },
        itemCommission: { rendasua: 700, partner: 0 },
        orderSubtotal: { business: 10000 },
      }),
    };
    const agentCashLedgerService = {
      recordDeliveryOwed: jest.fn().mockResolvedValue({ inserted: true, entryId: 'led-1' }),
      recordRefusalReimbursement: jest.fn().mockResolvedValue({ inserted: true, entryId: 'led-ref-1' }),
      assertAgentUnderOwedLimit: jest.fn().mockResolvedValue(undefined),
    };
    const cashAtPickupService = {
      recordNoShowStrike: jest.fn().mockResolvedValue({ strikeId: 's-1', strikes90d: 1, penalty: 'warning', cooldownUntil: null }),
    };
    const orderStatusService = {
      updateOrderStatus: jest.fn().mockResolvedValue({ ...order, current_status: 'failed' }),
    };
    const pdfService = { generateReceipt: jest.fn().mockResolvedValue(undefined) };

    const service = Object.create(OrdersService.prototype) as OrdersService;
    Object.assign(service as any, {
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
      hasuraUserService,
      hasuraSystemService,
      commissionsService,
      agentCashLedgerService,
      cashAtPickupService,
      orderStatusService,
      pdfService,
      requireActivePersona: jest.fn(),
      requireAgentRecord: jest.fn().mockReturnValue(user.agent),
      getOrderDetails: jest.fn().mockResolvedValue(order),
      createStatusHistoryEntry: jest.fn().mockResolvedValue(undefined),
      updateOrderStatusWithSingleRetry: jest.fn().mockResolvedValue({ ...order, current_status: 'complete' }),
      updateInventoryOnCompletion: jest.fn().mockResolvedValue(undefined),
      getOrCreateOrderHold: jest.fn(),
    });

    return {
      service,
      order,
      hasuraSystemService,
      agentCashLedgerService,
      cashAtPickupService,
    };
  }

  it('rejects non-internal agent trying to confirm merchant cash paid', async () => {
    const { service } = makeHarness({
      user: {
        id: 'user-ext',
        active_persona: 'agent',
        agent: { id: 'agent-ext', is_internal: false, is_verified: true },
      },
    });
    await expect(service.confirmMerchantCashPaidByAgent('order-cod-1')).rejects.toBeInstanceOf(
      HttpException
    );
  });

  it('stamps merchant_cash_paid_at for assigned internal agent and is idempotent', async () => {
    const { service, hasuraSystemService } = makeHarness();
    const res = await service.confirmMerchantCashPaidByAgent('order-cod-1');
    expect(res.success).toBe(true);
    expect(res.already_confirmed).toBe(false);
    expect(res.merchant_cash_amount).toBe(10000);
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledTimes(1);

    const { service: svc2, hasuraSystemService: sys2 } = makeHarness({
      order: { merchant_cash_paid_at: '2026-12-31T15:00:00Z' },
    });
    const res2 = await svc2.confirmMerchantCashPaidByAgent('order-cod-1');
    expect(res2.already_confirmed).toBe(true);
    expect(sys2.executeMutation).not.toHaveBeenCalled();
  });

  it('collects cash, completes delivery, records exact 1300 XAF owed, and skips wallet payouts', async () => {
    const { service, agentCashLedgerService } = makeHarness({
      order: { current_status: 'out_for_delivery', merchant_cash_paid_at: '2026-12-31T15:00:00Z' },
    });
    const res = await service.collectClientCashAndCompleteDelivery('order-cod-1');
    expect(res.success).toBe(true);
    expect(res.breakdown.clientCashCollected).toBe(12500);
    expect(res.breakdown.merchantCashPaid).toBe(10000);
    expect(res.breakdown.agentDeliveryPay).toBe(1200);
    expect(res.breakdown.rendasuaOwed).toBe(1300);
    expect(agentCashLedgerService.recordDeliveryOwed).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: 'agent-int-1',
        orderId: 'order-cod-1',
        breakdown: expect.objectContaining({ rendasuaOwed: 1300 }),
      })
    );
  });

  it('types $allowed as [order_status!]! for current_status._in on collect-and-complete', async () => {
    const { service, hasuraSystemService } = makeHarness({
      order: { current_status: 'out_for_delivery', merchant_cash_paid_at: '2026-12-31T15:00:00Z' },
    });
    await service.collectClientCashAndCompleteDelivery('order-cod-1');
    const [mutation, variables] = hasuraSystemService.executeMutation.mock
      .calls[0] as unknown as [string, { allowed: string[] }];
    expect(mutation).toContain('$allowed: [order_status!]!');
    expect(mutation).not.toContain('$allowed: [String!]!');
    expect(mutation).toContain('current_status: { _in: $allowed }');
    expect(variables.allowed).toEqual(['out_for_delivery', 'awaiting_client_confirmation']);
  });

  it('short-circuits processOrderPayment and processOrderDeliveryPayment so no double payout happens', async () => {
    const { service } = makeHarness();
    expect(await service.processOrderPayment('order-cod-1')).toBe('settled');
    expect(await service.processOrderDeliveryPayment('order-cod-1')).toBe('settled');
    expect((service as any).getOrCreateOrderHold).not.toHaveBeenCalled();
  });

  it('blocks initiatePayAtDeliveryPayment for cash_at_delivery orders', async () => {
    const { service } = makeHarness({ order: { current_status: 'out_for_delivery' } });
    try {
      await service.initiatePayAtDeliveryPayment('order-cod-1');
      fail('Expected HttpException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getResponse()?.error).toBe(CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED);
    }
  });

  it('covers refusal on failDelivery by crediting agent -10000 XAF and recording buyer no-show strike', async () => {
    const { service, hasuraSystemService, agentCashLedgerService, cashAtPickupService } =
      makeHarness({
        order: {
          current_status: 'out_for_delivery',
          merchant_cash_paid_at: '2026-12-31T15:00:00Z',
        },
      });
    hasuraSystemService.executeQuery.mockResolvedValueOnce({
      delivery_failure_reasons_by_pk: { id: 'reason-1', is_active: true },
    });
    const res = await service.failDelivery({
      orderId: 'order-cod-1',
      failure_reason_id: 'reason-1',
      notes: 'Client refused at door',
    } as any);

    expect(res.success).toBe(true);
    expect(agentCashLedgerService.recordRefusalReimbursement).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: 'agent-int-1',
        orderId: 'order-cod-1',
        currency: 'XAF',
        merchantCashPaid: 10000,
      })
    );
    expect(cashAtPickupService.recordNoShowStrike).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-cod-1',
        userId: 'user-client-1',
        clientId: 'client-1',
      })
    );
  });
});
