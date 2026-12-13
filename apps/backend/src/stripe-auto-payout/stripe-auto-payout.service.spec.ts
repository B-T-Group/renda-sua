jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../accounts/accounts.service', () => ({
  AccountsService: class AccountsService {},
}));
jest.mock('../stripe-payments/stripe-connect.service', () => ({
  STRIPE_CONNECT_PAYOUT_READY_EVENT: 'stripe.connect.payout_ready',
  StripeConnectService: class StripeConnectService {},
}));
jest.mock('../stripe-payments/stripe.service', () => ({
  StripeService: class StripeService {},
}));
jest.mock('../stripe-payments/stripe-payments-database.service', () => ({
  StripePaymentsDatabaseService: class StripePaymentsDatabaseService {},
}));
jest.mock('../stripe-payments/payment-routing.service', () => ({
  PaymentRoutingService: class PaymentRoutingService {},
}));

import {
  StripeAutoPayoutService,
  debitKey,
  revertKey,
} from './stripe-auto-payout.service';

const READY = { stripe_account_id: 'acct_x', charges_enabled: true, payouts_enabled: true, default_currency: 'CAD' };

function setup(opts: {
  balance?: number;
  connect?: any;
  debit?: any;
  transfer?: any;
  priorFailures?: number;
  query?: (q: string, v: any) => any;
} = {}) {
  const calls: string[] = [];
  const accounts = {
    getAccountBalance: jest.fn().mockResolvedValue({ availableBalance: opts.balance ?? 297.71 }),
    registerTransaction: jest.fn().mockImplementation(async (req: any) => {
      calls.push(`ledger:${req.transactionType}`);
      if (req.transactionType === 'withdrawal') return opts.debit ?? { success: true, transactionId: 'lt-1' };
      return { success: true, transactionId: 'lt-2' };
    }),
  };
  const stripe = {
    createTransfer: jest.fn().mockImplementation(async () => {
      calls.push('stripe:transfer');
      if (opts.transfer instanceof Error) throw opts.transfer;
      return opts.transfer ?? { id: 'tr_1' };
    }),
  };
  const connect = { getByUserId: jest.fn().mockResolvedValue(opts.connect === undefined ? READY : opts.connect) };
  const db = {
    createTransaction: jest.fn().mockResolvedValue({ id: 'sp-1', reference: 'SPREF1' }),
    updateTransaction: jest.fn().mockResolvedValue({}),
  };
  const routing = { resolveRailForUser: jest.fn().mockResolvedValue('stripe') };
  const hasura = {
    executeQuery: jest.fn().mockImplementation(async (q: string, v: any) => {
      if (opts.query) {
        const r = opts.query(q, v);
        if (r !== undefined) return r;
      }
      if (q.includes('AutoPayoutPriorFailures')) {
        return { stripe_payment_transactions: Array(opts.priorFailures ?? 0).fill({ id: 'old' }) };
      }
      return {};
    }),
  };
  const notifications = {
    notifyAdminsStripeAutoPayoutFailed: jest.fn().mockResolvedValue(undefined),
    notifyStripeVerificationNeededForPayout: jest.fn().mockResolvedValue(undefined),
  };
  const svc = new StripeAutoPayoutService(
    hasura as any, accounts as any, stripe as any, connect as any, db as any, routing as any, notifications as any
  );
  return { svc, accounts, stripe, connect, db, hasura, notifications, calls, routing };
}

const target = { accountId: 'wallet-1', userId: 'user-1', currency: 'CAD' };

describe('StripeAutoPayoutService.sweepAccount', () => {
  it('sweeps the full available balance: debit first, then transfer the same amount', async () => {
    const t = setup({ balance: 297.71 });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res).toMatchObject({ status: 'paid', amount: 297.71, transferId: 'tr_1' });
    expect(t.calls).toEqual(['ledger:withdrawal', 'stripe:transfer']);
    expect(t.accounts.registerTransaction).toHaveBeenCalledWith(expect.objectContaining({
      amount: 297.71, transactionType: 'withdrawal', idempotencyKey: debitKey('sp-1'), referenceId: 'sp-1',
    }));
    expect(t.stripe.createTransfer).toHaveBeenCalledWith(expect.objectContaining({
      amount: 297.71, currency: 'CAD', destinationAccountId: 'acct_x', reference: 'SPREF1',
    }));
    expect(t.db.updateTransaction).toHaveBeenCalledWith('sp-1', expect.objectContaining({ status: 'success' }));
  });

  it('clamps to the balance rounded down to minor units', async () => {
    const t = setup({ balance: 5.919 });
    const res = await t.svc.sweepAccount(target, 'retry');
    expect(res.amount).toBe(5.91);
    expect(t.stripe.createTransfer).toHaveBeenCalledWith(expect.objectContaining({ amount: 5.91 }));
  });

  it('does nothing on a zero balance', async () => {
    const t = setup({ balance: 0.004 });
    expect(await t.svc.sweepAccount(target, 'retry')).toEqual({ status: 'skipped', reason: 'NO_BALANCE' });
    expect(t.db.createTransaction).not.toHaveBeenCalled();
  });

  it('a concurrent sweep that loses the guarded debit never calls Stripe and never alerts', async () => {
    const t = setup({ debit: { success: false, error: 'Insufficient funds for this transaction' } });
    const res = await t.svc.sweepAccount(target, 'retry');
    expect(res).toMatchObject({ status: 'skipped', reason: 'SUPERSEDED' });
    expect(t.stripe.createTransfer).not.toHaveBeenCalled();
    expect(t.notifications.notifyAdminsStripeAutoPayoutFailed).not.toHaveBeenCalled();
  });

  it('two sweeps racing on one balance produce one transfer', async () => {
    let available = 50;
    const t = setup({ balance: 50 });
    t.accounts.registerTransaction.mockImplementation(async (req: any) => {
      if (req.transactionType !== 'withdrawal') return { success: true };
      if (available < req.amount) return { success: false, error: 'Insufficient funds for this transaction' };
      available -= req.amount;
      return { success: true, transactionId: 'x' };
    });
    const [a, b] = await Promise.all([t.svc.sweepAccount(target, 'retry'), t.svc.sweepAccount(target, 'connect_ready')]);
    expect([a.status, b.status].sort()).toEqual(['paid', 'skipped']);
    expect(t.stripe.createTransfer).toHaveBeenCalledTimes(1);
    expect(available).toBe(0);
  });

  it('a failed transfer re-credits the wallet once and alerts admins', async () => {
    const err = Object.assign(new Error('Insufficient platform funds'), { code: 'balance_insufficient', type: 'StripeInvalidRequestError', statusCode: 400 });
    const t = setup({ transfer: err });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res).toMatchObject({ status: 'failed', reason: 'TRANSFER_FAILED:balance_insufficient' });
    expect(t.accounts.registerTransaction).toHaveBeenLastCalledWith(expect.objectContaining({
      transactionType: 'deposit', amount: 297.71, idempotencyKey: revertKey('sp-1'), skipCashAdvanceRepayment: true,
    }));
    expect(t.notifications.notifyAdminsStripeAutoPayoutFailed).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'wallet-1', reason: 'TRANSFER_FAILED:balance_insufficient' })
    );
  });

  it('an ambiguous transfer error (network / 5xx) leaves the debit in place for replay, no re-credit', async () => {
    const err = Object.assign(new Error('socket hang up'), { type: 'StripeConnectionError' });
    const t = setup({ transfer: err });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res.reason).toBe('TRANSFER_OUTCOME_UNKNOWN');
    expect(t.accounts.registerTransaction).toHaveBeenCalledTimes(1);
    expect(t.db.updateTransaction).not.toHaveBeenCalled();
  });

  it('a typed 500 leaves the debit in place, because the transfer may have succeeded', async () => {
    const err = Object.assign(new Error('internal'), { type: 'StripeCardError', statusCode: 500 });
    const t = setup({ transfer: err });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res.reason).toBe('TRANSFER_OUTCOME_UNKNOWN');
    expect(t.accounts.registerTransaction).toHaveBeenCalledTimes(1);
  });

  it('a network error with no Stripe type is not re-credited', async () => {
    const t = setup({ transfer: new Error('socket hang up') });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res.reason).toBe('TRANSFER_OUTCOME_UNKNOWN');
    expect(t.accounts.registerTransaction).toHaveBeenCalledTimes(1);
  });

  it('an in-progress idempotency conflict is not re-credited', async () => {
    const err = Object.assign(
      new Error('There is currently another in-progress request using this Idempotent Key'),
      { type: 'StripeIdempotencyError', statusCode: 409 }
    );
    const t = setup({ transfer: err });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res.reason).toBe('TRANSFER_OUTCOME_UNKNOWN');
    expect(t.accounts.registerTransaction).toHaveBeenCalledTimes(1);
  });

  it('dedupes alerts: no second alert for the same wallet and reason within a day', async () => {
    const err = Object.assign(new Error('x'), { code: 'balance_insufficient', type: 'StripeInvalidRequestError', statusCode: 400 });
    const t = setup({ transfer: err, priorFailures: 1 });
    await t.svc.sweepAccount(target, 'retry');
    expect(t.notifications.notifyAdminsStripeAutoPayoutFailed).not.toHaveBeenCalled();
    const dedupe = t.hasura.executeQuery.mock.calls.find((c: any[]) => c[0].includes('AutoPayoutPriorFailures'));
    expect(dedupe[1]).toMatchObject({ accountId: 'wallet-1', code: 'TRANSFER_FAILED:balance_insufficient', exclude: 'sp-1' });
  });

  it('CONNECT_NOT_READY on a fresh credit: records, alerts and asks the merchant to verify; nothing moves', async () => {
    const t = setup({ connect: { ...READY, charges_enabled: true, payouts_enabled: false } });
    const res = await t.svc.sweepAccount(target, 'commission');
    expect(res).toEqual({ status: 'skipped', reason: 'CONNECT_NOT_READY' });
    expect(t.accounts.registerTransaction).not.toHaveBeenCalled();
    expect(t.stripe.createTransfer).not.toHaveBeenCalled();
    expect(t.db.updateTransaction).toHaveBeenCalledWith('sp-1', expect.objectContaining({ status: 'failed', error_code: 'CONNECT_NOT_READY' }));
    expect(t.notifications.notifyAdminsStripeAutoPayoutFailed).toHaveBeenCalledTimes(1);
    expect(t.notifications.notifyStripeVerificationNeededForPayout).toHaveBeenCalledWith({ userId: 'user-1', amount: 297.71, currency: 'CAD' });
  });

  it('CONNECT_NOT_READY merchant notice is not repeated within the week', async () => {
    const t = setup({ connect: { ...READY, payouts_enabled: false }, priorFailures: 1 });
    await t.svc.sweepAccount(target, 'commission');
    expect(t.notifications.notifyStripeVerificationNeededForPayout).not.toHaveBeenCalled();
    expect(t.notifications.notifyAdminsStripeAutoPayoutFailed).not.toHaveBeenCalled();
  });

  it('skips a wallet whose currency differs from the Connect account', async () => {
    const t = setup();
    const res = await t.svc.sweepAccount({ ...target, currency: 'XAF' }, 'retry');
    expect(res.reason).toBe('CURRENCY_MISMATCH');
    expect(t.accounts.registerTransaction).not.toHaveBeenCalled();
  });
});

describe('StripeAutoPayoutService retry job', () => {
  it('replays an interrupted payout with the same reference (Stripe idempotency) and does not debit again', async () => {
    const created = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const t = setup({
      query: (q) => {
        if (q.includes('AutoPayoutPending')) {
          return { stripe_payment_transactions: [{ id: 'sp-9', reference: 'SPOLD', amount: 64.42, currency: 'CAD', entity_id: 'wallet-9', created_at: created }] };
        }
        if (q.includes('AutoPayoutDebit')) return { account_transactions: [{ id: 'lt' }] };
        if (q.includes('AutoPayoutAccountOwner')) return { accounts_by_pk: { user_id: 'user-9' } };
        return undefined;
      },
    });
    await t.svc.replayPending();
    expect(t.stripe.createTransfer).toHaveBeenCalledWith(expect.objectContaining({ reference: 'SPOLD', amount: 64.42 }));
    expect(t.accounts.registerTransaction).not.toHaveBeenCalled();
    expect(t.db.updateTransaction).toHaveBeenCalledWith('sp-9', expect.objectContaining({ status: 'success' }));
  });

  it('marks a pending row without a wallet debit as abandoned (nothing moved)', async () => {
    const t = setup({
      query: (q) => {
        if (q.includes('AutoPayoutPending')) {
          return { stripe_payment_transactions: [{ id: 'sp-8', reference: 'R', amount: 1, currency: 'CAD', entity_id: 'w', created_at: new Date(0).toISOString() }] };
        }
        if (q.includes('AutoPayoutDebit')) return { account_transactions: [] };
        return undefined;
      },
    });
    await t.svc.replayPending();
    expect(t.stripe.createTransfer).not.toHaveBeenCalled();
    expect(t.db.updateTransaction).toHaveBeenCalledWith('sp-8', expect.objectContaining({ error_code: 'ABANDONED' }));
  });

  it('never re-sends a transfer past the 24h idempotency window', async () => {
    const t = setup({
      query: (q) => {
        if (q.includes('AutoPayoutPending')) {
          return { stripe_payment_transactions: [{ id: 'sp-7', reference: 'R', amount: 1, currency: 'CAD', entity_id: 'w', created_at: new Date(Date.now() - 30 * 3600e3).toISOString() }] };
        }
        if (q.includes('AutoPayoutDebit')) return { account_transactions: [{ id: 'lt' }] };
        if (q.includes('AutoPayoutAccountOwner')) return { accounts_by_pk: { user_id: 'u' } };
        return undefined;
      },
    });
    await t.svc.replayPending();
    expect(t.stripe.createTransfer).not.toHaveBeenCalled();
    expect(t.db.updateTransaction).toHaveBeenCalledWith('sp-7', expect.objectContaining({ error_code: 'STALE_PENDING' }));
  });

  it('sweeps payout-ready wallets and skips those in failure backoff', async () => {
    const t = setup({
      query: (q) => {
        if (q.includes('AutoPayoutPending')) return { stripe_payment_transactions: [] };
        if (q.includes('AutoPayoutReadyConnect')) return { stripe_connect_accounts: [{ user_id: 'u1', default_currency: 'CAD' }, { user_id: 'u2', default_currency: null }] };
        if (q.includes('AutoPayoutRecentFailures')) return { stripe_payment_transactions: [{ entity_id: 'w-backoff' }] };
        if (q.includes('AutoPayoutEligibleWallets')) return { accounts: [
          { id: 'w1', user_id: 'u1', currency: 'CAD' },
          { id: 'w-backoff', user_id: 'u1', currency: 'CAD' },
          { id: 'w-xaf', user_id: 'u1', currency: 'XAF' },
          { id: 'w2', user_id: 'u2', currency: 'CAD' },
        ] };
        return undefined;
      },
    });
    const totals = await t.svc.runRetrySweep();
    expect(totals).toEqual({ swept: 2, paid: 2, failed: 0 });
    const swept = t.accounts.getAccountBalance.mock.calls.map((c: any[]) => c[0]);
    expect(swept.sort()).toEqual(['w1', 'w2']);
  });

  it('Connect payout-ready event sweeps that user\'s eligible wallets', async () => {
    const t = setup({
      query: (q, v) => {
        if (q.includes('AutoPayoutEligibleWallets')) {
          expect(v.ids).toEqual(['user-le-taliet']);
          return { accounts: [{ id: 'w-lt', user_id: 'user-le-taliet', currency: 'CAD' }] };
        }
        return undefined;
      },
      balance: 64.42,
    });
    await t.svc.onConnectPayoutReady({ userId: 'user-le-taliet', stripeAccountId: 'acct_1', defaultCurrency: 'CAD' });
    expect(t.stripe.createTransfer).toHaveBeenCalledWith(expect.objectContaining({ amount: 64.42 }));
  });

  it('does not sweep a user who is no longer on the Stripe rail', async () => {
    const t = setup({
      query: (q) => (q.includes('AutoPayoutEligibleWallets') ? { accounts: [{ id: 'w', user_id: 'u', currency: 'CAD' }] } : undefined),
    });
    t.routing.resolveRailForUser.mockResolvedValue('mobile_money');
    await t.svc.onConnectPayoutReady({ userId: 'u', stripeAccountId: 'a', defaultCurrency: null });
    expect(t.accounts.getAccountBalance).not.toHaveBeenCalled();
  });
});
