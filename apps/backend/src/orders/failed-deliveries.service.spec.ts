jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { FailedDeliveriesService } from './failed-deliveries.service';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';

jest.mock('../common/utils/money-alert.util', () => ({
  reportMoneyAnomaly: jest.fn(),
}));


function createService() {
  const getUser = jest.fn();
  const executeQuery = jest.fn();
  const executeMutation = jest.fn();
  const getAccount = jest.fn();
  const registerTransaction = jest.fn().mockResolvedValue({ success: true });
  const registerWithdrawalIfNotExists = jest.fn().mockResolvedValue({ success: true });
  const updateReservedQuantities = jest.fn().mockResolvedValue(undefined);
  const initiateOrderRefund = jest.fn().mockResolvedValue({ success: true, message: 'ok' });
  const getTransactionByEntityId = jest.fn().mockResolvedValue(null);
  const service = new FailedDeliveriesService(
    { getUser } as never,
    { executeQuery, executeMutation, getAccount } as never,
    { registerTransaction, registerWithdrawalIfNotExists } as never,
    { updateReservedQuantities } as never,
    { initiateOrderRefund } as never,
    { getTransactionByEntityId } as never
  );
  return {
    service,
    executeQuery,
    executeMutation,
    getAccount,
    registerTransaction,
    registerWithdrawalIfNotExists,
    updateReservedQuantities,
    initiateOrderRefund,
    getTransactionByEntityId,
  };
}

const packLine = {
  id: 'oi-1',
  business_inventory_id: 'inv-1',
  item_variant_id: 'var-pack',
  quantity: 1,
  variant_snapshot: { quantity: 12 },
};

function failedDeliveryRow(overrides?: Record<string, unknown>) {
  return {
    id: 'fd-1',
    status: 'pending',
    order: {
      id: 'order-1',
      order_number: 'RS-1',
      current_status: 'failed',
      currency: 'XAF',
      business_id: 'biz-1',
      business_location_id: 'loc-1',
      client: { user: { id: 'client-user' } },
      assigned_agent: { user: { id: 'agent-user' } },
      business: { user_id: 'biz-user' },
      order_items: [packLine],
      ...overrides,
    },
  };
}

describe('FailedDeliveriesService item-fault restore', () => {
  it('loads pack snapshot fields used to release reserved stock', async () => {
    const { service, executeQuery } = createService();
    executeQuery.mockResolvedValue({
      failed_deliveries: [failedDeliveryRow()],
    });

    await service.getFailedDelivery('order-1', { skipAuth: true });

    const query = String(executeQuery.mock.calls[0][0]);
    expect(query).toContain('variant_snapshot');
    expect(query).toContain('item_variant_id');
    expect(query).toContain('business_inventory_id');
  });

  it('releases reserved base units instead of reserving again', async () => {
    const {
      service,
      executeQuery,
      executeMutation,
      getAccount,
      updateReservedQuantities,
    } = createService();
    executeQuery
      .mockResolvedValueOnce({ failed_deliveries: [failedDeliveryRow()] })
      .mockResolvedValueOnce({
        order_holds: [
          {
            id: 'hold-1',
            client_hold_amount: 0,
            agent_hold_amount: 0,
            delivery_fees: 0,
          },
        ],
      });
    executeMutation.mockResolvedValue({
      update_failed_deliveries: { affected_rows: 1 },
    });
    getAccount.mockResolvedValue({ id: 'acct-1' });

    await service.resolveFailedDelivery(
      'order-1',
      {
        resolution_type: 'item_fault',
        outcome: 'Item returned to shelf',
        restore_inventory: true,
      },
      { userId: 'biz-user', businessId: 'biz-1', locationId: 'loc-1' }
    );

    expect(updateReservedQuantities).toHaveBeenCalledWith(
      [packLine],
      'decrement'
    );
    expect(updateReservedQuantities).not.toHaveBeenCalledWith(
      expect.anything(),
      'increment'
    );
  });

  it('leaves reserved stock untouched when restore is declined', async () => {
    const { service, executeQuery, executeMutation, updateReservedQuantities } =
      createService();
    executeQuery
      .mockResolvedValueOnce({ failed_deliveries: [failedDeliveryRow()] })
      .mockResolvedValueOnce({
        order_holds: [
          {
            id: 'hold-1',
            client_hold_amount: 0,
            agent_hold_amount: 0,
            delivery_fees: 0,
          },
        ],
      });
    executeMutation.mockResolvedValue({
      update_failed_deliveries: { affected_rows: 1 },
    });

    await service.resolveFailedDelivery(
      'order-1',
      {
        resolution_type: 'item_fault',
        outcome: 'Item discarded',
        restore_inventory: false,
      },
      { userId: 'biz-user', businessId: 'biz-1', locationId: 'loc-1' }
    );

    expect(updateReservedQuantities).not.toHaveBeenCalled();
  });
});

describe('FailedDeliveriesService location scope', () => {
  it('lists failed deliveries for one assigned location', async () => {
    const { service, executeQuery } = createService();
    executeQuery.mockResolvedValue({ failed_deliveries: [] });

    await service.getFailedDeliveriesForLocation('biz-1', 'loc-1', {
      status: 'pending',
    });

    const [query, variables] = executeQuery.mock.calls[0];
    expect(String(query)).toContain('business_location_id: {_eq: $locationId}');
    expect(variables).toMatchObject({
      businessId: 'biz-1',
      locationId: 'loc-1',
      status: 'pending',
    });
  });

  it('hides a failed delivery from another assigned location', async () => {
    const { service, executeQuery } = createService();
    executeQuery.mockResolvedValue({
      failed_deliveries: [
        failedDeliveryRow({ business_location_id: 'loc-other' }),
      ],
    });

    await expect(
      service.getFailedDeliveryForActor('order-1', {
        userId: 'delegate-1',
        businessId: 'biz-1',
        locationId: 'loc-1',
      })
    ).rejects.toMatchObject({ status: 403 });
  });

  it('does not resolve a failed delivery from another assigned location', async () => {
    const { service, executeQuery, executeMutation } = createService();
    executeQuery.mockResolvedValue({
      failed_deliveries: [
        failedDeliveryRow({ business_location_id: 'loc-other' }),
      ],
    });

    await expect(
      service.resolveFailedDelivery(
        'order-1',
        { resolution_type: 'item_fault', outcome: 'Returned' },
        { userId: 'delegate-1', businessId: 'biz-1', locationId: 'loc-1' }
      )
    ).rejects.toMatchObject({ status: 403 });
    expect(executeMutation).not.toHaveBeenCalled();
  });
});

describe('FailedDeliveriesService client-fault fee', () => {
  // items after discounts 1000 (total 1500 = 1000 + delivery 400 + 100, no tax) => 30% = 300
  const FEE = 300;
  const FEE_ORDER = {
    total_amount: 1500,
    base_delivery_fee: 400,
    per_km_delivery_fee: 100,
    delivery_fee_waived: false,
    tax_amount: 0,
    delivery_address: { country: 'Cameroon' },
  };
  const clientAccount = (available: number) => ({
    id: 'client-acc',
    available_balance: available,
  });

  function setup(opts: {
    clientAvailable: number;
    order?: Record<string, unknown>;
    hold?: Record<string, unknown>;
    debitResult?: { success: boolean; error?: string };
    feeRows?: Array<{ country_code: string | null; number_value: number | null }> | Error;
  }) {
    const feeQueries: any[] = [];
    const mocks = createService();
    const {
      service,
      executeQuery,
      executeMutation,
      getAccount,
      registerTransaction,
    } = mocks;
    executeQuery.mockImplementation(async (query: string, vars?: any) => {
      if (query.includes('FeePercentRows')) {
        feeQueries.push(vars);
        if (opts.feeRows instanceof Error) throw opts.feeRows;
        return { application_configurations: opts.feeRows ?? [{ country_code: 'CM', number_value: 30 }] };
      }
      if (query.includes('GetFailedDelivery(')) {
        return { failed_deliveries: [failedDeliveryRow({ ...FEE_ORDER, ...opts.order })] };
      }
      return {
        order_holds: [
          {
            id: 'hold-1',
            client_hold_amount: 1000,
            agent_hold_amount: 0,
            delivery_fees: 0,
            currency: 'XAF',
            ...opts.hold,
          },
        ],
      };
    });
    executeMutation.mockResolvedValue({ update_failed_deliveries: { affected_rows: 1 } });
    getAccount.mockImplementation(async (userId: string) => {
      if (userId === 'client-user') return clientAccount(opts.clientAvailable);
      if (userId === 'agent-user') return { id: 'agent-acc' };
      return { id: 'biz-acc' };
    });
    registerTransaction.mockImplementation(async (req: any) =>
      req.accountId === 'client-acc' && req.transactionType === 'withdrawal' && opts.debitResult
        ? opts.debitResult
        : { success: true }
    );
    return { ...mocks, feeQueries };
  }

  const anomaly = reportMoneyAnomaly as jest.Mock;
  beforeEach(() => anomaly.mockClear());
  const anomalyMarkers = () => anomaly.mock.calls.map((c) => c[1]);

  const resolve = (service: FailedDeliveriesService) =>
    service.resolveFailedDelivery(
      'order-1',
      { resolution_type: 'client_fault', outcome: 'no show' },
      { userId: 'u1', businessId: 'biz-1' } as never
    );

  const calls = (registerTransaction: jest.Mock, accountId: string, type: string) =>
    registerTransaction.mock.calls
      .map(([r]) => r)
      .filter((r) => r.accountId === accountId && r.transactionType === type);

  it('charges the full fee and splits it 50/50 when the wallet covers it', async () => {
    const { service, registerTransaction } = setup({ clientAvailable: 1000 });
    const result: any = await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')).toEqual([
      expect.objectContaining({ amount: 300, referenceId: 'order-1' }),
    ]);
    expect(calls(registerTransaction, 'agent-acc', 'deposit')[0].amount).toBe(150);
    expect(calls(registerTransaction, 'biz-acc', 'deposit')[0].amount).toBe(150);
    expect(result.client_fee_shortfall).toBeUndefined();
    expect(anomaly).not.toHaveBeenCalled();
  });

  it('fee is 30% of the item subtotal after discounts, not the flat 200 and not the total', async () => {
    const { service, registerTransaction, feeQueries } = setup({ clientAvailable: 5000 });
    await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')[0].amount).toBe(300);
    expect(feeQueries[0]).toEqual({ key: 'failed_delivery_fee_percent', country: 'CM' });
  });

  it('excludes tax and does not subtract a waived delivery fee', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 5000,
      order: { total_amount: 1100, delivery_fee_waived: true, tax_amount: 100 },
    });
    await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')[0].amount).toBe(300);
  });

  it('replays client-fault legs with the same once-only keys', async () => {
    const { service, registerTransaction } = setup({ clientAvailable: 5000 });
    const order = {
      ...FEE_ORDER,
      id: 'order-1',
      order_number: 'RS-1',
      currency: 'XAF',
      client: { user: { id: 'client-user' } },
      assigned_agent: { user: { id: 'agent-user' } },
      business: { user_id: 'biz-user' },
    };
    const hold = {
      client_hold_amount: 1000,
      agent_hold_amount: 200,
      delivery_fees: 0,
    };
    await (service as any).resolveClientFault(order, hold);
    await (service as any).resolveClientFault(order, hold);
    const keys = registerTransaction.mock.calls.map(
      (call) => call[0].idempotencyKey as string
    );
    expect(keys.every(Boolean)).toBe(true);
    const half = keys.length / 2;
    expect(keys.slice(half)).toEqual(keys.slice(0, half));
    expect(keys).toContain('failed-delivery:client-fault:fee:order-1');
  });

  it('excludes the service fee from the client-fault base', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 5000,
      order: { total_amount: 1600, service_fee: 100 },
    });
    await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')[0].amount).toBe(300);
  });

  it('missing percent row => 30% default with failed_delivery_fee_config_missing error log', async () => {
    const { service, registerTransaction } = setup({ clientAvailable: 5000, feeRows: [] });
    const errorSpy = jest.spyOn((service as any).logger, 'error').mockImplementation();
    await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')[0].amount).toBe(300);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('failed_delivery_fee_config_missing')
    );
  });

  it('an explicit 0% row charges nothing and credits nobody', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 5000,
      feeRows: [{ country_code: 'CM', number_value: 0 }],
    });
    const result: any = await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')).toHaveLength(0);
    expect(calls(registerTransaction, 'agent-acc', 'deposit')).toHaveLength(0);
    expect(result.client_fee_shortfall).toBeUndefined();
    expect(anomaly).not.toHaveBeenCalled();
  });

  it('a config read error aborts before any ledger movement', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 5000,
      feeRows: new Error('hasura down'),
    });
    await expect(resolve(service)).rejects.toThrow('hasura down');
    expect(registerTransaction).not.toHaveBeenCalled();
  });

  it('releases the held funds before debiting the fee from the released balance', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 1000,
      hold: { client_hold_amount: 300, delivery_fees: 100 },
    });
    await resolve(service);
    const seq = registerTransaction.mock.calls
      .map(([r]) => r)
      .filter((r) => r.accountId === 'client-acc')
      .map((r) => `${r.transactionType}:${r.amount}`);
    expect(seq).toEqual(['release:300', 'release:100', 'withdrawal:300']);
    expect(anomaly).not.toHaveBeenCalled();
  });

  it('credits only what was debited when the wallet cannot cover the fee', async () => {
    const { service, registerTransaction, executeMutation } = setup({
      clientAvailable: 50,
    });
    const result: any = await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')[0].amount).toBe(50);
    expect(calls(registerTransaction, 'agent-acc', 'deposit')[0].amount).toBe(25);
    expect(calls(registerTransaction, 'biz-acc', 'deposit')[0].amount).toBe(25);
    expect(result.client_fee_shortfall).toBe(250);
    const update = executeMutation.mock.calls.at(-1)?.[1].updates;
    expect(update.status).toBe('completed');
    expect(update.outcome).toContain('shortfall not collected: 250 XAF');
    expect(anomalyMarkers()).toEqual(['failed_delivery_fee_shortfall']);
    expect(anomaly.mock.calls[0][2]).toContain('should be impossible');
  });

  it('credits nobody when the client has no funds', async () => {
    const { service, registerTransaction } = setup({ clientAvailable: 0 });
    const result: any = await resolve(service);
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')).toHaveLength(0);
    expect(calls(registerTransaction, 'agent-acc', 'deposit')).toHaveLength(0);
    expect(calls(registerTransaction, 'biz-acc', 'deposit')).toHaveLength(0);
    expect(result.client_fee_shortfall).toBe(FEE);
    expect(anomalyMarkers()).toContain('failed_delivery_fee_shortfall');
  });

  it('credits nobody when the debit itself is rejected', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 1000,
      debitResult: { success: false, error: 'Insufficient funds for this transaction' },
    });
    const result: any = await resolve(service);
    expect(calls(registerTransaction, 'agent-acc', 'deposit')).toHaveLength(0);
    expect(calls(registerTransaction, 'biz-acc', 'deposit')).toHaveLength(0);
    expect(result.client_fee_shortfall).toBe(FEE);
    expect(anomalyMarkers()).toEqual([
      'failed_delivery_fee_debit_failed',
      'failed_delivery_fee_shortfall',
    ]);
  });

  it('reports an anomaly when the fee exceeds the funds held for the order', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 1000,
      hold: { client_hold_amount: 0, delivery_fees: 50 },
    });
    const result: any = await resolve(service);
    expect(anomalyMarkers()).toEqual(['failed_delivery_fee_hold_insufficient']);
    // wallet could still cover it, so the fee is collected in full
    expect(calls(registerTransaction, 'client-acc', 'withdrawal')[0].amount).toBe(300);
    expect(result.client_fee_shortfall).toBeUndefined();
  });

  it('reports an anomaly when releasing the hold fails', async () => {
    const { service, registerTransaction } = setup({ clientAvailable: 1000 });
    registerTransaction.mockImplementation(async (req: any) =>
      req.transactionType === 'release'
        ? { success: false, error: 'nope' }
        : { success: true }
    );
    await resolve(service);
    expect(anomalyMarkers()).toEqual(['failed_delivery_hold_release_failed']);
  });

  it('gives the whole collected amount to the business when no agent is assigned', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 1000,
      order: { assigned_agent: null },
    });
    await resolve(service);
    expect(calls(registerTransaction, 'agent-acc', 'deposit')).toHaveLength(0);
    expect(calls(registerTransaction, 'biz-acc', 'deposit')[0].amount).toBe(150);
  });

  it('does not lose a cent on odd partial amounts', async () => {
    const { service, registerTransaction } = setup({ clientAvailable: 0.05 });
    await resolve(service);
    const agent = calls(registerTransaction, 'agent-acc', 'deposit')[0].amount;
    const biz = calls(registerTransaction, 'biz-acc', 'deposit')[0].amount;
    expect(Number((agent + biz).toFixed(2))).toBe(0.05);
  });

  it('still releases the client delivery-fee hold before charging', async () => {
    const { service, registerTransaction } = setup({
      clientAvailable: 1000,
      hold: { client_hold_amount: 0, delivery_fees: 500 },
    });
    await resolve(service);
    const types = registerTransaction.mock.calls.map(([r]) => r.transactionType);
    expect(anomaly).not.toHaveBeenCalled();
    expect(types.indexOf('release')).toBeLessThan(types.indexOf('withdrawal'));
  });
});

describe('FailedDeliveriesService agent fault: one atomic forfeit to the business (QA F2/F1)', () => {
  const order = {
    id: 'order-1',
    order_number: 'RS-1',
    currency: 'XAF',
    client: { user: { id: 'client-user' } },
    assigned_agent: { user: { id: 'agent-user' } },
    business: { user_id: 'biz-user' },
  };
  const hold = { client_hold_amount: 0, agent_hold_amount: 700, delivery_fees: 0 };
  function world(forfeited: number | Error, existingForfeit: number | null = null) {
    const w = createService();
    w.getAccount.mockImplementation(async (userId: string) => ({ id: `acct-${userId}` }));
    w.executeMutation.mockImplementation(async (q: string) => {
      if (!q.includes('ForfeitAgentOrderHold')) return {};
      if (forfeited instanceof Error) throw forfeited;
      return { forfeit_agent_order_hold: forfeited > 0 ? [{ id: 'tx', amount: forfeited }] : [] };
    });
    w.executeQuery.mockImplementation(async (q: string) =>
      q.includes('FindTransactionByIdempotencyKey')
        ? { account_transactions: existingForfeit === null ? [] : [{ amount: existingForfeit }] }
        : {}
    );
    w.registerTransaction.mockResolvedValue({ success: true });
    (reportMoneyAnomaly as jest.Mock).mockClear();
    return w;
  }
  const forfeitCalls = (w: ReturnType<typeof world>) =>
    w.executeMutation.mock.calls.filter(([q]: any) => q.includes('ForfeitAgentOrderHold')).map(([, v]: any) => v);
  const shortAlerts = () =>
    (reportMoneyAnomaly as jest.Mock).mock.calls.filter((c) => c[1] === 'agent_fault_compensation_short');

  it('full: ONE forfeit call (agent account -> business account, cap 700); no separate debit or deposit', async () => {
    const w = world(700);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(forfeitCalls(w)).toEqual([
      expect.objectContaining({ agentAccountId: 'acct-agent-user', businessAccountId: 'acct-biz-user', orderId: 'order-1', cap: 700 }),
    ]);
    expect(w.registerTransaction).not.toHaveBeenCalled();
    expect(shortAlerts()).toHaveLength(0);
  });

  it('partial: 300 forfeited -> alert expected 700 / actual 300 (after the F1 re-check)', async () => {
    const w = world(300, 300);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(shortAlerts()).toEqual([
      [expect.anything(), 'agent_fault_compensation_short', expect.stringContaining('expected=700 actual=300'), expect.objectContaining({ expected: 700, actual: 300 })],
    ]);
  });

  it('zero: nothing forfeited -> alert (expected 700 / actual 0)', async () => {
    const w = world(0);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(shortAlerts()[0][3]).toMatchObject({ expected: 700, actual: 0 });
  });

  it('F1: the call saw 0 but the forfeit row (by key) holds 700 (a concurrent duplicate won) -> no false alert', async () => {
    const w = world(0, 700);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(shortAlerts()).toHaveLength(0);
    expect(w.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('FindTransactionByIdempotencyKey'),
      { keys: ['failed-delivery:agent-fault:agent-forfeit:order-1'] }
    );
  });

  it('F1: no re-check when the forfeit already covered the full amount', async () => {
    const w = world(700);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(w.executeQuery).not.toHaveBeenCalledWith(expect.stringContaining('FindTransactionByIdempotencyKey'), expect.anything());
  });

  it('the function fails -> hold-release-failed alert and a short alert, nothing else written', async () => {
    const w = world(new Error('agent_hold_release_withheld_short: x'));
    await (w.service as any).resolveAgentFault(order, hold);
    const markers = (reportMoneyAnomaly as jest.Mock).mock.calls.map((c) => c[1]);
    expect(markers).toEqual(['agent_hold_release_failed', 'agent_fault_compensation_short']);
    expect(w.registerTransaction).not.toHaveBeenCalled();
  });

  it('a Hasura numeric string "700.00" is a full forfeit (no short alert)', async () => {
    const w = world('700.00' as unknown as number);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(shortAlerts()).toHaveLength(0);
    expect(forfeitCalls(w)[0].cap).toBe(700);
  });

  it('a Hasura numeric string "300.50" alerts the rounded shortfall, not NaN', async () => {
    const w = world('300.50' as unknown as number);
    await (w.service as any).resolveAgentFault(order, hold);
    expect(shortAlerts()[0][3]).toMatchObject({ expected: 700, actual: 300.5 });
  });

  it('a non-Error forfeit rejection is alerted with that text', async () => {
    const w = createService();
    w.getAccount.mockImplementation(async (userId: string) => ({ id: `acct-${userId}` }));
    w.executeMutation.mockImplementation(async (q: string) => {
      if (q.includes('ForfeitAgentOrderHold')) throw 'db down';
      return {};
    });
    w.executeQuery.mockResolvedValue({ account_transactions: [] });
    (reportMoneyAnomaly as jest.Mock).mockClear();
    await (w.service as any).resolveAgentFault(order, hold);
    const calls = (reportMoneyAnomaly as jest.Mock).mock.calls;
    expect(calls.map((c) => c[1])).toEqual(['agent_hold_release_failed', 'agent_fault_compensation_short']);
    expect(calls[0][2]).toContain('db down');
  });

  it('no business on the order: nothing is taken from the agent, alert', async () => {
    const w = world(700);
    await (w.service as any).resolveAgentFault({ ...order, business: null }, hold);
    expect(forfeitCalls(w)).toEqual([]);
    expect(shortAlerts()[0][2]).toContain('no business account');
  });
});
