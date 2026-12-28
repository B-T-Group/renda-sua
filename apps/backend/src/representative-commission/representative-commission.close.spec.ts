import { referralReferenceUuid } from '../referrals/referral-pyramid.util';
import type { StoredCommissionGrid } from './representative-commission-grid.service';
import { RepresentativeCommissionService } from './representative-commission.service';

const FROZEN = new Date('2026-10-13T12:00:00.000Z');

describe('RepresentativeCommissionService month close', () => {
  let statement: { id: string; status: string } | null = null;
  let accountId: string | null = 'acct-1';
  const hasura = { executeQuery: jest.fn() };
  const configurations = {
    getConfigurationByKey: jest.fn(),
    // Global lookup = the country-less read (country_code IS NULL).
    getGlobalConfigurationByKey: jest.fn((key: string) =>
      configurations.getConfigurationByKey(key, undefined)
    ),
  };
  const grids = { loadFor: jest.fn() };
  const accounts = {
    registerDepositIfNotExists: jest.fn(),
    registerWithdrawalIfNotExists: jest.fn(),
  };
  const paymentRouting = { getUserCountryCode: jest.fn() };
  const service = new RepresentativeCommissionService(
    hasura as never,
    configurations as never,
    grids as never,
    accounts as never,
    paymentRouting as never
  );

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(FROZEN);
    jest.clearAllMocks();
    statement = null;
    accountId = 'acct-1';
    grids.loadFor.mockResolvedValue(grid());
    accounts.registerDepositIfNotExists.mockResolvedValue({ success: true });
    accounts.registerWithdrawalIfNotExists.mockResolvedValue({ success: true });
    paymentRouting.getUserCountryCode.mockResolvedValue('CM');
    configurations.getConfigurationByKey.mockResolvedValue({
      boolean_value: true,
      status: 'active',
    });
    route(hasura, base());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not close or pay while the portfolio flag is off', async () => {
    configurations.getConfigurationByKey.mockResolvedValue({
      boolean_value: false,
      status: 'active',
    });
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    expect(hasura.executeQuery.mock.calls.some(([query]) =>
      String(query).includes('InsertPortfolioStatement')
    )).toBe(false);
    expect(hasura.executeQuery.mock.calls.some(([query]) =>
      String(query).includes('InsertPortfolioPremium')
    )).toBe(false);
  });

  it('retries an open immediate credit with the per-order reference before month close', async () => {
    route(hasura, {
      ...base(),
      OpenImmediatePortfolioAccruals: {
        representative_commission_accruals: [
          {
            order_id: 'order-open-1',
            agent_id: 'agent-1',
            currency: 'XAF',
            commission_amount: '400',
          },
        ],
      },
      MarkPortfolioAccrualCredited: {
        update_representative_commission_accruals: { affected_rows: 1 },
      },
    });
    await service.closePreviousMonth();
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith({
      accountId: 'acct-1',
      amount: 400,
      memo: 'Portfolio commission',
      referenceId: referralReferenceUuid('portfolio:order:order-open-1'),
    });
    expect(named(hasura, 'MarkPortfolioAccrualCredited')).toHaveLength(1);
  });

  it('claws back an immediately credited commission after the sale is refunded', async () => {
    route(hasura, {
      ...base(),
      RefundedCreditedPortfolioAccruals: {
        representative_commission_accruals: [
          {
            order_id: 'order-refund-1',
            agent_id: 'agent-1',
            currency: 'XAF',
            commission_amount: '70',
          },
        ],
      },
      MarkPortfolioAccrualZeroed: {
        update_representative_commission_accruals: { affected_rows: 1 },
      },
    });
    await expect(service.reconcileImmediateCredits()).resolves.toBe(1);
    expect(accounts.registerWithdrawalIfNotExists).toHaveBeenCalledWith({
      accountId: 'acct-1',
      amount: 70,
      memo: 'Portfolio commission reversal',
      referenceId: referralReferenceUuid('portfolio:order:order-refund-1:clawback'),
    });
    expect(named(hasura, 'MarkPortfolioAccrualZeroed')[0][1]).toEqual({
      orderId: 'order-refund-1',
    });
  });

  it('queries only uncredited open accruals so immediately-credited orders are never double-paid', async () => {
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    const periodQueries = named(hasura, 'AgentsInPortfolioPeriod');
    expect(periodQueries).toHaveLength(1);
    expect(String(periodQueries[0][0])).toContain('status: { _eq: "open" }');
    expect(String(periodQueries[0][0])).toContain('credited_at: { _is_null: true }');
    const sumQueries = named(hasura, 'SumPortfolioAccruals');
    expect(sumQueries.length).toBeGreaterThanOrEqual(1);
    for (const [query] of sumQueries) {
      expect(String(query)).toContain('status: { _eq: "open" }');
      expect(String(query)).toContain('credited_at: { _is_null: true }');
    }
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
  });

  it('does not open a statement for an empty month, but checks the flag', async () => {
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(named(hasura, 'InsertPortfolioStatement')).toHaveLength(0);
    expect(configurations.getConfigurationByKey).toHaveBeenCalled();
  });

  it('closes a month without a stored grid using the default 10% grid', async () => {
    grids.loadFor.mockResolvedValue(null);
    route(hasura, { ...base(), SumPortfolioAccruals: eligibleRows() });
    await expect(service.closePreviousMonth()).resolves.toBe(1);
    expect(insertedStatement(hasura)).toEqual(
      expect.objectContaining({ grid_id: null, base_amount: 1000, payable_amount: 1000, hold_amount: 0 })
    );
  });

  it('uses the grid still open at the last millisecond of the month', async () => {
    grids.loadFor.mockResolvedValueOnce(null).mockResolvedValueOnce(grid());
    await service.closePreviousMonth();
    expect(grids.loadFor).toHaveBeenNthCalledWith(1, 'XAF', new Date('2026-09-01T11:00:00.000Z'));
    expect(grids.loadFor).toHaveBeenNthCalledWith(
      2,
      'XAF',
      new Date('2026-09-30T22:59:59.999Z')
    );
  });

  it('closes each agent and currency once', async () => {
    route(hasura, {
      ...base(),
      AgentsInPortfolioPeriod: {
        representative_commission_accruals: [
          { agent_id: 'agent-1', currency: 'XAF' },
          { agent_id: 'agent-1', currency: 'XAF' },
        ],
      },
      OpenPortfolioStatements: {
        representative_commission_statements: [{ agent_id: 'agent-1', currency: 'XAF' }],
      },
    });
    await service.closePreviousMonth();
    expect(named(hasura, 'ZeroDeadAccruals')).toHaveLength(1);
  });

  it('does not pay a credited statement again', async () => {
    route(hasura, {
      ...base(),
      LoadPortfolioStatement: {
        representative_commission_statements: [{ id: 'stmt-9', status: 'credited' }],
      },
    });
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(grids.loadFor).not.toHaveBeenCalled();
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
  });

  it('pays 10% for a self-purchase month with the usual hold, only once', async () => {
    route(hasura, { ...base(), SumPortfolioAccruals: selfPurchaseRows() });
    await expect(service.closePreviousMonth()).resolves.toBe(1);
    expect(insertedStatement(hasura)).toEqual(
      expect.objectContaining({
        eligible_total: 10000,
        gmv_total: 100000,
        base_amount: 1000,
        payable_amount: 900,
        hold_amount: 100,
      })
    );
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith({
      accountId: 'acct-1',
      amount: 900,
      memo: 'Portfolio commission',
      referenceId: referralReferenceUuid('portfolio:stmt-1:pay'),
    });
    expect(named(hasura, 'InsertPortfolioHold')[0][1].object).toEqual(
      expect.objectContaining({ amount: 100, remaining: 100, status: 'held' })
    );
    expect(named(hasura, 'CreditPortfolioStatement')).toHaveLength(1);
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledTimes(1);
  });

  it('combines self-purchases and other purchases, including accruals on an open statement', async () => {
    statement = { id: 'stmt-1', status: 'open' };
    route(hasura, {
      ...base(),
      SumPortfolioAccruals: {
        representative_commission_accruals: [
          {
            eligible_amount: '10000',
            gmv_amount: '100000',
            self_purchase: false,
          },
        ],
      },
      StatementPortfolioAccruals: selfPurchaseRows(),
    });
    await expect(service.closePreviousMonth()).resolves.toBe(1);
    expect(named(hasura, 'UpdatePortfolioStatement')[0][1].set).toEqual(
      expect.objectContaining({
        eligible_total: 20000,
        gmv_total: 200000,
        base_amount: 2000,
        payable_amount: 1800,
        hold_amount: 200,
      })
    );
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acct-1', amount: 1800 })
    );
  });

  it('keeps a previously recorded zero self-purchase accrual at zero', async () => {
    route(hasura, {
      ...base(),
      SumPortfolioAccruals: {
        representative_commission_accruals: [
          { eligible_amount: '0', gmv_amount: '0', self_purchase: true },
        ],
      },
    });
    await expect(service.closePreviousMonth()).resolves.toBe(1);
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    expect(insertedStatement(hasura)).toEqual(
      expect.objectContaining({ payable_amount: 0, hold_amount: 0, gmv_total: 0 })
    );
  });

  it('keeps an open statement when the wallet is missing, then pays it once', async () => {
    accountId = null;
    route(hasura, { ...base(), SumPortfolioAccruals: eligibleRows() });
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(insertedStatement(hasura)).toEqual(
      expect.objectContaining({ payable_amount: 900, hold_amount: 100, status: 'open' })
    );
    expect(named(hasura, 'CreditPortfolioStatement')).toHaveLength(0);
    expect(named(hasura, 'InsertPortfolioHold')).toHaveLength(0);

    accountId = 'acct-1';
    await expect(service.closePreviousMonth()).resolves.toBe(1);
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith({
      accountId: 'acct-1',
      amount: 900,
      memo: 'Portfolio commission',
      referenceId: referralReferenceUuid('portfolio:stmt-1:pay'),
    });
    const holdInsert = named(hasura, 'InsertPortfolioHold')[0][0] as string;
    expect(holdInsert).toContain('uq_representative_commission_holds_statement');
    expect(holdInsert).toContain('update_columns: []');
    expect(named(hasura, 'InsertPortfolioHold')[0][1].object).toEqual(
      expect.objectContaining({
        amount: 100,
        remaining: 100,
        release_at: '2027-01-11T12:00:00.000Z',
        status: 'held',
      })
    );
    expect(named(hasura, 'UpdatePortfolioStatement')).toHaveLength(1);
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledTimes(1);
  });

  it('does not deposit when the statement insert loses a race', async () => {
    route(hasura, {
      ...base(),
      SumPortfolioAccruals: eligibleRows(),
      InsertPortfolioStatement: { insert_representative_commission_statements_one: null },
    });
    await expect(service.closePreviousMonth()).resolves.toBe(0);
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
  });

  it('pays only 10% and records no premiums, even with an old premium grid', async () => {
    route(hasura, {
      ...base(),
      SumPortfolioAccruals: eligibleRows(),
      ...courierHandlers(),
    });
    await expect(service.closePreviousMonth()).resolves.toBe(1);
    const amounts = accounts.registerDepositIfNotExists.mock.calls.map(
      (call) => call[0].amount
    );
    expect(amounts).toEqual([900]);
    expect(premiumObjects(hasura)).toEqual([]);
    expect(insertedStatement(hasura)).toEqual(
      expect.objectContaining({
        base_amount: 1000,
        growth_amount: 0,
        activation_paid: 0,
        fast_start_paid: 0,
        quarterly_paid: 0,
        recruitment_amount: 0,
        payable_amount: 900,
        hold_amount: 100,
      })
    );
    expect(named(hasura, 'PremiumCloseCandidates')).toHaveLength(0);
  });

  it('does not close a CA agent when that country flag is off', async () => {
    paymentRouting.getUserCountryCode.mockResolvedValue('ca');
    configurations.getConfigurationByKey.mockImplementation(async (_key: string, country?: string) => {
      if (country === 'CA') return { boolean_value: false, status: 'active' };
      return { boolean_value: true, status: 'active' };
    });
    route(hasura, { ...base(), SumPortfolioAccruals: eligibleRows() });

    await expect(service.closePreviousMonth()).resolves.toBe(0);

    expect(configurations.getConfigurationByKey).toHaveBeenCalledWith(
      'representative_portfolio_commission_enabled',
      'CA'
    );
    expect(named(hasura, 'InsertPortfolioStatement')).toHaveLength(0);
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
  });

  it('closes as CM when the agent has no user, without asking payment routing', async () => {
    route(hasura, {
      ...base(),
      PortfolioAgentUserId: { agents_by_pk: null },
      SumPortfolioAccruals: eligibleRows(),
    });

    await expect(service.closePreviousMonth()).resolves.toBe(1);

    expect(paymentRouting.getUserCountryCode).not.toHaveBeenCalled();
    expect(configurations.getConfigurationByKey).toHaveBeenCalledWith(
      'representative_portfolio_commission_enabled',
      'CM'
    );
  });

  it('treats a blank agent country as CM', async () => {
    paymentRouting.getUserCountryCode.mockResolvedValue('');
    route(hasura, { ...base(), SumPortfolioAccruals: eligibleRows() });

    await expect(service.closePreviousMonth()).resolves.toBe(1);

    expect(configurations.getConfigurationByKey).toHaveBeenCalledWith(
      'representative_portfolio_commission_enabled',
      'CM'
    );
  });

  it('replaces 1% when the currency has no grid and the flag is on', async () => {
    grids.loadFor.mockResolvedValue(null);
    await expect(
      service.replacesLegacy('CA', 'CAD', new Date('2026-11-02T00:00:00.000+01:00'))
    ).resolves.toBe(true);
  });

  it('replaces 1% when the flag is on and a grid exists', async () => {
    grids.loadFor.mockResolvedValue({ id: 'grid-xaf' });
    await expect(
      service.replacesLegacy('CM', 'XAF', new Date('2026-11-02T00:00:00.000+01:00'))
    ).resolves.toBe(true);
  });

  it('keeps legacy pay in every currency when the flag is off', async () => {
    configurations.getConfigurationByKey.mockResolvedValue({ boolean_value: false, status: 'active' });
    await expect(service.replacesLegacy('CA', 'CAD', new Date('2026-11-02T00:00:00.000Z'))).resolves.toBe(false);
    await expect(service.replacesLegacy('CA', 'XAF', new Date('2026-11-02T00:00:00.000Z'))).resolves.toBe(false);
  });

  function base() {
    return {
      OpenImmediatePortfolioAccruals: { representative_commission_accruals: [] },
      RefundedCreditedPortfolioAccruals: { representative_commission_accruals: [] },
      AgentsInPortfolioPeriod: {
        representative_commission_accruals: [{ agent_id: 'agent-1', currency: 'XAF' }],
      },
      PremiumCloseCandidates: {},
      OpenPortfolioStatements: { representative_commission_statements: [] },
      LoadPortfolioStatement: () => ({
        representative_commission_statements: statement ? [statementRow()] : [],
      }),
      ZeroDeadAccruals: { update_representative_commission_accruals: { affected_rows: 0 } },
      SumPortfolioAccruals: { representative_commission_accruals: [] },
      StatementPortfolioAccruals: { representative_commission_accruals: [] },
      PortfolioRegistrations: { businesses_aggregate: { aggregate: { count: 0 } } },
      ActivationBusinesses: { agents_by_pk: { user_id: 'agent-user' }, businesses: [] },
      PaidPremiumSubjects: { representative_commission_premiums: [] },
      PremiumExists: { representative_commission_premiums: [] },
      AgentSignedAt: { agent_contracts: [] },
      ReferredCouriers: { agents: [] },
      PortfolioAgentAccount: () => ({
        agents_by_pk: { user: { accounts: accountId ? [{ id: accountId }] : [] } },
      }),
      PortfolioAgentUserId: { agents_by_pk: { user_id: 'agent-user' } },
      InsertPortfolioStatement: () => {
        statement = { id: 'stmt-1', status: 'open' };
        return { insert_representative_commission_statements_one: { id: 'stmt-1' } };
      },
      UpdatePortfolioStatement: { update_representative_commission_statements_by_pk: { id: 'stmt-1' } },
      InsertPortfolioHold: { insert_representative_commission_holds_one: { id: 'hold-1' } },
      AttachPortfolioAccruals: { update_representative_commission_accruals: { affected_rows: 1 } },
      CreditPortfolioStatement: () => {
        if (statement) statement = { id: statement.id, status: 'credited' };
        return { update_representative_commission_statements_by_pk: { id: 'stmt-1' } };
      },
      InsertPortfolioPremium: { insert_representative_commission_premiums_one: { id: 'prem-1' } },
      PortfolioHoldRelease: { representative_commission_holds: [] },
      DuePortfolioHolds: { representative_commission_holds: [] },
      ReleasePortfolioHold: { update_representative_commission_holds_by_pk: { id: 'hold-1' } },
    };
  }

  function statementRow() {
    return {
      id: statement?.id,
      status: statement?.status,
      period_start: '2026-09-01',
      gmv_total: 0,
      eligible_total: 0,
      registration_count: 0,
      objective_met: false,
      growth_percent: 0,
      base_amount: 0,
      growth_amount: 0,
      activation_paid: 0,
      fast_start_earned: 0,
      fast_start_paid: 0,
      quarterly_earned: 0,
      quarterly_paid: 0,
      payable_amount: 0,
      hold_amount: 0,
      recruitment_amount: 0,
    };
  }
});

describe('RepresentativeCommissionService hold release', () => {
  const hasura = { executeQuery: jest.fn() };
  const accounts = { registerDepositIfNotExists: jest.fn() };
  const service = new RepresentativeCommissionService(
    hasura as never,
    { getConfigurationByKey: jest.fn(), getGlobalConfigurationByKey: jest.fn() } as never,
    { loadFor: jest.fn() } as never,
    accounts as never,
    { getUserCountryCode: jest.fn() } as never
  );

  beforeEach(() => {
    jest.clearAllMocks();
    accounts.registerDepositIfNotExists.mockImplementation(async (input: { accountId: string }) => ({
      success: input.accountId !== 'acct-a2',
    }));
  });

  it('releases only the hold whose credit succeeded', async () => {
    route(hasura, {
      DuePortfolioHolds: {
        representative_commission_holds: [
          { id: 'h-missing', agent_id: 'a1', currency: 'XAF', remaining: 50 },
          { id: 'h-fail', agent_id: 'a2', currency: 'XAF', remaining: 80 },
          { id: 'h-ok', agent_id: 'a3', currency: 'XAF', remaining: '140' },
        ],
      },
      PortfolioAgentAccount: (vars: { agentId: string }) => ({
        agents_by_pk: {
          user: { accounts: vars.agentId === 'a1' ? [] : [{ id: `acct-${vars.agentId}` }] },
        },
      }),
      ReleasePortfolioHold: { update_representative_commission_holds_by_pk: { id: 'ok' } },
    });
    await expect(service.releaseDueHolds()).resolves.toBe(1);
    const released = named(hasura, 'ReleasePortfolioHold').map((call) => call[1].id);
    expect(released).toEqual(['h-ok']);
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acct-a3', amount: 140 })
    );
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acct-a1' })
    );
  });

  it('marks a zero remaining hold released without moving money', async () => {
    route(hasura, {
      DuePortfolioHolds: {
        representative_commission_holds: [
          { id: 'h-zero', agent_id: 'a3', currency: 'XAF', remaining: null },
        ],
      },
      PortfolioAgentAccount: {
        agents_by_pk: { user: { accounts: [{ id: 'acct-a3' }] } },
      },
      ReleasePortfolioHold: { update_representative_commission_holds_by_pk: { id: 'h-zero' } },
    });
    await expect(service.releaseDueHolds()).resolves.toBe(1);
    expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    expect(named(hasura, 'ReleasePortfolioHold')[0][1]).toEqual({ id: 'h-zero' });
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

function eligibleRows() {
  return {
    representative_commission_accruals: [
      { eligible_amount: '10000', gmv_amount: null, self_purchase: false },
      { eligible_amount: '0', gmv_amount: '0', self_purchase: true },
    ],
  };
}

function selfPurchaseRows() {
  return {
    representative_commission_accruals: [
      { eligible_amount: '10000', gmv_amount: '100000', self_purchase: true },
    ],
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
      agents: [courier('c1'), courier('c2'), courier('c3'), { id: 'c4', agent_contracts: [] }],
    },
    CourierDeliveries: (vars: { agentId: string }) => ({
      orders: [{ completed_at: COURIER_AT[vars.agentId] }],
    }),
    AmbassadorSignups: { businesses: [] },
  };
}

const COURIER_AT: Record<string, string> = {
  c1: '2026-09-02T10:00:00.000Z',
  c2: '2026-09-20T10:00:00.000Z',
  c3: '2026-09-05T10:00:00.000Z',
};

function courier(id: string) {
  return { id, agent_contracts: [{ signed_at: '2026-08-01T00:00:00.000Z' }] };
}

function route(hasura: { executeQuery: jest.Mock }, handlers: Record<string, unknown>) {
  hasura.executeQuery.mockImplementation(async (query: string, vars: unknown) => {
    const name = Object.keys(handlers).find((key) => query.includes(key));
    if (!name) throw new Error(`unexpected query ${query.slice(0, 70)}`);
    const handler = handlers[name];
    return typeof handler === 'function' ? (handler as (input: unknown) => unknown)(vars) : handler;
  });
}

function named(hasura: { executeQuery: jest.Mock }, token: string) {
  return hasura.executeQuery.mock.calls.filter((call) => String(call[0]).includes(token));
}

function insertedStatement(hasura: { executeQuery: jest.Mock }) {
  return named(hasura, 'InsertPortfolioStatement')[0][1].object;
}

function premiumObjects(hasura: { executeQuery: jest.Mock }) {
  return named(hasura, 'InsertPortfolioPremium').map((call) => call[1].object);
}
