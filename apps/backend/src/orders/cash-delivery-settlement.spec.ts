import { Logger } from '@nestjs/common';
import { CommissionsService } from '../commissions/commissions.service';
import { RepresentativeCommissionService } from '../representative-commission/representative-commission.service';

import { OrdersService } from './orders.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { OrderPaymentCallbackHandler } from './order-payment-callback.handler';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { DepositCalculationService } from './deposit-calculation.service';

const ORDER = '11111111-1111-4111-8111-111111111111';
const TX = '22222222-2222-4222-8222-222222222222';

describe('Cash at Delivery settlement side effects', () => {
  function baseHarness(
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
    return {
      service,
      order,
      user,
      ledger,
      transactions,
      wallets,
      succeed,
      credit,
      commissions,
      handler,
    };
  }

  function harness(options: { referred?: boolean } = {}) {
    const h = baseHarness();
    Object.assign(h.order, {
      pricing_version: 2,
      business_location_id: 'loc-1',
      delivery_fee_waived: false,
    });
    const hold: any = {
      order_id: ORDER,
      status: 'active',
      client_hold_amount: 5950,
      agent_hold_amount: 0,
      delivery_fees: 0,
      item_settlement_completed_at: null,
      delivery_settlement_completed_at: null,
    };
    const deposits: any[] = [];
    const payouts: any[] = [];
    const referrals: any[] = [];
    const referralCredits: any[] = [];
    const failures = { partner: 0 };
    const inactivePartner = {
      id: 'partner-inactive',
      user_id: 'inactive-user',
      company_name: 'Inactive',
      item_commission: 50,
      base_delivery_fee_commission: 50,
      per_km_delivery_fee_commission: 50,
      is_active: false,
    };
    const partner = {
      id: 'partner-1',
      user_id: 'partner-user',
      company_name: 'Partner',
      item_commission: 5,
      base_delivery_fee_commission: 15,
      per_km_delivery_fee_commission: 10,
      is_active: true,
    };

    const baseQuery =
      h.service.hasuraSystemService.executeQuery.getMockImplementation();
    const baseMutation =
      h.service.hasuraSystemService.executeMutation.getMockImplementation();
    h.service.hasuraSystemService.executeMutation.mockImplementation(
      async (query: string, vars: any) => {
        if (query.includes('CloseCashDeliveryHold')) {
          expect(vars.orderId).toBe(ORDER);
          if (
            hold.status === 'active' &&
            h.order.current_status === 'complete' &&
            h.order.payment_status === 'paid'
          ) {
            Object.assign(hold, vars.set);
            return { update_order_holds: { affected_rows: 1 } };
          }
          return { update_order_holds: { affected_rows: 0 } };
        }
        const result = await baseMutation(query, vars);
        if (h.order.current_status === 'complete' && !h.order.completed_at) {
          h.order.completed_at = new Date().toISOString();
        }
        return result;
      }
    );

    const db: any = {
      getAccount: jest.fn(async (uid: string) => ({ id: uid + '-account' })),
      executeQuery: jest.fn(async (query: string, vars: any) => {
        if (
          query.includes('CashDeliveryPartnerOrder') ||
          query.includes('CompletedPortfolioOrder')
        ) {
          return { orders_by_pk: { ...h.order } };
        }
        if (query.includes('GetActivePartners')) {
          return {
            partners: [partner, inactivePartner].filter((p) => p.is_active),
          };
        }
        if (query.includes('CommissionDepositExists')) {
          return {
            account_transactions: deposits.filter(
              (d) =>
                d.accountId === vars.accountId &&
                d.referenceId === vars.orderId &&
                d.memo === vars.memo
            ),
          };
        }
        if (query.includes('PortfolioAgentUser')) {
          return {
            businesses_by_pk: {
              referring_agent:
                options.referred === false
                  ? null
                  : { user_id: 'referrer-user' },
            },
          };
        }
        if (query.includes('RendasuaHQ')) return { users: [{ id: 'hq-user' }] };
        return baseQuery(query, vars);
      }),
      executeMutation: jest.fn(async (query: string, vars: any) => {
        if (query.includes('InsertCommissionPayout')) {
          payouts.push(vars.payout);
          return {
            insert_commission_payouts_one: { id: 'payout-' + payouts.length },
          };
        }
        throw new Error('Unexpected commission mutation: ' + query);
      }),
    };
    const accounts: any = {
      registerTransaction: jest.fn(async (tx: any) => {
        if (failures.partner > 0) {
          failures.partner--;
          return { success: false, error: 'temporary failure' };
        }
        const existing = deposits.find(
          (d) => d.idempotencyKey === tx.idempotencyKey
        );
        if (existing)
          return {
            success: true,
            alreadyExists: true,
            transactionId: existing.id,
          };
        const row = { id: 'deposit-' + (deposits.length + 1), ...tx };
        deposits.push(row);
        return { success: true, transactionId: row.id };
      }),
    };

    const referralDb: any = {
      executeQuery: jest.fn(async (query: string, vars: any) => {
        if (query.includes('PortfolioBusiness')) {
          return {
            businesses_by_pk: {
              id: 'biz-1',
              referred_by_agent_id:
                options.referred === false ? null : 'referrer-agent',
              merchant_agreement_accepted_at: '2026-12-01T00:00:00Z',
              referring_agent: { user_id: 'referrer-user' },
            },
            representative_portfolio_exits_by_pk: null,
            representative_compensation_events: [],
          };
        }
        if (query.includes('InsertPortfolioAccrual')) {
          if (referrals.some((r) => r.order_id === vars.object.order_id)) {
            return { insert_representative_commission_accruals_one: null };
          }
          const row = { id: 'ref-' + (referrals.length + 1), ...vars.object };
          referrals.push(row);
          return {
            insert_representative_commission_accruals_one: { id: row.id },
          };
        }
        return {};
      }),
    };
    const flag = { boolean_value: true, status: 'active' };
    const referralService: any = new RepresentativeCommissionService(
      referralDb,
      {
        getConfigurationByKey: async () => flag,
        getGlobalConfigurationByKey: async () => flag,
      } as any,
      {
        loadFor: async () => ({
          id: 'grid',
          inactiveDays: 90,
          currency: 'XAF',
        }),
      } as any,
      {
        registerDepositIfNotExists: async (tx: any) => {
          if (!referralCredits.some((c) => c.referenceId === tx.referenceId))
            referralCredits.push(tx);
          return { success: true };
        },
      } as any,
      {} as any
    );
    jest.spyOn(referralService, 'agreementEnded').mockResolvedValue(false);
    jest
      .spyOn(referralService, 'personalAccount')
      .mockResolvedValue('referrer-account');
    jest
      .spyOn(referralService, 'loadAccrualByOrder')
      .mockImplementation(async () => referrals[0] ?? null);
    jest
      .spyOn(referralService, 'markAccrualCredited')
      .mockImplementation(async () => {
        if (referrals[0]) referrals[0].status = 'credited';
      });

    const commissions: any = new CommissionsService(
      accounts,
      db,
      {} as any,
      {} as any,
      { getUserCountryCode: async () => 'CM' } as any,
      {} as any,
      { orderConsumedPromo: async () => false } as any,
      referralService
    );
    // Keep agent delivery pay identical to the existing harness; use real
    // commission service for partner payments, referrals and generic guards.
    commissions.calculateCommissions = h.commissions.calculateCommissions;
    commissions.getRendasuaHQUser = jest.fn(async () => ({ id: 'hq-user' }));
    h.service.commissionsService = commissions;

    return {
      ...h,
      hold,
      deposits,
      payouts,
      referrals,
      referralCredits,
      failures,
      commissions,
      db,
    };
  }

  async function complete(
    h: ReturnType<typeof harness>,
    mode: 'cash' | 'momo'
  ) {
    if (mode === 'cash') {
      await h.service.collectClientCashAndCompleteDelivery(ORDER);
    } else {
      if (h.transactions.length === 0) {
        await h.service.initiatePayAtDeliveryPayment(ORDER);
      }
      await h.succeed();
    }
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each(['cash', 'momo'] as const)(
    '%s completion pays only partners and the referrer, and closes the hold once',
    async (mode) => {
      const h = harness();
      await complete(h, mode);

      expect(h.order.current_status).toBe('complete');
      expect(
        h.payouts.map((p) => [
          p.recipient_user_id,
          p.recipient_type,
          p.commission_type,
          p.amount,
        ])
      ).toEqual([
        ['partner-user', 'partner', 'item_sale', 18],
        ['partner-user', 'partner', 'base_delivery_fee', 75],
      ]);
      expect(h.deposits.map((d) => d.accountId)).toEqual([
        'partner-user-account',
        'partner-user-account',
      ]);
      expect(h.referrals).toHaveLength(1);
      expect(h.referrals[0]).toMatchObject({
        agent_id: 'referrer-agent',
        commission_amount: 35,
        status: 'credited',
      });
      expect(h.referralCredits).toHaveLength(1);
      expect(h.referralCredits[0]).toMatchObject({
        accountId: 'referrer-account',
        amount: 35,
      });
      expect(h.hold).toMatchObject({
        status: 'completed',
        client_hold_amount: 0,
        agent_hold_amount: 0,
      });
      expect(h.hold.item_settlement_completed_at).toEqual(expect.any(String));
      expect(h.hold.delivery_settlement_completed_at).toEqual(
        expect.any(String)
      );
      expect(h.ledger).toHaveLength(1);
      expect(h.ledger[0].amount).toBe(mode === 'cash' ? 550 : -5400);
      if (mode === 'cash') {
        expect(h.ledger[0]).toMatchObject({
          rendasua_commission: 350,
          rendasua_service_fee: 100,
          rendasua_delivery_share: 100,
        });
        expect(h.wallets).toHaveLength(0);
      } else {
        expect(
          h.wallets.filter((w) => w.account === 'merchant-account')
        ).toHaveLength(0);
      }

      const closed = { ...h.hold };
      await complete(h, mode);
      expect(await h.service.processOrderPayment(ORDER)).toBe('settled');
      expect(await h.service.processOrderDeliveryPayment(ORDER)).toBe(
        'settled'
      );
      await h.commissions.distributeItemCommissions(h.order);
      await h.commissions.distributeDeliveryCommissions(h.order);

      // Direct recovery through the idempotent methods is also safe.
      await h.commissions.distributeCashDeliveryPartnerCommissions(ORDER);
      await h.commissions.accruePortfolioForCompletedOrder(ORDER);
      await h.service.closeCashDeliveryHold(ORDER);

      expect(h.deposits).toHaveLength(2);
      expect(h.payouts).toHaveLength(2);
      expect(h.referrals).toHaveLength(1);
      expect(h.referralCredits).toHaveLength(1);
      expect(h.hold).toEqual(closed);
      expect(h.ledger).toHaveLength(1);
    }
  );

  it.each(['cash', 'momo'] as const)(
    '%s completion accrues no referral when the business has no referrer',
    async (mode) => {
      const h = harness({ referred: false });
      await complete(h, mode);
      expect(h.referrals).toHaveLength(0);
      expect(h.referralCredits).toHaveLength(0);
      expect(h.deposits).toHaveLength(2);
      expect(h.hold.status).toBe('completed');
    }
  );

  it('pays each active partner its per-kilometre share and skips waived delivery fees', async () => {
    const h = harness();
    Object.assign(h.order, {
      current_status: 'complete',
      payment_status: 'paid',
      delivery_confirmation_method: 'agent_cash_delivery',
      per_km_delivery_fee: 200,
    });
    await h.commissions.distributeCashDeliveryPartnerCommissions(ORDER);
    expect(h.payouts.map((p) => [p.commission_type, p.amount])).toEqual([
      ['item_sale', 18],
      ['base_delivery_fee', 75],
      ['per_km_delivery_fee', 20],
    ]);

    const waived = harness();
    Object.assign(waived.order, {
      current_status: 'complete',
      payment_status: 'paid',
      delivery_confirmation_method: 'agent_momo_delivery',
      delivery_fee_waived: true,
    });
    await waived.commissions.distributeCashDeliveryPartnerCommissions(ORDER);
    expect(waived.payouts.map((p) => [p.commission_type, p.amount])).toEqual([
      ['item_sale', 18],
    ]);
  });

  it('does not pay partners twice under concurrent settlement calls', async () => {
    const h = harness();
    Object.assign(h.order, {
      current_status: 'complete',
      payment_status: 'paid',
      delivery_confirmation_method: 'agent_cash_delivery',
    });
    await Promise.all([
      h.commissions.distributeCashDeliveryPartnerCommissions(ORDER),
      h.commissions.distributeCashDeliveryPartnerCommissions(ORDER),
    ]);
    expect(h.deposits).toHaveLength(2);
    expect(h.payouts).toHaveLength(2);
  });

  it.each([
    { current_status: 'out_for_delivery', payment_status: 'pending' },
    { current_status: 'cancelled', payment_status: 'pending' },
    {
      current_status: 'complete',
      payment_status: 'paid',
      payment_method: 'online',
    },
  ])('pays no partner for an ineligible order: %o', async (change) => {
    const h = harness();
    Object.assign(
      h.order,
      { delivery_confirmation_method: 'agent_cash_delivery' },
      change
    );
    await h.commissions.distributeCashDeliveryPartnerCommissions(ORDER);
    expect(h.deposits).toHaveLength(0);
  });

  it('retries a transient partner payout failure without duplicating payments', async () => {
    const h = harness();
    h.failures.partner = 1;
    await complete(h, 'cash');
    expect(h.deposits.map((d) => d.amount)).toEqual([18, 75]);
  });

  it.each(['cash', 'momo'] as const)(
    '%s completion still accrues referral and closes the hold if a partner payout fails',
    async (mode) => {
      const h = harness();
      h.failures.partner = 2;
      await complete(h, mode);
      expect(h.order.current_status).toBe('complete');
      expect(h.payouts.map((p) => p.commission_type)).toEqual([
        'base_delivery_fee',
      ]);
      expect(h.referrals).toHaveLength(1);
      expect(h.hold.status).toBe('completed');
      expect(Logger.prototype.error).toHaveBeenCalled();
    }
  );

  it('does not settle a failed Mobile Money request or pay a late duplicate payment', async () => {
    const h = harness();
    await h.service.initiatePayAtDeliveryPayment(ORDER);
    h.transactions[0].status = 'failed';
    await h.handler.onPaymentFailure(h.transactions[0], 'failed');
    expect(h.deposits).toHaveLength(0);
    expect(h.referrals).toHaveLength(0);
    expect(h.hold.status).toBe('active');

    await h.service.collectClientCashAndCompleteDelivery(ORDER);
    await h.succeed();
    expect(h.deposits).toHaveLength(2);
    expect(h.referrals).toHaveLength(1);
    expect(h.ledger).toHaveLength(1);
  });

  it('does not retroactively settle a historical completed order when confirmation is repeated', async () => {
    const h = harness();
    Object.assign(h.order, {
      current_status: 'complete',
      payment_status: 'paid',
      delivery_confirmation_method: 'agent_cash_delivery',
      completed_at: '2027-01-01T06:01:00Z',
    });
    const res = await h.service.collectClientCashAndCompleteDelivery(ORDER);
    expect(res.already_completed).toBe(true);
    expect(h.deposits).toHaveLength(0);
    expect(h.referrals).toHaveLength(0);
    expect(h.hold.status).toBe('active');
  });

  it('does not reopen or overwrite a cancelled hold', async () => {
    const h = harness();
    h.hold.status = 'cancelled';
    await complete(h, 'cash');
    expect(h.hold.status).toBe('cancelled');
    expect(h.hold.item_settlement_completed_at).toBeNull();
  });
});
