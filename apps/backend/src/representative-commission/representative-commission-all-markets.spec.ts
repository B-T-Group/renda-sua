import { readFileSync } from 'fs';
import { referralReferenceUuid } from '../referrals/referral-pyramid.util';
import { join } from 'path';
import {
  defaultCommissionGrid,
  RepresentativeCommissionGridService,
  type StoredCommissionGrid,
} from './representative-commission-grid.service';
import {
  RepresentativeCommissionService,
  type AccrualOrder,
} from './representative-commission.service';
import { computeStatement } from './representative-commission.rules';
import { computeRendasuaNetProfit } from './rendasua-net-profit';

const markets = [
  { currency: 'CAD', country: 'CA' },
  { currency: 'CDF', country: 'CD' },
  { currency: 'XAF', country: 'CM' },
  { currency: 'XOF', country: 'TG' },
  { currency: 'EUR', country: 'FR' },
];

describe('referring agent commission in every market', () => {
  const previousEnv = process.env.NODE_ENV;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-10T12:00:00.000Z'));
    process.env.NODE_ENV = 'production';
  });

  afterEach(() => {
    process.env.NODE_ENV = previousEnv;
    jest.useRealTimers();
  });

  it.each(markets)(
    'pays 10% of a 4% Rendasua commission in $currency',
    ({ currency }) => {
      const sale = 100;
      const rendasuaCommission = sale * 0.04;
      const eligible = computeRendasuaNetProfit({
        itemCommission: rendasuaCommission,
        currency,
      });
      const statement = computeStatement({
        eligible,
        gmv: sale,
        registrations: 40,
        activationCount: 0,
        fastStartEarned: 0,
        quarterlyEarned: 0,
        grid: defaultCommissionGrid(currency),
      });
      expect(rendasuaCommission).toBe(4);
      // XAF and XOF have no minor units; the monthly total is rounded to a whole franc.
      expect(statement.baseAmount).toBe(
        ['XAF', 'XOF'].includes(currency) ? 0 : 0.4
      );

      const monthly = computeStatement({
        eligible: computeRendasuaNetProfit({
          itemCommission: 100000 * 0.04,
          currency,
        }),
        gmv: 300000000,
        registrations: 40,
        activationCount: 0,
        fastStartEarned: 0,
        quarterlyEarned: 0,
        grid: defaultCommissionGrid(currency),
      });
      expect(monthly.baseAmount).toBe(400);
      expect(monthly.growthAmount).toBe(0);
      expect(monthly.payableAmount).toBe(400);
      expect(monthly.holdAmount).toBe(0);
    }
  );

  it.each(
    markets.flatMap((market) => [
      { ...market, stored: true },
      { ...market, stored: false },
    ])
  )(
    'accrues and pays $currency (stored grid: $stored)',
    async ({ currency, country, stored }) => {
      const hasura = { executeQuery: jest.fn() };
      const accounts = {
        registerDepositIfNotExists: jest
          .fn()
          .mockResolvedValue({ success: true }),
        registerWithdrawalIfNotExists: jest
          .fn()
          .mockResolvedValue({ success: true }),
      };
      const configurations = {
        getConfigurationByKey: jest
          .fn()
          .mockResolvedValue({ boolean_value: true, status: 'active' }),
        getGlobalConfigurationByKey: jest
          .fn()
          .mockResolvedValue({ boolean_value: true, status: 'active' }),
      };
      let accrual: Record<string, unknown> | null = null;
      let statement: { id: string; status: string } | null = null;
      const storedRow = {
        id: 'stored-' + currency,
        currency,
        base_percent: '10',
        cap_percent: '13',
        hold_percent: '10',
        hold_days: 90,
        registration_target: 40,
        objective_threshold_percent: 70,
        inactive_days: 90,
        tiers: [],
      };
      const handlers: Record<string, unknown> = {
        ...base(),
        ...courierHandlers(),
        LoadCommissionGrid: {
          representative_commission_grids: stored ? [storedRow] : [],
        },
        PortfolioBusiness: {
          businesses_by_pk: {
            id: 'biz-1',
            referred_by_agent_id: 'agent-1',
            merchant_agreement_accepted_at: '2026-11-01T00:00:00.000Z',
            referring_agent: { user_id: 'agent-user' },
          },
          representative_portfolio_exits_by_pk: null,
        },
        AgentContractEnd: { agent_contracts: [] },
        InsertPortfolioAccrual: (vars: { object: Record<string, unknown> }) => {
          accrual = { ...vars.object };
          return {
            insert_representative_commission_accruals_one: { id: 'acc-1' },
          };
        },
        MarkPortfolioAccrualCredited: (vars: { commission: number; at: string }) => {
          if (accrual) {
            accrual.status = 'credited';
            accrual.commission_amount = vars.commission;
            accrual.credited_at = vars.at;
          }
          return { update_representative_commission_accruals: { affected_rows: 1 } };
        },
        AgentsInPortfolioPeriod: () => ({
          representative_commission_accruals:
            accrual && accrual.status === 'open'
              ? [{ agent_id: 'agent-1', currency }]
              : [],
        }),
        SumPortfolioAccruals: () => ({
          representative_commission_accruals:
            accrual && accrual.status === 'open' ? [accrual] : [],
        }),
        LoadPortfolioStatement: () => ({
          representative_commission_statements: statement
            ? [{ ...statement, period_start: '2026-11-01' }]
            : [],
        }),
        InsertPortfolioStatement: () => {
          statement = { id: 'stmt-1', status: 'open' };
          return {
            insert_representative_commission_statements_one: { id: 'stmt-1' },
          };
        },
        CreditPortfolioStatement: () => {
          statement = { id: 'stmt-1', status: 'credited' };
          return {
            update_representative_commission_statements_by_pk: { id: 'stmt-1' },
          };
        },
        PortfolioAgentAccount: {
          agents_by_pk: { user: { accounts: [{ id: 'acct-1' }] } },
        },
        PortfolioRegistrations: {
          businesses_aggregate: { aggregate: { count: 40 } },
        },
      };
      // Put specific handlers first because the router matches by substring.
      const specific = [
        'LoadCommissionGrid',
        'PortfolioBusiness',
        'AgentContractEnd',
        'InsertPortfolioAccrual',
      ];
      route(hasura, {
        ...Object.fromEntries(specific.map((key) => [key, handlers[key]])),
        ...handlers,
      });
      const service = new RepresentativeCommissionService(
        hasura as never,
        configurations as never,
        new RepresentativeCommissionGridService(hasura as never),
        accounts as never,
        { getUserCountryCode: jest.fn().mockResolvedValue(country) } as never
      );
      const order: AccrualOrder = {
        orderId: 'order-1',
        businessId: 'biz-1',
        currency,
        subtotal: 10000,
        itemCommission: 10000 * 0.04,
        deliveryFeeWaived: false,
        baseDeliveryFee: 0,
        perKmDeliveryFee: 0,
        firstOrderDiscount: 0,
        clientUserId: 'client-user',
        countryCode: country,
        completedAt: '2026-11-20T12:00:00.000Z',
      };

      await expect(
        service.replacesLegacy(country, currency, new Date('2026-11-20T12:00:00.000Z'))
      ).resolves.toBe(true);
      await service.accrue(order);
      expect(accrual).toEqual(
        expect.objectContaining({
          currency,
          item_commission: 400,
          eligible_amount: 400,
          commission_amount: 40,
          status: 'credited',
        })
      );
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledTimes(1);
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith({
        accountId: 'acct-1',
        amount: 40,
        memo: 'Portfolio commission',
        referenceId: referralReferenceUuid('portfolio:order:order-1'),
      });

      // Month close must not pay out or create a statement for already-credited orders
      await expect(service.closePreviousMonth()).resolves.toBe(0);
      expect(named(hasura, 'InsertPortfolioStatement')).toHaveLength(0);
      expect(named(hasura, 'InsertPortfolioHold')).toHaveLength(0);
      expect(named(hasura, 'InsertPortfolioPremium')).toHaveLength(0);
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledTimes(1);
    }
  );

  it('does not accrue again when the sale already paid the legacy commission', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        businesses_by_pk: {
          id: 'biz-1',
          referred_by_agent_id: 'agent-1',
          merchant_agreement_accepted_at: '2026-11-01T00:00:00.000Z',
          referring_agent: { user_id: 'agent-user' },
        },
        representative_portfolio_exits_by_pk: null,
        representative_compensation_events: [{ id: 'legacy-1' }],
      }),
    };
    const grids = { loadFor: jest.fn() };
    const service = new RepresentativeCommissionService(
      hasura as never,
      {
        getConfigurationByKey: jest
          .fn()
          .mockResolvedValue({ boolean_value: true, status: 'active' }),
      } as never,
      grids as never,
      {} as never,
      {} as never
    );
    await service.accrue({
      orderId: 'order-1',
      businessId: 'biz-1',
      currency: 'CAD',
      subtotal: 100,
      itemCommission: 4,
      deliveryFeeWaived: false,
      baseDeliveryFee: 0,
      perKmDeliveryFee: 0,
      firstOrderDiscount: 0,
      clientUserId: 'client-user',
      countryCode: 'CA',
      completedAt: '2026-11-20T12:00:00.000Z',
    });
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
    expect(hasura.executeQuery.mock.calls[0][1]).toEqual({
      id: 'biz-1',
      orderId: 'order-1',
    });
    expect(grids.loadFor).not.toHaveBeenCalled();
  });

  it('ignores old XAF growth tiers and fixed bonuses', () => {
    const actual = computeStatement({
      eligible: 4000000,
      gmv: 100000000,
      registrations: 40,
      activationCount: 0,
      fastStartEarned: 0,
      quarterlyEarned: 0,
      grid: {
        ...grid(),
        tiers: [
          {
            minMonthlySales: 100000000,
            maxMonthlySales: null,
            bonusPercent: 1.5,
          },
        ],
      },
    });
    expect(actual.baseAmount).toBe(400000);
    expect(actual.growthAmount).toBe(0);
  });

  it('seeds flat 10% grids for CAD, CDF and XOF without overwriting existing grids', () => {
    const sql = readFileSync(
      join(
        __dirname,
        '../../../hasura/migrations/Rendasua/20261226192000_representative_commission_all_markets/up.sql'
      ),
      'utf8'
    );
    expect(sql).toContain("'CAD'");
    expect(sql).toContain("'CDF'");
    expect(sql).toContain("'XOF'");
    expect(sql).not.toContain("'XAF'");
    expect(sql).toMatch(/10, 13, 10, 90,/);
    expect(sql).toContain('WHERE NOT EXISTS');
    expect(sql).toContain('ON CONFLICT DO NOTHING');
  });
});

function grid(): StoredCommissionGrid {
  return {
    id: 'grid-1',
    currency: 'XAF',
    basePercent: 10,
    capPercent: 13,
    holdPercent: 10,
    holdDays: 90,
    registrationTarget: 40,
    objectiveThresholdPercent: 70,
    activationAmount: 4000,
    tiers: [],
    activationMinSales: 2500,
    activationWindowDays: 30,
    fastStartAmount: 0,
    fastStartMinRegistrations: 0,
    fastStartWindowDays: 90,
    fastStartWeeklySales: 0,
    quarterlyAmount: 0,
    quarterlyMinWeeks: 0,
    quarterlyWeekSpan: 0,
    quarterlyMinRegistrationsPerWeek: 0,
    quarterlyMinWeeklySales: 0,
    courierAmount: 5000,
    courierMinDeliveries: 1,
    courierWindowDays: 60,
    courierMaxPerMonth: 2,
    ambassadorAmount: 0,
    ambassadorMinRegistrations: 1,
    ambassadorWindowDays: 60,
    inactiveDays: 90,
  };
}

function courierHandlers() {
  return {
    ActivationBusinesses: {
      agents_by_pk: { user_id: 'agent-user' },
      businesses: [
        {
          id: 'biz-act',
          merchant_agreement_accepted_at: '2026-09-02T10:00:00.000Z',
          orders: [
            {
              subtotal: 2500,
              completed_at: '2026-09-10T10:00:00.000Z',
              client: { user_id: 'buyer' },
            },
          ],
        },
      ],
    },
    ReferredCouriers: {
      agents: [
        courier('c1'),
        courier('c2'),
        courier('c3'),
        { id: 'c4', agent_contracts: [] },
      ],
    },
    CourierDeliveries: (vars: { agentId: string }) => ({
      orders: [{ completed_at: COURIER_AT[vars.agentId] }],
    }),
    AmbassadorSignups: { businesses: [] },
  };
}

function courier(id: string) {
  return { id, agent_contracts: [{ signed_at: '2026-08-01T00:00:00.000Z' }] };
}

function route(
  hasura: { executeQuery: jest.Mock },
  handlers: Record<string, unknown>
) {
  hasura.executeQuery.mockImplementation(
    async (query: string, vars: unknown) => {
      const name = Object.keys(handlers).find((key) => query.includes(key));
      if (!name) throw new Error(`unexpected query ${query.slice(0, 70)}`);
      const handler = handlers[name];
      return typeof handler === 'function'
        ? (handler as (input: unknown) => unknown)(vars)
        : handler;
    }
  );
}

function named(hasura: { executeQuery: jest.Mock }, token: string) {
  return hasura.executeQuery.mock.calls.filter((call) =>
    String(call[0]).includes(token)
  );
}


const COURIER_AT: Record<string, string> = {
  c1: '2026-09-02T10:00:00.000Z',
  c2: '2026-09-20T10:00:00.000Z',
  c3: '2026-09-05T10:00:00.000Z',
};

function base() {
  return {
    OpenImmediatePortfolioAccruals: { representative_commission_accruals: [] },
    RefundedCreditedPortfolioAccruals: { representative_commission_accruals: [] },
    AgentsInPortfolioPeriod: {
      representative_commission_accruals: [
        { agent_id: 'agent-1', currency: 'XAF' },
      ],
    },
    PremiumCloseCandidates: {},
    OpenPortfolioStatements: { representative_commission_statements: [] },
    LoadPortfolioStatement: {},
    ZeroDeadAccruals: {
      update_representative_commission_accruals: { affected_rows: 0 },
    },
    SumPortfolioAccruals: { representative_commission_accruals: [] },
    StatementPortfolioAccruals: { representative_commission_accruals: [] },
    PortfolioRegistrations: {
      businesses_aggregate: { aggregate: { count: 0 } },
    },
    ActivationBusinesses: {
      agents_by_pk: { user_id: 'agent-user' },
      businesses: [],
    },
    PaidPremiumSubjects: { representative_commission_premiums: [] },
    PremiumExists: { representative_commission_premiums: [] },
    AgentSignedAt: { agent_contracts: [] },
    ReferredCouriers: { agents: [] },
    PortfolioAgentAccount: {},
    PortfolioAgentUserId: { agents_by_pk: { user_id: 'agent-user' } },
    InsertPortfolioStatement: {},
    UpdatePortfolioStatement: {
      update_representative_commission_statements_by_pk: { id: 'stmt-1' },
    },
    InsertPortfolioHold: {
      insert_representative_commission_holds_one: { id: 'hold-1' },
    },
    AttachPortfolioAccruals: {
      update_representative_commission_accruals: { affected_rows: 1 },
    },
    CreditPortfolioStatement: {},
    InsertPortfolioPremium: {
      insert_representative_commission_premiums_one: { id: 'prem-1' },
    },
    PortfolioHoldRelease: { representative_commission_holds: [] },
    DuePortfolioHolds: { representative_commission_holds: [] },
    ReleasePortfolioHold: {
      update_representative_commission_holds_by_pk: { id: 'hold-1' },
    },
  };
}
