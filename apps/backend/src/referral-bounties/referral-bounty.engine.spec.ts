import { ReferralBountyEngine, type BountyRow } from './referral-bounty.engine';

const credited = (patch: Partial<BountyRow> = {}): BountyRow => ({
  id: 'bounty-1',
  campaign_id: 'camp-1',
  business_id: 'biz-1',
  referrer_user_id: 'user-1',
  referrer_persona: 'agent',
  referrer_business_id: null,
  amount: '5000',
  currency: 'XAF',
  status: 'credited',
  idempotency_key: 'rb:camp-1:biz-1',
  account_id: 'acct-1',
  payout_phone_e164: null,
  mobile_payment_transaction_id: null,
  payout_note: null,
  attempts: 0,
  qualified_at: new Date('2027-01-10T00:00:00Z'),
  payout_started_at: null,
  settled_at: null,
  ...patch,
});

function setup(opts: {
  row?: BountyRow;
  phone?: string | null;
  requirePin?: boolean;
  provider?: string;
  hq?: boolean;
  fundingOk?: boolean;
  creditOk?: boolean;
  payout?: { success: boolean; transactionId?: string };
  tx?: { id: string; status: string } | null;
} = {}) {
  let row = { ...(opts.row ?? credited()) };
  const notes: string[] = [];
  const db = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('lease_until = now() + interval')) return [{ ...row }];
      if (sql.includes('user_mobile_payment_phones')) {
        return opts.phone === null ? [] : [{ phone_e164: opts.phone ?? '+237670000001' }];
      }
      if (sql.includes('hq@rendasua.com') || sql.includes('u.email = $1')) {
        return opts.hq === false ? [] : [{ id: 'hq-1' }];
      }
      if (sql.includes('SET payout_note')) {
        notes.push(String(params[1]));
        row = { ...row, payout_note: String(params[1]) };
        return [];
      }
      if (sql.includes('SET status = $3') && sql.includes('RETURNING')) {
        if (row.status !== params[1]) return [];
        row = {
          ...row,
          status: params[2] as BountyRow['status'],
          payout_note: (params[3] as string | null) ?? row.payout_note,
          payout_phone_e164: sql.includes('payout_phone_e164')
            ? String(params[3])
            : row.payout_phone_e164,
          payout_started_at: sql.includes('payout_started_at')
            ? new Date()
            : row.payout_started_at,
          mobile_payment_transaction_id: sql.includes('mobile_payment_transaction_id = $4')
            ? String(params[3])
            : sql.includes('mobile_payment_transaction_id')
              ? ((params[4] as string | null) ?? row.mobile_payment_transaction_id)
              : row.mobile_payment_transaction_id,
        };
        return [{ ...row }];
      }
      if (sql.includes('mobile_payment_transactions')) return opts.tx ? [opts.tx] : [];
      if (sql.includes('attempts = attempts + 1') || sql.includes('lease_until = NULL')) return [];
      return [];
    }),
  };
  const accounts = {
    getWithdrawalConfig: jest.fn(async () => ({ requirePin: !!opts.requirePin })),
    registerTransaction: jest.fn(async (input: { transactionType: string }) => {
      if (input.transactionType === 'payment') return { success: opts.fundingOk !== false };
      return { success: opts.creditOk !== false };
    }),
  };
  const payouts = {
    executeGiveChangePayout: jest.fn(async () => ({
      success: opts.payout?.success ?? true,
      data: opts.payout?.transactionId ? { transactionId: opts.payout.transactionId } : undefined,
    })),
  };
  const notifier = { notifySettled: jest.fn(async () => undefined) };
  const mobilePayments = {
    resolveProviderFromRequest: jest.fn(async () => opts.provider ?? 'freemopay'),
  };
  const engine = new ReferralBountyEngine(
    db as any,
    accounts as any,
    payouts as any,
    notifier as any,
    mobilePayments as any
  );
  return { engine, db, accounts, payouts, notifier, mobilePayments, notes, current: () => row };
}

describe('ReferralBountyEngine settlement', () => {
  it('keeps an XAF bonus in the wallet when the phone resolves to FedaPay', async () => {
    const { engine, payouts, notifier, current } = setup({
      provider: 'fedapay',
      phone: '+22890000001',
    });
    await engine.settle('bounty-1');
    expect(payouts.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(current()).toMatchObject({ status: 'wallet', payout_note: 'payout_provider_mismatch' });
    expect(notifier.notifySettled).toHaveBeenCalledWith(
      expect.objectContaining({ bountyId: 'bounty-1', outcome: 'wallet' })
    );
  });

  it('keeps an XOF bonus in the wallet when the phone resolves to FreemoPay', async () => {
    const { engine, payouts, current } = setup({
      row: credited({ currency: 'XOF' }),
      provider: 'freemopay',
      phone: '+237670000001',
    });
    await engine.settle('bounty-1');
    expect(payouts.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(current()).toMatchObject({ status: 'wallet', payout_note: 'payout_provider_mismatch' });
  });

  it('sends one Mobile Money payout when the XAF phone matches FreemoPay', async () => {
    const { engine, payouts, current } = setup({
      provider: 'freemopay',
      payout: { success: true, transactionId: 'tx-1' },
    });
    await engine.settle('bounty-1');
    expect(payouts.executeGiveChangePayout).toHaveBeenCalledTimes(1);
    expect(payouts.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 5000,
        currency: 'XAF',
        customerPhone: '+237670000001',
        provider: 'freemopay',
        accountId: 'acct-1',
        entityId: 'bounty-1',
      }),
      { throwOnWithdrawalFailure: false }
    );
    expect(current()).toMatchObject({
      status: 'payout_pending',
      mobile_payment_transaction_id: 'tx-1',
    });
  });

  it('leaves the bonus in the wallet when a withdrawal PIN is required', async () => {
    const { engine, payouts, current } = setup({ requirePin: true });
    await engine.settle('bounty-1');
    expect(payouts.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(current()).toMatchObject({ status: 'wallet', payout_note: 'withdrawal_pin_required' });
  });

  it('leaves the bonus in the wallet when the referrer has no verified phone', async () => {
    const { engine, payouts, current } = setup({ phone: null });
    await engine.settle('bounty-1');
    expect(payouts.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(current()).toMatchObject({ status: 'wallet', payout_note: 'no_verified_phone' });
  });

  it('does not debit HQ when the HQ wallet for that currency is missing', async () => {
    const { engine, accounts, payouts, notes } = setup({
      row: credited({ status: 'reserved' }),
      hq: false,
    });
    await engine.settle('bounty-1');
    expect(accounts.registerTransaction).not.toHaveBeenCalled();
    expect(payouts.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(notes).toContain('hq_account_missing');
  });

  it('does not credit the referrer when HQ funding fails', async () => {
    const { engine, accounts, notes } = setup({
      row: credited({ status: 'reserved' }),
      fundingOk: false,
    });
    await engine.settle('bounty-1');
    expect(accounts.registerTransaction).toHaveBeenCalledTimes(1);
    expect(accounts.registerTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'hq-1',
        amount: 5000,
        idempotencyKey: 'rb:camp-1:biz-1:funding',
      })
    );
    expect(notes).toContain('funding_failed');
  });

  it('does not start a second payout while the provider transaction is still pending', async () => {
    const { engine, payouts, current } = setup({
      row: credited({
        status: 'paying_out',
        payout_started_at: new Date(),
        payout_phone_e164: '+237670000001',
      }),
      tx: { id: 'tx-pending', status: 'pending' },
    });
    await engine.settle('bounty-1');
    expect(payouts.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(current().status).toBe('payout_pending');
  });
});
