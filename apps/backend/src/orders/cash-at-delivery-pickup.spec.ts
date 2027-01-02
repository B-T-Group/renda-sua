import { HttpException } from '@nestjs/common';
import { withCashAtDeliveryErrorCode } from '../common/filters/cash-at-delivery-error-code';
import { OrdersService } from './orders.service';
import {
  CASH_AT_DELIVERY_PAYMENT_METHOD,
} from './cash-at-delivery.util';

describe('Cash at Delivery pickup through the real order loader', () => {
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
      cashAtPickupService,
    };
  }

  // Uses the real getOrderDetails and returns only fields the GraphQL query selects.
  function storedHarness(overrides: Record<string, any> = {}) {
    const h = makeHarness({ order: overrides });
    const db: Record<string, any> = { ...h.order };
    Object.assign(h.service as any, {
      getOrderDetails: (OrdersService.prototype as any).getOrderDetails,
      assertNotCarrierShipping: jest.fn(),
      captureStripeAuthorizedOrderIfNeeded: jest.fn(),
      processOrderPayment: jest.fn(),
      orderPickupMonitorService: { markRecovered: jest.fn() },
      bumpAgentPickupCompleted: jest.fn(),
      updateOrderStatusWithSingleRetry: jest.fn(async (_id: string, status: string) => {
        db.current_status = status;
        return { ...db };
      }),
      orderStatusService: {
        updateOrderStatus: jest.fn(async (_id: string, status: string) => {
          db.current_status = status;
          return { ...db };
        }),
      },
    });
    h.hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
      if (!String(query).includes('query GetOrder(')) {
        return { delivery_failure_reasons_by_pk: { id: 'reason-1', is_active: true } };
      }
      const selected: Record<string, any> = {};
      for (const line of String(query).split('\n')) {
        const m = /^ {10}(?:(\w+): )?(\w+)(?:\s*\{.*)?\s*$/.exec(line);
        if (!m) continue;
        const key = m[1] || m[2];
        if (m[2] in db) selected[key] = db[m[2]];
      }
      return { orders_by_pk: selected };
    });
    return { ...h, db };
  }

  it('allows pickup when the agent confirmed paying, even if the merchant has not confirmed receipt', async () => {
    const { service, db } = storedHarness({
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
      merchant_cash_received_at: null,
    });
    const res = await service.pickUpOrder({ orderId: 'order-cod-1' } as any);
    expect(res.success).toBe(true);
    expect(db.current_status).toBe('out_for_delivery');
  });

  it('allows pickup after the agent confirms, and repeated confirmation stays idempotent', async () => {
    const { service, db, hasuraSystemService } = storedHarness({ merchant_cash_paid_at: null });
    hasuraSystemService.executeMutation.mockImplementation(async (_q: string, vars: any) => {
      db.merchant_cash_paid_at = vars.at;
      return { update_orders: { affected_rows: 1 } };
    });
    const first = await service.confirmMerchantCashPaidByAgent('order-cod-1');
    const second = await service.confirmMerchantCashPaidByAgent('order-cod-1');
    expect(first.already_confirmed).toBe(false);
    expect(second.already_confirmed).toBe(true);
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledTimes(1);
    await expect(service.pickUpOrder({ orderId: 'order-cod-1' } as any)).resolves.toMatchObject({
      success: true,
    });
  });

  it('refuses drop after the merchant was paid in cash', async () => {
    const { service, hasuraSystemService } = storedHarness({
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
    });
    await expect(service.dropOrder({ orderId: 'order-cod-1' } as any)).rejects.toMatchObject({
      response: { error: 'CASH_AT_DELIVERY_MERCHANT_CASH_PAID' },
    });
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('refuses pickup when a different agent already paid the merchant', async () => {
    const { service } = storedHarness({
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
      merchant_cash_paid_by_user_id: 'other-agent-user',
    });
    await expect(service.pickUpOrder({ orderId: 'order-cod-1' } as any)).rejects.toMatchObject({
      response: { error: 'CASH_AT_DELIVERY_DIFFERENT_PAYING_AGENT' },
    });
  });

  it('retries refusal reimbursement when failDelivery is repeated after a failed cash order', async () => {
    const { service, agentCashLedgerService } = storedHarness({
      current_status: 'failed',
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
    });
    const res = await service.failDelivery({
      orderId: 'order-cod-1',
      failure_reason_id: 'reason-1',
    } as any);
    expect(res.success).toBe(true);
    expect((service as any).agentCashReimbursementsService.requestForFailedOrder).toHaveBeenCalledWith(
      expect.objectContaining({ merchantCashPaid: 10000 })
    );
  });

  it('picks up in one step when the merchant already confirmed receiving cash', async () => {
    const { service, db } = storedHarness({
      merchant_cash_paid_at: null,
      merchant_cash_received_at: '2027-01-01T03:10:16.556Z',
    });
    await expect(service.pickUpOrder({ orderId: 'order-cod-1' })).resolves.toMatchObject({
      success: true,
    });
    expect(db.current_status).toBe('out_for_delivery');
    expect((service as any).orderStatusService.updateOrderStatus).toHaveBeenCalledWith(
      'order-cod-1',
      'picked_up',
      expect.objectContaining({
        cashDeliveryPickup: expect.objectContaining({
          agentId: 'agent-int-1',
          userId: 'user-agent-1',
          amount: 10000,
        }),
      })
    );
  });

  it('records the stored commission and service fee in the delivery ledger breakdown', async () => {
    const { service, agentCashLedgerService } = storedHarness({
      current_status: 'out_for_delivery',
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
    });
    const res: any = await service.collectClientCashAndCompleteDelivery('order-cod-1');
    expect(res.breakdown.rendasuaCommission).toBe(700);
    expect(res.breakdown.rendasuaServiceFee).toBe(300);
    expect(res.breakdown.rendasuaOwed).toBe(1300);
    expect(agentCashLedgerService.recordDeliveryOwed).toHaveBeenCalled();
  });

  it('reimburses the agent when a paid cash delivery fails', async () => {
    const { service, agentCashLedgerService, hasuraSystemService } = storedHarness({
      current_status: 'out_for_delivery',
      merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
    });
    hasuraSystemService.executeMutation.mockResolvedValue({
      insert_failed_deliveries_one: { id: 'f1' },
      update_orders: { affected_rows: 1 },
    });
    await service.failDelivery({
      orderId: 'order-cod-1',
      failure_reason_id: 'reason-1',
      notes: 'Client refused at door',
    } as any);
    expect((service as any).agentCashReimbursementsService.requestForFailedOrder).toHaveBeenCalledWith(
      expect.objectContaining({ merchantCashPaid: 10000 })
    );
  });

  it('does not change the loaded fields of non-cash orders', async () => {
    const { service } = storedHarness({ payment_method: 'mobile_money' });
    const order: any = await (service as any).getOrderDetails('order-cod-1');
    expect(order.id).toBe('order-cod-1');
    expect(order).not.toHaveProperty('commission_amount');
    expect(order).not.toHaveProperty('cash_delivery_commission_amount');
  });

  it('adds stable codes to uncoded Cash at Delivery errors without changing existing codes', () => {
    expect(
      withCashAtDeliveryErrorCode({ message: 'Only internal delivery agents can pick up Cash at Delivery orders' })
    ).toEqual({
      message: 'Only internal delivery agents can pick up Cash at Delivery orders',
      code: 'CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED',
    });
    expect(
      withCashAtDeliveryErrorCode({ message: 'Cannot collect cash and complete delivery in picked_up status' })
    ).toMatchObject({ code: 'CASH_AT_DELIVERY_INVALID_STATUS' });
    expect(
      withCashAtDeliveryErrorCode({ message: 'Reimbursement amount (20) exceeds reimbursement due (10 XAF)' })
    ).toMatchObject({ code: 'CASH_REIMBURSEMENT_EXCEEDS_DUE' });
    const coded = { error: 'MERCHANT_CASH_PAYMENT_REQUIRED', message: 'Confirm' };
    expect(withCashAtDeliveryErrorCode(coded)).toBe(coded);
    const other = { message: 'Order not found' };
    expect(withCashAtDeliveryErrorCode(other)).toBe(other);
  });
  it('includes the error code in failed batch pickup results', async () => {
    const h = storedHarness({ merchant_cash_paid_at: null });
    const res = await h.service.pickUpOrderBatch({ orderIds: ['order-cod-1'] } as any);
    expect(res.results[0]).toMatchObject({
      orderId: 'order-cod-1',
      success: false,
      code: 'MERCHANT_CASH_PAYMENT_REQUIRED',
    });
  });

});
