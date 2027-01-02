import { WithdrawalRequestsService } from './withdrawal-requests.service';

type Row = Record<string, any>;

/**
 * In-memory Hasura + ledger fake. Balance moves are synchronous check-and-set,
 * like the guarded UPDATE ... WHERE available_balance >= x the real service uses.
 */
class FakeDb {
  accounts: Record<
    string,
    {
      id: string;
      user_id: string;
      currency: string;
      available: number;
      withheld: number;
      active: boolean;
    }
  > = {};
  requests: Row[] = [];
  ledger: Array<{
    account_id: string;
    type: string;
    amount: number;
    reference_id: string;
    key?: string;
  }> = [];
  country: Record<string, string | null> = {};
  systems: Record<string, string[]> = {};
  onboarding: Record<string, string> = {};
  seq = 0;

  addAccount(id: string, user: string, available: number, currency = 'CDF') {
    this.accounts[id] = {
      id,
      user_id: user,
      currency,
      available,
      withheld: 0,
      active: true,
    };
  }

  async executeQuery<T = any>(q: string, v: any = {}): Promise<T> {
    if (q.includes('WithdrawalRequestUserCountry')) {
      return { users_by_pk: { country: this.country[v.userId] ?? null } } as T;
    }
    if (q.includes('WithdrawalRequestAddressCountry')) {
      return {
        businesses: [],
        business_addresses: [],
        client_addresses: [],
        agent_addresses: [],
      } as T;
    }
    if (q.includes('WithdrawalPayoutMarket')) {
      return {
        supported_payment_systems: (this.systems[v.country] ?? []).map(
          (name) => ({ name })
        ),
        country_onboarding_configs: this.onboarding[v.countryText]
          ? [{ payment_rail: this.onboarding[v.countryText] }]
          : [],
      } as T;
    }
    if (q.includes('WithdrawalRequestAccount')) {
      const a = this.accounts[v.id];
      return {
        accounts_by_pk: a
          ? {
              id: a.id,
              user_id: a.user_id,
              currency: a.currency,
              available_balance: a.available,
              withheld_balance: a.withheld,
              is_active: a.active,
            }
          : null,
      } as T;
    }
    if (
      q.includes('WithdrawalRequestById(') ||
      q.includes('query WithdrawalRequestById ')
    ) {
      return {
        withdrawal_requests_by_pk:
          this.requests.find((r) => r.id === v.id) ?? null,
      } as T;
    }
    if (q.includes('WithdrawalRequestByIdem')) {
      return {
        withdrawal_requests: this.requests
          .filter((r) => r.user_id === v.userId && r.idempotency_key === v.key)
          .slice(0, 1),
      } as T;
    }
    if (q.includes('MyWithdrawalRequests')) {
      let rows = this.requests.filter((r) => r.user_id === v.where.user_id._eq);
      if (v.where.account_id)
        rows = rows.filter((r) => r.account_id === v.where.account_id._eq);
      if (v.where.status)
        rows = rows.filter((r) => v.where.status._in.includes(r.status));
      return { withdrawal_requests: rows } as T;
    }
    if (q.includes('WithdrawalRequestLedger')) {
      return {
        account_transactions: this.ledger
          .filter(
            (l) => l.account_id === v.accountId && l.reference_id === v.ref
          )
          .map((l) => ({ transaction_type: l.type })),
      } as T;
    }
    throw new Error('unexpected query ' + q.slice(0, 60));
  }

  async executeMutation<T = any>(q: string, v: any = {}): Promise<T> {
    if (q.includes('InsertWithdrawalRequest')) {
      const o = v.object;
      if (
        o.idempotency_key &&
        this.requests.some(
          (r) =>
            r.user_id === o.user_id && r.idempotency_key === o.idempotency_key
        )
      ) {
        throw new Error('Uniqueness violation. duplicate key value');
      }
      const row = {
        id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, '0')}`,
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        rejection_reason: null,
        payment_reference: null,
        ...o,
      };
      this.requests.push(row);
      return { insert_withdrawal_requests_one: row } as T;
    }
    if (q.includes('DeleteUnreservedWithdrawalRequest')) {
      const before = this.requests.length;
      this.requests = this.requests.filter(
        (r) => !(r.id === v.id && r.status === 'pending')
      );
      return {
        delete_withdrawal_requests: {
          affected_rows: before - this.requests.length,
        },
      } as T;
    }
    if (q.includes('WithdrawalRequestCas')) {
      const row = this.requests.find(
        (r) => r.id === v.id && v.from.includes(r.status)
      );
      if (!row) return { update_withdrawal_requests: { returning: [] } } as T;
      Object.assign(row, v.set);
      return { update_withdrawal_requests: { returning: [row] } } as T;
    }
    throw new Error('unexpected mutation ' + q.slice(0, 60));
  }
}

class FakeAccounts {
  constructor(private db: FakeDb) {}
  pin: { businessId: string; enabled: boolean; hash: string | null } | null =
    null;
  failCapture = false;

  private has(accountId: string, type: string, ref: string) {
    return this.db.ledger.some(
      (l) =>
        l.account_id === accountId && l.type === type && l.reference_id === ref
    );
  }
  async registerHoldIfNotExists(r: any) {
    if (this.has(r.accountId, 'hold', r.referenceId))
      return { success: true, alreadyExists: true };
    const a = this.db.accounts[r.accountId];
    if (a.available < r.amount)
      return {
        success: false,
        error: 'Insufficient funds for this transaction',
      };
    a.available -= r.amount;
    a.withheld += r.amount;
    this.db.ledger.push({
      account_id: r.accountId,
      type: 'hold',
      amount: r.amount,
      reference_id: r.referenceId,
    });
    return { success: true };
  }
  async registerReleaseIfNotExists(r: any) {
    if (this.has(r.accountId, 'release', r.referenceId))
      return { success: true, alreadyExists: true };
    const a = this.db.accounts[r.accountId];
    a.withheld -= r.amount;
    a.available += r.amount;
    this.db.ledger.push({
      account_id: r.accountId,
      type: 'release',
      amount: r.amount,
      reference_id: r.referenceId,
    });
    return { success: true };
  }
  async captureHoldAsWithdrawalIfNotExists(r: any) {
    if (this.has(r.accountId, 'withdrawal', r.referenceId))
      return { success: true, alreadyExists: true };
    if (this.failCapture) return { success: false, error: 'boom' };
    const a = this.db.accounts[r.accountId];
    if (a.withheld < r.amount)
      return {
        success: false,
        error: 'Reserved funds not found for this hold',
      };
    a.withheld -= r.amount;
    this.db.ledger.push({
      account_id: r.accountId,
      type: 'withdrawal',
      amount: r.amount,
      reference_id: r.referenceId,
    });
    return { success: true };
  }
  async getBusinessWithdrawalPinStateByAccountId() {
    return this.pin;
  }
}

const ACC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ADMIN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function setup(
  opts: { country?: string; systems?: string[]; balance?: number } = {}
) {
  const db = new FakeDb();
  db.addAccount(ACC, USER, opts.balance ?? 10000);
  db.country[USER] = opts.country ?? 'CD';
  db.systems = {
    CD: [],
    CM: ['orange'],
    CA: ['stripe'],
    TG: ['fedapay'],
    ...(opts.systems ? { [opts.country ?? 'CD']: opts.systems } : {}),
  };
  db.onboarding = { CA: 'stripe', CD: 'cash_only' };
  const accounts = new FakeAccounts(db);
  const notifications = {
    notifyAdminsWithdrawalRequestCreated: jest
      .fn()
      .mockResolvedValue(undefined),
    notifyWithdrawalRequestStatus: jest.fn().mockResolvedValue(undefined),
  };
  const pin = { verifyPin: jest.fn((_b: string, p: string) => p === '1234') };
  const config = { get: jest.fn(() => ({ enabledCountries: ['CA', 'US'] })) };
  const service = new WithdrawalRequestsService(
    db as any,
    accounts as any,
    config as any,
    pin as any,
    notifications as any
  );
  return { db, accounts, notifications, pin, service };
}

const base = {
  accountId: ACC,
  amount: 5000,
  payoutMethod: 'bank_transfer',
  payoutDetails: 'Bank ABC, account 123456',
};

describe('WithdrawalRequestsService market mode', () => {
  it('uses manual_request when the market has no active payout provider', async () => {
    const { service } = setup({ country: 'CD' });
    expect((await service.resolvePayoutModeForUser(USER)).mode).toBe(
      'manual_request'
    );
  });
  it('keeps mobile_money where a Mobile Money provider is active (incl. TG FedaPay)', async () => {
    expect(
      (await setup({ country: 'CM' }).service.resolvePayoutModeForUser(USER))
        .mode
    ).toBe('mobile_money');
    expect(
      (await setup({ country: 'TG' }).service.resolvePayoutModeForUser(USER))
        .mode
    ).toBe('mobile_money');
  });
  it('keeps stripe for Stripe markets', async () => {
    expect(
      (await setup({ country: 'CA' }).service.resolvePayoutModeForUser(USER))
        .mode
    ).toBe('stripe');
  });
  it('keeps mobile_money when the country is unknown', async () => {
    const { service, db } = setup();
    db.country[USER] = null;
    expect((await service.resolvePayoutModeForUser(USER)).mode).toBe(
      'mobile_money'
    );
  });
  it('switches to manual when a Mobile Money market deactivates all providers', async () => {
    const { service } = setup({ country: 'CM', systems: [] });
    expect((await service.resolvePayoutModeForUser(USER)).mode).toBe(
      'manual_request'
    );
  });
});

describe('WithdrawalRequestsService create', () => {
  it('reserves the amount (available -> withheld) and notifies admins', async () => {
    const { service, db, notifications } = setup();
    const row = await service.create(USER, base);
    expect(row.status).toBe('pending');
    expect(db.accounts[ACC].available).toBe(5000);
    expect(db.accounts[ACC].withheld).toBe(5000);
    expect(
      notifications.notifyAdminsWithdrawalRequestCreated
    ).toHaveBeenCalledTimes(1);
  });

  it('refuses markets with an automated payout', async () => {
    const { service, db } = setup({ country: 'CM' });
    await expect(service.create(USER, base)).rejects.toMatchObject({
      response: { error: 'AUTOMATED_PAYOUT_AVAILABLE' },
    });
    expect(db.accounts[ACC].available).toBe(10000);
  });

  it("refuses another user's account", async () => {
    const { service } = setup();
    await expect(service.create(OTHER, base)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('enforces the minimum amount', async () => {
    const { service } = setup();
    await expect(
      service.create(USER, { ...base, amount: 100 })
    ).rejects.toMatchObject({ response: { error: 'MIN_WITHDRAW_AMOUNT' } });
  });

  it('rejects amounts above the available balance and leaves no request', async () => {
    const { service, db } = setup({ balance: 1000 });
    await expect(service.create(USER, base)).rejects.toMatchObject({
      response: { error: 'INSUFFICIENT_FUNDS' },
    });
    expect(db.requests).toHaveLength(0);
  });

  it('enforces the business withdrawal PIN when enabled', async () => {
    const { service, accounts } = setup();
    accounts.pin = { businessId: 'biz', enabled: true, hash: 'h' };
    await expect(service.create(USER, base)).rejects.toMatchObject({
      response: { error: 'WITHDRAWAL_PIN_REQUIRED' },
    });
    await expect(
      service.create(USER, { ...base, withdrawalPin: '9999' })
    ).rejects.toMatchObject({ response: { error: 'INVALID_WITHDRAWAL_PIN' } });
    const ok = await service.create(USER, { ...base, withdrawalPin: '1234' });
    expect(ok.status).toBe('pending');
  });

  it('is idempotent on the idempotency key', async () => {
    const { service, db } = setup();
    const a = await service.create(USER, { ...base, idempotencyKey: 'k1' });
    const b = await service.create(USER, { ...base, idempotencyKey: 'k1' });
    expect(b.id).toBe(a.id);
    expect(db.requests).toHaveLength(1);
    expect(db.accounts[ACC].withheld).toBe(5000);
  });

  it('rejects reuse of an idempotency key for a different amount', async () => {
    const { service, db } = setup();
    await service.create(USER, { ...base, idempotencyKey: 'k1' });
    await expect(
      service.create(USER, { ...base, amount: 4000, idempotencyKey: 'k1' })
    ).rejects.toMatchObject({ response: { error: 'IDEMPOTENCY_KEY_REUSED' } });
    expect(db.requests).toHaveLength(1);
    expect(db.accounts[ACC].withheld).toBe(5000);
  });

  it('refuses an inactive wallet and an unknown payout method', async () => {
    const { service, db } = setup();
    db.accounts[ACC].active = false;
    await expect(service.create(USER, base)).rejects.toMatchObject({
      status: 404,
      response: { error: 'ACCOUNT_NOT_FOUND' },
    });
    db.accounts[ACC].active = true;
    await expect(
      service.create(USER, { ...base, payoutMethod: 'crypto' })
    ).rejects.toMatchObject({ response: { error: 'INVALID_PAYOUT_METHOD' } });
  });

  it('prevents double-spend when concurrent requests exceed the balance', async () => {
    const { service, db } = setup({ balance: 6000 });
    const results = await Promise.allSettled([
      service.create(USER, { ...base, amount: 4000 }),
      service.create(USER, { ...base, amount: 4000 }),
      service.create(USER, { ...base, amount: 4000 }),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    expect(ok).toHaveLength(1);
    expect(db.accounts[ACC].available).toBe(2000);
    expect(db.accounts[ACC].withheld).toBe(4000);
    expect(db.requests.filter((r) => r.status === 'pending')).toHaveLength(1);
  });
});

it('does not require an account phone, but a mobile wallet payout needs a phone in the details', async () => {
  const { service } = setup();
  const bank = await service.create(USER, base);
  expect(bank.status).toBe('pending');
  await expect(
    service.create(USER, {
      ...base,
      payoutMethod: 'mobile_wallet',
      payoutDetails: 'my wallet',
    })
  ).rejects.toMatchObject({ response: { error: 'PAYOUT_PHONE_REQUIRED' } });
  const wallet = await service.create(USER, {
    ...base,
    amount: 1000,
    payoutMethod: 'mobile_wallet',
    payoutDetails: '+243 81 234 5678',
  });
  expect(wallet.status).toBe('pending');
});

it('releases the hold when the request is cancelled while it is being reserved', async () => {
  const { service, db, accounts } = setup();
  const original = accounts.registerHoldIfNotExists.bind(accounts);
  accounts.registerHoldIfNotExists = async (r: any) => {
    const res = await original(r);
    // The owner cancels after the insert but before the hold lands.
    const row = db.requests.find((x) => x.id === r.referenceId)!;
    row.status = 'cancelled';
    return res;
  };
  const row = await service.create(USER, base);
  expect(row.status).toBe('cancelled');
  expect(db.accounts[ACC].available).toBe(10000);
  expect(db.accounts[ACC].withheld).toBe(0);
});

it('country-scoped admins cannot act on requests from other countries', async () => {
  const { service, db } = setup();
  const row = await service.create(USER, base);
  db.requests[0].country_code = 'CD';
  const scope = { all: false, countries: ['BJ'], states: [] } as any;
  await expect(service.approve(ADMIN, row.id, scope)).rejects.toMatchObject({
    status: 404,
  });
  const ok = await service.approve(ADMIN, row.id, {
    all: false,
    countries: ['CD'],
    states: [],
  } as any);
  expect(ok.status).toBe('approved');
});

describe('WithdrawalRequestsService lifecycle', () => {
  it('cancel by owner releases the reservation; others cannot cancel', async () => {
    const { service, db } = setup();
    const row = await service.create(USER, base);
    await expect(service.cancelByUser(OTHER, row.id)).rejects.toMatchObject({
      status: 404,
    });
    const cancelled = await service.cancelByUser(USER, row.id);
    expect(cancelled.status).toBe('cancelled');
    expect(db.accounts[ACC].available).toBe(10000);
    expect(db.accounts[ACC].withheld).toBe(0);
  });

  it('cannot cancel once approved', async () => {
    const { service } = setup();
    const row = await service.create(USER, base);
    await service.approve(ADMIN, row.id);
    await expect(service.cancelByUser(USER, row.id)).rejects.toMatchObject({
      response: { error: 'REQUEST_NOT_PENDING' },
    });
  });

  it('reject releases funds once, even if retried', async () => {
    const { service, db } = setup();
    const row = await service.create(USER, base);
    await service.reject(ADMIN, row.id, 'Invalid bank details');
    await service.reject(ADMIN, row.id, 'Invalid bank details');
    expect(db.accounts[ACC].available).toBe(10000);
    expect(db.accounts[ACC].withheld).toBe(0);
    expect(db.ledger.filter((l) => l.type === 'release')).toHaveLength(1);
  });

  it('refuses approval and mark-paid when the hold is missing', async () => {
    const { service, db } = setup();
    const pending = await service.create(USER, base);
    db.ledger = db.ledger.filter((l) => l.reference_id !== pending.id);
    db.accounts[ACC].available = 10000;
    db.accounts[ACC].withheld = 0;
    await expect(service.approve(ADMIN, pending.id)).rejects.toMatchObject({
      response: { error: 'FUNDS_NOT_RESERVED' },
    });

    const held = await service.create(USER, { ...base, amount: 2000 });
    await service.approve(ADMIN, held.id);
    db.ledger = db.ledger.filter((l) => l.reference_id !== held.id);
    await expect(
      service.markPaid(ADMIN, held.id, 'REF-MISSING')
    ).rejects.toMatchObject({ response: { error: 'FUNDS_NOT_RESERVED' } });
    expect(db.requests.find((r) => r.id === held.id)?.status).toBe('approved');
  });

  it('requires approval before marking paid', async () => {
    const { service } = setup();
    const row = await service.create(USER, base);
    await expect(
      service.markPaid(ADMIN, row.id, 'REF-1')
    ).rejects.toMatchObject({ response: { error: 'INVALID_STATUS' } });
  });

  it('mark paid captures the hold as a withdrawal without touching available', async () => {
    const { service, db, notifications } = setup();
    const row = await service.create(USER, base);
    await service.approve(ADMIN, row.id);
    const paid = await service.markPaid(ADMIN, row.id, 'REF-1', 'sent by bank');
    expect(paid.status).toBe('paid');
    expect(paid.payment_reference).toBe('REF-1');
    expect(db.accounts[ACC].available).toBe(5000);
    expect(db.accounts[ACC].withheld).toBe(0);
    expect(db.ledger.filter((l) => l.type === 'withdrawal')).toHaveLength(1);
    expect(db.ledger.filter((l) => l.type === 'release')).toHaveLength(0);
    await service.markPaid(ADMIN, row.id, 'REF-1');
    expect(db.ledger.filter((l) => l.type === 'withdrawal')).toHaveLength(1);
    expect(db.accounts[ACC].withheld).toBe(0);
    const statuses = notifications.notifyWithdrawalRequestStatus.mock.calls.map(
      (c: any[]) => c[0].status
    );
    expect(statuses.filter((s: string) => s === 'paid')).toHaveLength(1);
  });

  it('concurrent mark paid and reject: exactly one wins', async () => {
    const { service, db } = setup();
    const row = await service.create(USER, base);
    await service.approve(ADMIN, row.id);
    const results = await Promise.allSettled([
      service.markPaid(ADMIN, row.id, 'REF-2'),
      service.reject(ADMIN, row.id, 'Duplicate request'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const final = db.requests[0].status;
    if (final === 'paid') {
      expect(db.accounts[ACC].available).toBe(5000);
      expect(db.ledger.some((l) => l.type === 'release')).toBe(false);
    } else {
      expect(final).toBe('rejected');
      expect(db.accounts[ACC].available).toBe(10000);
      expect(db.ledger.some((l) => l.type === 'withdrawal')).toBe(false);
    }
    expect(db.accounts[ACC].withheld).toBe(0);
  });

  it('retries the ledger capture when it failed after the paid transition', async () => {
    const { service, db, accounts } = setup();
    const row = await service.create(USER, base);
    await service.approve(ADMIN, row.id);
    accounts.failCapture = true;
    await expect(
      service.markPaid(ADMIN, row.id, 'REF-3')
    ).rejects.toMatchObject({ response: { error: 'LEDGER_CAPTURE_FAILED' } });
    expect(db.requests[0].status).toBe('paid');
    accounts.failCapture = false;
    await service.markPaid(ADMIN, row.id, 'REF-3');
    expect(db.accounts[ACC].withheld).toBe(0);
    expect(db.ledger.filter((l) => l.type === 'withdrawal')).toHaveLength(1);
  });

  it('reconciles a stale pending request whose reservation never happened', async () => {
    const { service, db } = setup({ balance: 1000 });
    db.requests.push({
      id: '00000000-0000-4000-8000-000000000099',
      account_id: ACC,
      user_id: USER,
      amount: 5000,
      currency: 'CDF',
      status: 'pending',
      created_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    });
    const rows = await service.listForUser(USER);
    expect(rows[0].status).toBe('cancelled');
    expect(db.accounts[ACC].available).toBe(1000);
  });
});
