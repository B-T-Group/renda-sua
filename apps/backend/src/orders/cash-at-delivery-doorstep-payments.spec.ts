import { OrdersService } from './orders.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { OrderPaymentCallbackHandler } from './order-payment-callback.handler';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { DepositCalculationService } from './deposit-calculation.service';

const ORDER = '11111111-1111-4111-8111-111111111111';
const TX = '22222222-2222-4222-8222-222222222222';

describe('Cash at Delivery doorstep payment choices', () => {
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

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('cash: completes after confirmation and records only the net amount owed to Rendasua', async () => {
    const h = harness();
    await h.service.collectClientCashAndCompleteDelivery(ORDER);
    await h.service.collectClientCashAndCompleteDelivery(ORDER);
    expect(h.order.current_status).toBe('complete');
    expect(h.order.delivery_confirmation_method).toBe('agent_cash_delivery');
    expect(h.ledger).toHaveLength(1);
    expect(h.ledger[0]).toMatchObject({
      agent_id: 'agent-1',
      entry_type: 'delivery_owed',
      amount: 550,
      client_cash_collected: 5950,
      merchant_cash_paid: 5000,
      agent_delivery_pay: 400,
    });
    expect(await h.service.processOrderPayment(ORDER)).toBe('settled');
    expect(await h.service.processOrderDeliveryPayment(ORDER)).toBe('settled');
    expect(h.merchantPayouts()).toBe(0);
    expect(h.wallets).toHaveLength(0);
  });

  it('Mobile Money: completes only on success and credits the agent without paying the merchant again', async () => {
    const h = harness();
    const res = await h.service.initiatePayAtDeliveryPayment(ORDER);
    expect(res.success).toBe(true);
    expect(h.transactions).toHaveLength(1);
    expect(h.transactions[0]).toMatchObject({
      amount: 5950,
      currency: 'XAF',
      description: 'order 30141783 (pay at delivery)',
      payment_entity: 'order',
      entity_id: '30141783',
      payment_method: 'mobile_money',
    });
    expect(h.order.current_status).toBe('out_for_delivery');
    expect(h.order.payment_status).toBe('pending');
    expect(h.ledger).toHaveLength(0);

    // A second tap reuses the pending request.
    await h.service.initiatePayAtDeliveryPayment(ORDER);
    expect(h.mobile.initiatePayment).toHaveBeenCalledTimes(1);

    await expect(
      h.service.finalizeOrderAfterIncomingPayment(h.transactions[0])
    ).rejects.toThrow('cash_delivery_momo_payment_not_credited');
    expect(h.order.current_status).toBe('out_for_delivery');

    await h.succeed();
    await h.succeed();
    expect(h.order.current_status).toBe('complete');
    expect(h.order.payment_status).toBe('paid');
    expect(h.order.delivery_confirmation_method).toBe('agent_momo_delivery');
    expect(h.order.cash_collected_at).toBeUndefined();
    expect(h.ledger).toHaveLength(1);
    expect(h.ledger[0]).toMatchObject({
      agent_id: 'agent-1',
      entry_type: 'mobile_payment_credit',
      amount: -5400,
      merchant_cash_paid: 5000,
      agent_delivery_pay: 400,
      client_cash_collected: 0,
    });
    expect(h.ledger.some((l) => l.entry_type === 'delivery_owed')).toBe(false);
    expect(h.wallets).toEqual([
      { account: 'client-account', amount: 5950 },
      { account: 'client-account', amount: -5950 },
      { account: 'hq-account', amount: 5950 },
    ]);
    expect(await h.service.processOrderPayment(ORDER)).toBe('settled');
    expect(await h.service.processOrderDeliveryPayment(ORDER)).toBe('settled');
    expect(h.merchantPayouts()).toBe(0);
    expect(h.service.updateInventoryOnCompletion).toHaveBeenCalledTimes(1);

    await expect(
      h.service.collectClientCashAndCompleteDelivery(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED',
      }),
    });
    expect(h.ledger).toHaveLength(1);
  });

  it.each(['failed', 'expired'])(
    'Mobile Money %s leaves the order open for cash fallback',
    async (reason) => {
      const h = harness();
      await h.service.initiatePayAtDeliveryPayment(ORDER);
      h.transactions[0].status = 'failed';
      await h.handler.onPaymentFailure(h.transactions[0], reason);
      expect(h.order.current_status).toBe('out_for_delivery');
      expect(h.order.payment_status).toBe('pending');
      expect(h.ledger).toHaveLength(0);
      expect(h.jobs.onOrderPaymentFailed).not.toHaveBeenCalled();

      await h.service.collectClientCashAndCompleteDelivery(ORDER);
      expect(h.order.current_status).toBe('complete');
      expect(h.ledger.map((l) => [l.entry_type, l.amount])).toEqual([
        ['delivery_owed', 550],
      ]);
      expect(h.merchantPayouts()).toBe(0);
    }
  );

  it('leaves a late Mobile Money payment in the client wallet after the agent collected cash', async () => {
    const h = harness();
    await h.service.initiatePayAtDeliveryPayment(ORDER);
    await h.service.collectClientCashAndCompleteDelivery(ORDER);
    await h.succeed();
    expect(h.order.delivery_confirmation_method).toBe('agent_cash_delivery');
    expect(h.ledger.map((l) => l.entry_type)).toEqual(['delivery_owed']);
    expect(h.wallets).toEqual([{ account: 'client-account', amount: 5950 }]);
    expect(h.merchantPayouts()).toBe(0);
  });

  it('refuses cash collection when Mobile Money was already received but not finalized', async () => {
    const h = harness();
    await h.service.initiatePayAtDeliveryPayment(ORDER);
    const t = h.transactions[0];
    // Receive the payment through the callback, fail finalization once.
    const mutation =
      h.service.hasuraSystemService.executeMutation.getMockImplementation();
    h.service.hasuraSystemService.executeMutation.mockImplementation(
      async (q: string, v: any) => {
        if (q.includes('CompleteCashDeliveryWithMomo'))
          throw new Error('temporary failure');
        return mutation(q, v);
      }
    );
    await expect(h.succeed()).rejects.toThrow('temporary failure');
    expect(h.order.current_status).toBe('out_for_delivery');
    await expect(
      h.service.collectClientCashAndCompleteDelivery(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED',
      }),
    });
    await expect(
      h.service.initiatePayAtDeliveryPayment(ORDER)
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED',
      }),
    });
    h.service.hasuraSystemService.executeMutation.mockImplementation(mutation);
    await h.succeed();
    expect(h.order.current_status).toBe('complete');
    expect(h.ledger).toHaveLength(1);
    expect(h.merchantPayouts()).toBe(0);
    expect(t.status).toBe('success');
  });

  it('applies a verified late success to an unpaid live order', async () => {
    const h = harness();
    await h.service.initiatePayAtDeliveryPayment(ORDER);
    const t = h.transactions[0];
    t.status = 'failed';
    await h.handler.onPaymentFailure(t, 'expired');
    h.credit(t);
    await expect(
      h.service.handleLateSuccessOnSupersededOrderTx(t)
    ).resolves.toBe('applied');
    await expect(
      h.service.handleLateSuccessOnSupersededOrderTx(t)
    ).resolves.toBe('applied');
    expect(h.order.current_status).toBe('complete');
    expect(h.ledger.map((l) => [l.entry_type, l.amount])).toEqual([
      ['mobile_payment_credit', -5400],
    ]);
    expect(h.merchantPayouts()).toBe(0);
  });

  it.each([
    [{ active: [] }],
    [{ active: ['orange'] }],
    [{ active: ['stripe'], country: 'CA', stripe: ['CA'] }],
  ] as any[])(
    'does not offer or initiate Mobile Money when inactive: %j',
    async (opts) => {
      const h = harness(opts);
      await expect(
        h.service.cashDeliveryPaymentAvailability(h.order)
      ).resolves.toEqual({
        cash_delivery_mobile_money_available: false,
      });
      await expect(
        h.service.initiatePayAtDeliveryPayment(ORDER)
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          error: 'CASH_AT_DELIVERY_MOBILE_MONEY_UNAVAILABLE',
        }),
      });
      expect(h.mobile.initiatePayment).not.toHaveBeenCalled();
    }
  );

  it('reports Mobile Money availability only at the doorstep', async () => {
    const h = harness();
    await expect(
      h.service.cashDeliveryPaymentAvailability(h.order)
    ).resolves.toEqual({
      cash_delivery_mobile_money_available: true,
    });
    await expect(
      h.service.cashDeliveryPaymentAvailability({
        ...h.order,
        current_status: 'picked_up',
      })
    ).resolves.toEqual({});
  });

  it('rejects another agent and non-Mobile-Money completion', async () => {
    const h = harness();
    h.user.agent.id = 'agent-2';
    await expect(h.service.initiatePayAtDeliveryPayment(ORDER)).rejects.toThrow(
      'Only the assigned agent'
    );
    await expect(
      h.service.finalizePayAtDeliveryPaymentAndComplete(h.order)
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'CASH_AT_DELIVERY_CASH_CONFIRMATION_REQUIRED',
      }),
    });
    await expect(
      h.service.finalizeOrderAfterIncomingPayment({
        entity_id: '30141783',
        account_id: 'client-account',
      })
    ).rejects.toBeDefined();
    expect(h.order.current_status).toBe('out_for_delivery');
    expect(h.ledger).toHaveLength(0);
  });

  it('keeps standard Mobile Money pay-at-delivery initiation unchanged', async () => {
    const h = harness({ active: [] });
    h.order.payment_method = 'mobile_money';
    h.order.payment_source = 'mobile_payment';
    const res = await h.service.initiatePayAtDeliveryPayment(ORDER);
    expect(res.success).toBe(true);
    expect(h.mobile.initiatePayment).toHaveBeenCalledTimes(1);
    await expect(
      h.service.collectClientCashAndCompleteDelivery(ORDER)
    ).rejects.toThrow('This action is only valid for Cash at Delivery orders');
  });
});
