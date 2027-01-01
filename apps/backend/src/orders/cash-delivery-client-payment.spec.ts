import { readFileSync } from 'fs';
import { resolve } from 'path';
import { OrdersService } from './orders.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { OrderPaymentCallbackHandler } from './order-payment-callback.handler';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { DepositCalculationService } from './deposit-calculation.service';

const ORDER = '11111111-1111-4111-8111-111111111111';
const TX = '22222222-2222-4222-8222-222222222222';

function harness(
  options: { active?: string[]; country?: string; stripe?: string[] } = {}
) {
  const country = options.country ?? 'CM';
  const order: any = {
    id: ORDER,
    order_number: '30141783',
    payment_method: 'cash_at_delivery',
    payment_source: 'cash',
    payment_timing: 'pay_at_delivery',
    payment_status: 'pending',
    currency: 'XAF',
    current_status: 'out_for_delivery',
    assigned_agent_id: 'agent-1',
    assigned_agent: { user_id: 'agent-user', is_verified: true },
    business_id: 'biz-1',
    business: { user_id: 'merchant-user' },
    business_location: { id: 'loc-1', address: { country } },
    client_id: 'client-1',
    client: {
      user_id: 'client-user',
      user: { email: 'client@example.test', phone_number: '+237670000000' },
    },
    subtotal: 5350,
    commission_amount: 350,
    business_net_total: 5000,
    merchant_cash_amount: 5000,
    merchant_cash_paid_at: '2026-12-31T23:10:00Z',
    merchant_cash_paid_by_user_id: 'agent-user',
    service_fee: 100,
    base_delivery_fee: 500,
    per_km_delivery_fee: 0,
    tax_amount: 0,
    item_tax_amount: 0,
    total_amount: 5950,
    order_items: [],
    delivery_confirmation_method: null,
  };
  const user: any = {
    id: 'agent-user',
    active_persona: 'agent',
    agent: { id: 'agent-1', is_internal: true },
  };
  const ledger: any[] = [];
  const transactions: any[] = [];
  const wallets: any[] = [];
  const credited = new Set<string>();

  const addLedger = (o: any) => {
    if (ledger.some((l) => l.idempotency_key === o.idempotency_key))
      return null;
    const row = { id: 'ledger-' + (ledger.length + 1), ...o };
    ledger.push(row);
    return { id: row.id };
  };

  const hasura: any = {
    getAccount: jest.fn(async (uid: string) => ({
      id:
        uid === 'hq-user'
          ? 'hq-account'
          : uid === 'merchant-user'
          ? 'merchant-account'
          : 'client-account',
    })),
    executeQuery: jest.fn(async (query: string, vars: any) => {
      if (query.includes('ActiveMobileMoneyForCountry')) {
        return {
          supported_payment_systems:
            vars.country === country
              ? (options.active ?? ['freemopay']).map((name) => ({ name }))
              : [],
        };
      }
      if (query.includes('CashDeliveryReceivedMobilePayments')) {
        return {
          mobile_payment_transactions: transactions.filter((t) =>
            ['processing', 'success'].includes(t.status)
          ),
        };
      }
      throw new Error('Unexpected query: ' + query);
    }),
    executeMutation: jest.fn(async (query: string, vars: any) => {
      if (query.includes('StampCashAtDeliveryCollected')) {
        if (transactions.some((t) => credited.has(t.id))) {
          throw new Error('CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED');
        }
        if (
          !['out_for_delivery', 'awaiting_client_confirmation'].includes(
            order.current_status
          )
        ) {
          return { update_orders: { affected_rows: 0 } };
        }
        Object.assign(order, {
          current_status: 'complete',
          payment_status: 'paid',
          cash_collected_at: vars.at,
          delivery_confirmation_method: 'agent_cash_delivery',
        });
        return { update_orders: { affected_rows: 1 } };
      }
      if (query.includes('InsertAgentCashLedgerEntry')) {
        return { insert_agent_cash_ledger_one: addLedger(vars.object) };
      }
      if (query.includes('CompleteCashDeliveryWithMomo')) {
        // The real function is atomic in PostgreSQL; this models its contract.
        const a = vars.args;
        const t = transactions.find((x) => x.id === a.transaction_id);
        if (!t || !credited.has(t.id))
          throw new Error('cash_delivery_momo_payment_not_credited');
        let memo = 'duplicate';
        if (
          order.delivery_confirmation_method === 'agent_momo_delivery' &&
          order.winningTx === t.id
        ) {
          memo = 'replay';
        } else if (
          order.current_status === 'out_for_delivery' &&
          order.payment_status !== 'paid'
        ) {
          if (Number(t.amount) !== order.total_amount)
            throw new Error('cash_delivery_momo_amount_mismatch');
          Object.assign(order, {
            current_status: 'complete',
            payment_status: 'paid',
            payment_source: 'mobile_payment',
            delivery_confirmation_method: 'agent_momo_delivery',
            winningTx: t.id,
          });
          wallets.push({ account: 'client-account', amount: -t.amount });
          wallets.push({ account: a.hq_account_id, amount: t.amount });
          addLedger({
            agent_id: a.agent_id,
            order_id: a.order_id,
            entry_type: 'mobile_payment_credit',
            amount: -(a.merchant_cash_paid + a.agent_delivery_pay),
            merchant_cash_paid: a.merchant_cash_paid,
            agent_delivery_pay: a.agent_delivery_pay,
            client_cash_collected: 0,
            idempotency_key: 'cash_delivery_momo:' + a.order_id,
          });
          memo = 'completed';
        }
        return { complete_cash_delivery_with_momo: [{ memo }] };
      }
      throw new Error('Unexpected mutation: ' + query);
    }),
  };

  const logger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  const routing = new PaymentRoutingService(hasura, {
    get: jest.fn(() => ({ enabledCountries: options.stripe ?? [] })),
  } as any);
  const commissions = {
    calculateCommissions: jest.fn(async () => ({
      baseDeliveryFee: { agent: 400 },
      perKmDeliveryFee: { agent: 0 },
    })),
    getRendasuaHQUser: jest.fn(async () => ({ id: 'hq-user' })),
    distributeItemCommissions: jest.fn(),
    distributeDeliveryCommissions: jest.fn(),
  };
  const mobileDb = {
    getPendingOrderPaymentTransactionByOrderNumber: jest.fn(
      async () =>
        [...transactions]
          .reverse()
          .find((t) => ['pending', 'processing'].includes(t.status)) ?? null
    ),
    createTransaction: jest.fn(async (data: any) => {
      const t = {
        ...data,
        id:
          transactions.length === 0
            ? TX
            : '33333333-3333-4333-8333-' +
              String(transactions.length).padStart(12, '0'),
        status: 'pending',
      };
      transactions.push(t);
      return t;
    }),
    updateTransaction: jest.fn(async (id: string, data: any) => {
      Object.assign(
        transactions.find((t) => t.id === id),
        data
      );
    }),
  };
  const mobile = {
    getProviderForCountry: jest.fn(async () => 'freemopay'),
    validatePaymentRequest: jest.fn(async () => null),
    initiatePayment: jest.fn(async () => ({
      success: true,
      transactionId: 'provider-1',
    })),
  };
  const jobs = { onOrderPaymentFailed: jest.fn() };
  const accountsService = { registerTransaction: jest.fn() };
  const service: any = Object.create(OrdersService.prototype);
  Object.assign(service, {
    logger,
    hasuraUserService: { getUser: jest.fn(async () => user) },
    hasuraSystemService: hasura,
    commissionsService: commissions,
    agentCashLedgerService: new AgentCashLedgerService(hasura),
    paymentRoutingService: routing,
    depositCalculationService: Object.create(
      DepositCalculationService.prototype
    ),
    mobilePaymentsDatabaseService: mobileDb,
    mobilePaymentsService: mobile,
    accountsService,
    orderSystemJobsService: jobs,
    pdfService: { generateReceipt: jest.fn(async () => undefined) },
    requireActivePersona: jest.fn(),
    getOrderDetails: jest.fn(async () => ({ ...order })),
    requireOrderDetailsByNumber: jest.fn(async () => ({ ...order })),
    getOrderForProcessingByNumber: jest.fn(async () => ({ ...order })),
    createStatusHistoryEntry: jest.fn(async () => undefined),
    updateInventoryOnCompletion: jest.fn(async () => undefined),
    getOrCreateOrderHold: jest.fn(),
    emitOrderPaid: jest.fn(),
    cancelNewerPendingOrderTxs: jest.fn(async () => undefined),
    notificationsService: {
      sendDuplicatePaymentCreditedPush: jest.fn(async () => undefined),
    },
  });
  const handler = new OrderPaymentCallbackHandler(service);
  const credit = (t: any) => {
    if (!credited.has(t.id)) {
      credited.add(t.id);
      wallets.push({ account: 'client-account', amount: t.amount });
    }
  };
  const succeed = async (index = transactions.length - 1) => {
    const t = transactions[index];
    t.status = 'success';
    credit(t);
    await handler.onPaymentSuccess(t);
  };
  const merchantPayouts = () =>
    wallets.filter((w) => w.account === 'merchant-account').length +
    commissions.distributeItemCommissions.mock.calls.length +
    accountsService.registerTransaction.mock.calls.length;
  return {
    service,
    order,
    user,
    ledger,
    transactions,
    wallets,
    handler,
    succeed,
    credit,
    merchantPayouts,
    mobile,
    mobileDb,
    jobs,
    routing,
    commissions,
  };
}

describe('Client-initiated Cash at Delivery Mobile Money', () => {
  function setup(options: { active?: string[] } = {}) {
    const h = harness(options);
    h.order.current_status = 'picked_up';
    const customer = () => {
      h.user.id = 'client-user';
      h.user.active_persona = 'client';
      delete h.user.agent;
    };
    const agentMode = () => {
      h.user.id = 'agent-user';
      h.user.active_persona = 'agent';
      h.user.agent = { id: 'agent-1', is_internal: true };
    };
    h.service.requireActivePersona.mockImplementation(
      (u: any, persona: string) => {
        if (u.active_persona !== persona) throw new Error('Forbidden persona');
      }
    );
    const query =
      h.service.hasuraSystemService.executeQuery.getMockImplementation();
    h.service.hasuraSystemService.executeQuery.mockImplementation(
      async (q: string, v: any) => {
        if (
          q.includes('CashDeliveryAssignedAgent') ||
          q.includes('CashDeliveryClientAgent')
        ) {
          return {
            agents_by_pk: {
              id: 'agent-1',
              user_id: 'agent-user',
              is_internal: internal,
            },
          };
        }
        if (q.includes('CashDeliveryRecentPaymentAttempts')) {
          return {
            recent: [...h.transactions].reverse(),
            replay: h.transactions.filter((t) => t.idempotency_key === v.key),
          };
        }
        if (q.includes('CashDeliveryPendingMobilePayment')) {
          return {
            mobile_payment_transactions: h.transactions.filter((t) =>
              ['pending', 'processing'].includes(t.status)
            ),
          };
        }
        return query(q, v);
      }
    );
    let internal = true;
    const create = h.mobileDb.createTransaction.getMockImplementation()!;
    h.mobileDb.createTransaction.mockImplementation(async (data: any) => {
      if (h.transactions.some((t) => t.status === 'pending')) {
        throw new Error('Uniqueness violation. duplicate key');
      }
      const t = await create(data);
      t.created_at = new Date().toISOString();
      return t;
    });
    customer();
    return {
      ...h,
      customer,
      agentMode,
      setInternal: (v: boolean) => {
        internal = v;
      },
    };
  }

  beforeEach(() =>
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  );
  afterEach(() => jest.restoreAllMocks());

  it.each(['picked_up', 'in_transit', 'out_for_delivery'])(
    'sends the doorstep request and settles only on success from %s',
    async (status) => {
      const h = setup();
      h.order.current_status = status;
      const res = await h.service.initiateClientCashDeliveryPayment(ORDER, {
        idempotencyKey: 'tap-1',
      });
      expect(res).toMatchObject({ success: true, result: 'sent' });
      expect(h.transactions).toHaveLength(1);
      expect(h.transactions[0]).toMatchObject({
        amount: 5950,
        description: 'order 30141783 (pay at delivery)',
        account_id: 'client-account',
        customer_phone: '+237670000000',
        idempotency_key: 'cash-delivery-client:tap-1',
      });
      expect(h.order.current_status).toBe(status);
      expect(h.order.payment_status).toBe('pending');
      expect(h.ledger).toHaveLength(0);

      h.order.current_status = 'out_for_delivery';
      await h.succeed();
      expect(h.order.current_status).toBe('complete');
      expect(h.ledger).toHaveLength(1);
      expect(h.ledger[0]).toMatchObject({
        agent_id: 'agent-1',
        entry_type: 'mobile_payment_credit',
        amount: -5400,
      });
      expect(h.merchantPayouts()).toBe(0);
      await expect(
        h.service.initiateClientCashDeliveryPayment(ORDER)
      ).resolves.toMatchObject({
        result: 'paid',
      });
      expect(h.mobile.initiatePayment).toHaveBeenCalledTimes(1);
    }
  );

  it('reuses a pending request from either the agent or the client', async () => {
    const h = setup();
    h.order.current_status = 'out_for_delivery';
    h.agentMode();
    await h.service.initiatePayAtDeliveryPayment(ORDER);
    h.customer();
    const res = await h.service.initiateClientCashDeliveryPayment(ORDER, {
      idempotencyKey: 'tap-2',
    });
    expect(res.result).toBe('already_pending');
    expect(h.transactions).toHaveLength(1);
    expect(h.mobile.initiatePayment).toHaveBeenCalledTimes(1);

    const c = setup();
    await c.service.initiateClientCashDeliveryPayment(ORDER);
    await expect(
      c.service.cashDeliveryPendingPayment(c.order)
    ).resolves.toEqual({
      cash_delivery_pending_mobile_payment: expect.objectContaining({
        initiated_by: 'client',
        status: 'pending',
      }),
    });
    c.order.current_status = 'out_for_delivery';
    c.agentMode();
    await c.service.initiatePayAtDeliveryPayment(ORDER);
    expect(c.mobile.initiatePayment).toHaveBeenCalledTimes(1);

    // Cash fallback remains available while the request is pending.
    await c.service.collectClientCashAndCompleteDelivery(ORDER);
    expect(c.order.current_status).toBe('complete');
    expect(c.order.delivery_confirmation_method).toBe('agent_cash_delivery');
  });

  it('sends only one provider request when the client and agent start together', async () => {
    const h = setup();
    h.order.current_status = 'out_for_delivery';
    let waiting = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    h.mobile.validatePaymentRequest.mockImplementation(async () => {
      waiting++;
      if (waiting === 2) release();
      await gate;
      return null;
    });
    const clientUser = { ...h.user };
    h.agentMode();
    const agentUser = { ...h.user };
    h.service.hasuraUserService.getUser
      .mockResolvedValueOnce(clientUser)
      .mockResolvedValueOnce(agentUser);
    const first = h.service.initiateClientCashDeliveryPayment(ORDER, {
      idempotencyKey: 'a',
    });
    const second = h.service.initiatePayAtDeliveryPayment(ORDER);
    const results = await Promise.all([first, second]);
    expect(results.map((r) => r.result).sort()).toEqual([
      'already_pending',
      'sent',
    ]);
    expect(h.transactions).toHaveLength(1);
    expect(h.mobile.initiatePayment).toHaveBeenCalledTimes(1);
  });

  it('enforces cooldown, prevents replay, and retries after the cooldown', async () => {
    const h = setup();
    await h.service.initiateClientCashDeliveryPayment(ORDER, {
      idempotencyKey: 'first',
    });
    h.transactions[0].status = 'failed';
    await expect(
      h.service.cashDeliveryPendingPayment(h.order)
    ).resolves.toEqual({
      cash_delivery_pending_mobile_payment: null,
    });
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER, {
        idempotencyKey: 'second',
      })
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'RETRY_RATE_LIMITED' }),
    });

    h.transactions[0].created_at = new Date(Date.now() - 31_000).toISOString();
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER, {
        idempotencyKey: 'first',
      })
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'ORDER_NOT_READY_FOR_PAYMENT',
      }),
    });
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER, {
        idempotencyKey: 'second',
      })
    ).resolves.toMatchObject({ result: 'sent' });
    expect(h.mobile.initiatePayment).toHaveBeenCalledTimes(2);
  });

  it('allows only the client who owns the order', async () => {
    const h = setup();
    h.user.id = 'another-client';
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toThrow('Only the client of this order');
    h.agentMode();
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toThrow('Forbidden persona');
    h.customer();
    h.order.payment_method = 'pay_on_delivery';
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ORDER_NOT_PAYABLE' }),
    });
    expect(h.mobile.initiatePayment).not.toHaveBeenCalled();
  });

  it.each([
    'assigned_to_agent',
    'ready_for_pickup',
    'cancelled',
    'complete',
    'failed',
  ])('rejects status %s', async (status) => {
    const h = setup();
    h.order.current_status = status;
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toBeDefined();
    expect(h.mobile.initiatePayment).not.toHaveBeenCalled();
  });

  it('rejects inactive Mobile Money, external agents, and unpaid merchants', async () => {
    const inactive = setup({ active: [] });
    await expect(
      inactive.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'CASH_AT_DELIVERY_MOBILE_MONEY_UNAVAILABLE',
      }),
    });
    await expect(
      inactive.service.clientCashDeliveryPaymentDetails(inactive.order)
    ).resolves.toEqual({ client_doorstep_mobile_money_available: false });

    const h = setup();
    await expect(
      h.service.clientCashDeliveryPaymentDetails(h.order)
    ).resolves.toMatchObject({
      client_doorstep_mobile_money_available: true,
      client_payment_phone: '+237670000000',
    });
    h.setInternal(false);
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toThrow('Only internal delivery agents');
    h.setInternal(true);
    h.order.merchant_cash_paid_at = null;
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'MERCHANT_CASH_PAYMENT_REQUIRED',
      }),
    });
    expect(h.mobile.initiatePayment).not.toHaveBeenCalled();
    expect(inactive.mobile.initiatePayment).not.toHaveBeenCalled();
  });

  it('cancels the request if the order changed before sending', async () => {
    const h = setup();
    h.mobile.validatePaymentRequest.mockImplementation(async () => {
      h.order.current_status = 'cancelled';
      return null;
    });
    await expect(
      h.service.initiateClientCashDeliveryPayment(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ORDER_NOT_PAYABLE' }),
    });
    expect(h.transactions[0].status).toBe('cancelled');
    expect(h.mobile.initiatePayment).not.toHaveBeenCalled();
  });

  it('lets the database settle Mobile Money in every status the client can pay from', () => {
    const sql = readFileSync(
      resolve(
        __dirname,
        '../../../hasura/migrations/Rendasua/20270101121500_client_cash_delivery_mobile_money/up.sql'
      ),
      'utf8'
    );
    expect(sql).toContain(
      "NOT IN ('picked_up','in_transit','out_for_delivery','awaiting_client_confirmation')"
    );
  });
});
