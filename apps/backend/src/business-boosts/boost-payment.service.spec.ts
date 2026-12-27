import { BadRequestException } from '@nestjs/common';
import { BoostPaymentService } from './boost-payment.service';

describe('BoostPaymentService (money)', () => {
  let row: Record<string, unknown>;
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('BoostStripeTransactions')) return { stripe_payment_transactions: stripeTxs };
      if (q.includes('BoostMobileMoneyTransactions')) return { mobile_payment_transactions: momoTxs };
      if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
      if (q.includes('StaleRejected')) return { business_boosts: [{ id: 'b1' }] };
      return { business_boosts_by_pk: row };
    }),
    executeMutation: jest.fn().mockResolvedValue({ update_business_boosts: { affected_rows: 1 } }),
  };
  const boosts = { transition: jest.fn().mockResolvedValue(true), assertEligible: jest.fn().mockResolvedValue(undefined) };
  const boostMeta = { archive: jest.fn().mockResolvedValue(undefined) };
  const meta = { kind: 'stub', activate: jest.fn(), updateAdSetSchedule: jest.fn(), setStatus: jest.fn().mockResolvedValue(undefined) };
  const accounts = {
    registerPaymentIfNotExists: jest.fn().mockResolvedValue({ success: true }),
    registerDepositIfNotExists: jest.fn().mockResolvedValue({ success: true }),
    registerTransaction: jest.fn().mockResolvedValue({ success: true }),
  };
  const routing = { resolveRailForBusiness: jest.fn().mockResolvedValue('mobile_money') };
  const stripe = {
    createCheckout: jest.fn().mockResolvedValue({ reference: 'cs_1', paymentUrl: 'https://pay' }),
    createPaymentIntent: jest.fn(),
  };
  const stripeDb = { updateTransaction: jest.fn().mockResolvedValue({}) };
  const stripeApi = {
    retrieveCheckoutSession: jest.fn(),
    expireCheckoutSession: jest.fn().mockResolvedValue({}),
    retrievePaymentIntent: jest.fn(),
    cancelPaymentIntent: jest.fn().mockResolvedValue({}),
  };
  const momo = {
    getProvider: jest.fn().mockReturnValue('mtn'),
    initiatePayment: jest.fn().mockResolvedValue({ success: true, transactionId: 'tx-1' }),
    scheduleMockCallback: jest.fn(),
  };
  const momoDb = { createTransaction: jest.fn().mockResolvedValue({ id: 't1' }), updateTransaction: jest.fn() };
  let service: BoostPaymentService;
  let stripeTxs: Array<Record<string, unknown>>;
  let momoTxs: Array<Record<string, unknown>>;

  const base = {
    id: 'b1', status: 'draft', business_id: 'biz1', currency: 'XAF', ad_budget_amount: 10000, fee_amount: 2000,
    total_amount: 12000, meta_spend_cad: 23, meta_spend_to_date_cad: 0, duration_days: 3, payment_reference: null,
    payment_rail: null, updated_at: new Date().toISOString(), meta_campaign_id: null, meta_adset_id: null,
    meta_ad_ids: null, refund_amount: null, unspent_choice: null, ends_at: null, business: { user_id: 'u1', name: 'Chez Ma' },
  };

  let boostNotify: { notifyGiftedIfCreatedBySuperuser: jest.Mock };
  beforeEach(() => {
    boostNotify = { notifyGiftedIfCreatedBySuperuser: jest.fn().mockResolvedValue(undefined) };
    jest.clearAllMocks();
    row = { ...base };
    stripeTxs = [];
    momoTxs = [];
    routing.resolveRailForBusiness.mockResolvedValue('mobile_money');
    boosts.transition.mockResolvedValue(true);
    accounts.registerPaymentIfNotExists.mockResolvedValue({ success: true });
    accounts.registerDepositIfNotExists.mockResolvedValue({ success: true });
    accounts.registerTransaction.mockResolvedValue({ success: true });
    hasura.executeMutation.mockResolvedValue({ update_business_boosts: { affected_rows: 1 } });
    service = new BoostPaymentService(
      hasura as never, boosts as never, boostMeta as never, meta as never, accounts as never,
      routing as never, stripe as never, stripeDb as never, stripeApi as never, momo as never, momoDb as never, boostNotify as never
    );
  });

  const pay = (method: 'wallet' | 'rail', extra: Record<string, unknown> = {}) =>
    service.initiatePayment({ businessId: 'biz1', userId: 'u1', boostId: 'b1', method, ...extra });

  describe('pay', () => {
    it('wallet: one idempotent debit of budget + fee, then straight to ops review', async () => {
      await expect(pay('wallet')).resolves.toMatchObject({ payment_rail: 'wallet', paymentPending: false, amount: 12000 });
      expect(accounts.registerPaymentIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: 'acc1', amount: 12000, referenceId: 'b1', idempotencyKey: 'boost-wallet-pay:b1' })
      );
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.objectContaining({ payment_rail: 'wallet' }), 'pending_payment');
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'in_review', {}, 'paid');
    });

    it('types BoostWallet $currency as currency_enum for accounts.currency._eq', async () => {
      await pay('wallet');
      const walletCall = hasura.executeQuery.mock.calls.find(([q]) => String(q).includes('BoostWallet'));
      expect(String(walletCall?.[0])).toContain('$currency: currency_enum!');
      expect(String(walletCall?.[0])).not.toContain('$currency: String!');
      expect(walletCall?.[1]).toEqual({ userId: 'u1', currency: 'XAF' });
    });

    it('BoostWallet selects the personal wallet, not a location earnings account', async () => {
      await pay('wallet');
      const q = String(hasura.executeQuery.mock.calls.find(([query]) => String(query).includes('BoostWallet'))?.[0]);
      expect(q).toContain('business_location_id: { _is_null: true }');
      expect(q).toContain('is_active: { _eq: true }');
      expect(q).toContain('order_by: { created_at: asc }');
    });

    it('wallet: insufficient balance puts the boost back to draft', async () => {
      accounts.registerPaymentIfNotExists.mockResolvedValue({ success: false, error: 'Insufficient balance' });
      await expect(pay('wallet')).rejects.toBeInstanceOf(BadRequestException);
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'draft', expect.anything(), 'pending_payment');
      expect(boosts.transition).not.toHaveBeenCalledWith('b1', 'paid', expect.anything(), expect.anything());
    });

    it('mobile money: XAF only, tagged business_boost with the boost id; no wallet movement', async () => {
      await expect(pay('rail', { phoneNumber: '+237670000000' })).resolves.toMatchObject({ payment_rail: 'mobile_money', paymentPending: true });
      expect(momoDb.createTransaction).toHaveBeenCalledWith(expect.objectContaining({ amount: 12000, payment_entity: 'business_boost', entity_id: 'b1' }));
      expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
      expect(boosts.transition).not.toHaveBeenCalledWith('b1', 'paid', expect.anything(), expect.anything());
    });

    it('mobile money failure returns the boost to draft', async () => {
      momo.initiatePayment.mockResolvedValueOnce({ success: false, message: 'declined' });
      await expect(pay('rail', { phoneNumber: '+237670000000' })).rejects.toBeTruthy();
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'draft', { payment_reference: null }, 'pending_payment');
    });

    it('mobile money uses the business owner id, and the caller only when the owner is missing', async () => {
      row = { ...base, business: { user_id: 'owner-9', name: 'Chez Ma' } };
      await pay('rail', { phoneNumber: '+237670000000' });
      expect(momo.initiatePayment).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'owner-9');
      momo.initiatePayment.mockClear();
      row = { ...base, business: { user_id: null, name: 'Chez Ma' } };
      await service.initiatePayment({ businessId: 'biz1', userId: 'caller-9', boostId: 'b1', method: 'rail', phoneNumber: '+237670000000' });
      expect(momo.initiatePayment).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'caller-9');
    });

    it('stripe: checkout for the exact total in the boost currency', async () => {
      routing.resolveRailForBusiness.mockResolvedValueOnce('stripe');
      row = { ...base, currency: 'CAD', total_amount: 27.6 };
      await expect(pay('rail')).resolves.toMatchObject({ payment_rail: 'stripe', paymentUrl: 'https://pay' });
      expect(stripe.createCheckout).toHaveBeenCalledWith(expect.objectContaining({ amount: 27.6, currency: 'CAD', paymentEntity: 'business_boost', entityId: 'b1' }));
    });

    it('refuses other businesses, non-drafts and recent pending payments', async () => {
      await expect(service.initiatePayment({ businessId: 'other', userId: 'u', boostId: 'b1', method: 'wallet' })).rejects.toBeTruthy();
      row = { ...base, status: 'pending_payment' };
      await expect(pay('wallet')).rejects.toBeInstanceOf(BadRequestException);
      row = { ...base, status: 'active' };
      await expect(pay('wallet')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
    });

    it('allows a new attempt after an abandoned payment (30 min)', async () => {
      row = { ...base, status: 'pending_payment', updated_at: new Date(Date.now() - 3600_000).toISOString() };
      await pay('wallet');
      expect(hasura.executeMutation.mock.calls[0][1].from).toEqual(['pending_payment']);
    });

    it('retry after 30 min: a Mobile Money row already success is applied, wallet is not debited', async () => {
      row = {
        ...base,
        status: 'pending_payment',
        payment_rail: 'mobile_money',
        payment_reference: 'RBO-1',
        updated_at: new Date(Date.now() - 3600_000).toISOString(),
      };
      momoTxs = [{ id: 'm1', reference: 'RBO-1', amount: 12000, currency: 'XAF', status: 'success', entity_id: 'b1' }];
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') row = { ...row, status: 'in_review', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
        return true;
      });
      await expect(pay('wallet')).resolves.toMatchObject({ already_paid: true, payment_rail: 'mobile_money', paymentPending: false });
      expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.objectContaining({ payment_rail: 'mobile_money' }), 'pending_payment');
    });

    it('retry after 30 min: if Mobile Money wins paid after the wallet debit, the wallet is refunded', async () => {
      row = {
        ...base,
        status: 'pending_payment',
        payment_rail: 'mobile_money',
        payment_reference: 'RBO-1',
        updated_at: new Date(Date.now() - 3600_000).toISOString(),
      };
      momoTxs = [{ id: 'm1', reference: 'RBO-1', amount: 12000, currency: 'XAF', status: 'pending', entity_id: 'b1' }];
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'in_review', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
          return false;
        }
        return true;
      });
      await expect(pay('wallet')).resolves.toMatchObject({ already_paid: true, payment_rail: 'mobile_money' });
      expect(accounts.registerPaymentIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'boost-wallet-pay:b1' }));
      expect(accounts.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 12000,
          transactionType: 'refund',
          idempotencyKey: 'boost-wallet-pay-reverse:b1',
          skipCashAdvanceRepayment: true,
        })
      );
    });

    it('retry after 30 min with rail: a successful MoMo attempt is applied, no second prompt', async () => {
      row = {
        ...base,
        status: 'pending_payment',
        payment_rail: 'mobile_money',
        payment_reference: 'RBO-1',
        updated_at: new Date(Date.now() - 3600_000).toISOString(),
      };
      momoTxs = [{ id: 'm1', reference: 'RBO-1', amount: 12000, currency: 'XAF', status: 'success', entity_id: 'b1' }];
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') row = { ...row, status: 'in_review', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
        return true;
      });
      await expect(pay('rail', { phoneNumber: '+237670000000' })).resolves.toMatchObject({ already_paid: true, payment_rail: 'mobile_money' });
      expect(momoDb.createTransaction).not.toHaveBeenCalled();
    });

    it('retry after 30 min: a lost wallet claim that another wallet pay already won is not reversed', async () => {
      row = {
        ...base,
        status: 'pending_payment',
        payment_rail: 'mobile_money',
        updated_at: new Date(Date.now() - 3600_000).toISOString(),
      };
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'in_review', payment_rail: 'wallet', payment_reference: 'wallet:b1' };
          return false;
        }
        return true;
      });
      await expect(pay('wallet')).resolves.toMatchObject({ already_paid: true, payment_rail: 'wallet' });
      expect(accounts.registerTransaction).not.toHaveBeenCalled();
    });

    it('cancel during the wallet debit: the debit is reversed and the response is not already_paid', async () => {
      // claimForPayment already stamped payment_rail = wallet; cancelUnpaidBoost then moves
      // pending_payment -> cancelled while the wallet debit is still in flight.
      const stateful = async (_id: string, to: string, _set: unknown, from: string) => {
        if (row.status !== from) return false;
        row = { ...row, status: to === 'paid' ? 'in_review' : to };
        return true;
      };
      boosts.transition.mockImplementation(stateful);
      accounts.registerPaymentIfNotExists.mockImplementation(async () => {
        row = { ...row, status: 'pending_payment', payment_rail: 'wallet', payment_reference: 'wallet:b1' };
        await expect(service.cancelUnpaidBoost('b1', 'biz1')).resolves.toMatchObject({ status: 'cancelled' });
        expect(row.status).toBe('cancelled');
        return { success: true };
      });
      await expect(pay('wallet')).rejects.toThrow(/Boost is cancelled; your wallet payment was refunded/);
      expect(accounts.registerPaymentIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'boost-wallet-pay:b1' }));
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'cancelled', {}, 'pending_payment');
      expect(accounts.registerTransaction).toHaveBeenCalledTimes(1);
      expect(accounts.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: 'acc1',
          amount: 12000,
          transactionType: 'refund',
          idempotencyKey: 'boost-wallet-pay-reverse:b1',
          skipCashAdvanceRepayment: true,
        })
      );
      expect(row.status).toBe('cancelled');
    });

    it('lost wallet claim on a boost cancelled meanwhile (rail still wallet) reverses instead of reporting paid', async () => {
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'cancelled', payment_rail: 'wallet', payment_reference: 'wallet:b1' };
          return false;
        }
        return true;
      });
      const err = await pay('wallet').catch((e: unknown) => e);
      expect(err).toBeInstanceOf(BadRequestException);
      expect((err as BadRequestException).getResponse()).not.toMatchObject({ already_paid: true });
      expect(accounts.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: 'boost-wallet-pay-reverse:b1', transactionType: 'refund' })
      );
    });

    it('lost wallet claim to a late Mobile Money callback still reverses and reports the MoMo payment as paid', async () => {
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'in_review', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
          return false;
        }
        return true;
      });
      await expect(pay('wallet')).resolves.toMatchObject({ already_paid: true, payment_rail: 'mobile_money' });
      expect(accounts.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: 'boost-wallet-pay-reverse:b1' })
      );
    });

    it('lost wallet claim to a late Stripe payment reverses the debit and reports Stripe as paid', async () => {
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'in_review', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
          return false;
        }
        return true;
      });
      await expect(pay('wallet')).resolves.toMatchObject({ already_paid: true, payment_rail: 'stripe' });
      expect(accounts.registerTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: 'boost-wallet-pay-reverse:b1', transactionType: 'refund' })
      );
    });

    it('retries instead of reversing when the wallet paid claim loses and the boost is still pending', async () => {
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'pending_payment', payment_rail: 'wallet', payment_reference: 'wallet:b1' };
          return false;
        }
        return true;
      });
      await expect(pay('wallet')).rejects.toThrow(/wallet paid claim lost/);
      expect(accounts.registerTransaction).not.toHaveBeenCalled();
    });

    it('throws when reversing an orphan wallet debit fails', async () => {
      boosts.transition.mockImplementation(async (_id: string, to: string) => {
        if (to === 'paid') {
          row = { ...row, status: 'in_review', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
          return false;
        }
        return true;
      });
      accounts.registerTransaction.mockResolvedValue({ success: false, error: 'ledger down' });
      await expect(pay('wallet')).rejects.toThrow(/Could not reverse wallet debit/);
    });

    it('refuses wallet pay when the business has no owner or no matching wallet', async () => {
      row = { ...base, business: { user_id: null, name: 'Chez Ma' } };
      await expect(pay('wallet')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
      row = { ...base };
      hasura.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('BoostWallet')) return { accounts: [] };
        return { business_boosts_by_pk: row };
      });
      await expect(pay('wallet')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
      hasura.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('BoostStripeTransactions')) return { stripe_payment_transactions: stripeTxs };
        if (q.includes('BoostMobileMoneyTransactions')) return { mobile_payment_transactions: momoTxs };
        if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
        if (q.includes('StaleRejected')) return { business_boosts: [{ id: 'b1' }] };
        return { business_boosts_by_pk: row };
      });
    });
  });

  describe('callbacks', () => {
    const tx = { id: 'tx1', entity_id: 'b1', reference: 'RBO-1', amount: 12000, currency: 'XAF' };

    it('matching payment marks the boost paid and queues ops review', async () => {
      row = { ...base, status: 'pending_payment', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
      await service.processPaymentSuccess(tx);
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', { payment_rail: 'mobile_money', payment_reference: 'RBO-1' }, 'pending_payment');
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('replayed callback for the counted payment does nothing', async () => {
      row = { ...base, status: 'in_review', payment_reference: 'RBO-1' };
      await service.processPaymentSuccess(tx);
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('duplicate / late / wrong-amount payments are credited to the wallet, never lost', async () => {
      row = { ...base, status: 'in_review', payment_reference: 'RBO-OTHER' };
      await service.processPaymentSuccess(tx);
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 12000, referenceId: 'tx1', idempotencyKey: 'boost-unapplied:tx1', skipCashAdvanceRepayment: true })
      );
      jest.clearAllMocks();
      row = { ...base, status: 'pending_payment' };
      await service.processPaymentSuccess({ ...tx, amount: 100 });
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ amount: 100 }));
    });

    it('a concurrent callback that already applied this payment is not credited again', async () => {
      row = { ...base, status: 'pending_payment', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
      boosts.transition.mockImplementation(async () => {
        row = { ...row, status: 'in_review', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
        return false;
      });
      await service.processPaymentSuccess(tx);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('retries instead of crediting when the paid claim loses and the boost is still pending', async () => {
      row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'RBO-1' };
      boosts.transition.mockResolvedValue(false);
      await expect(service.processPaymentSuccess(tx)).rejects.toThrow(/payment claim lost/);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('credits a late Mobile Money payment on a cancelled boost to the wallet', async () => {
      row = { ...base, status: 'cancelled', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
      await service.processPaymentSuccess(tx);
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 12000, idempotencyKey: 'boost-unapplied:tx1' })
      );
    });

    it('throws when crediting an unapplied boost payment fails', async () => {
      row = { ...base, status: 'in_review', payment_reference: 'RBO-OTHER' };
      accounts.registerDepositIfNotExists.mockResolvedValue({ success: false, error: 'ledger down' });
      await expect(service.processPaymentSuccess(tx)).rejects.toThrow(/Could not credit unapplied boost payment/);
    });

    it('failure for the current attempt returns the boost to draft', async () => {
      row = { ...base, status: 'pending_payment', payment_reference: 'RBO-1' };
      await service.processPaymentFailure(tx, 'declined');
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'draft', { payment_reference: null }, 'pending_payment');
      jest.clearAllMocks();
      row = { ...base, status: 'pending_payment', payment_reference: 'RBO-NEWER' };
      await service.processPaymentFailure(tx, 'declined');
      expect(boosts.transition).not.toHaveBeenCalled();
    });
  });

  describe('refunds', () => {
    it('rejected and not fixed: full refund of budget + fee to the wallet', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1' };
      await expect(service.refundRejected('b1', 'biz1')).resolves.toEqual({ refunded: 12000, fee_tax_included: true });
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: 'acc1', amount: 12000, referenceId: 'b1', idempotencyKey: 'boost-refund-rejected:b1' })
      );
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'refunded', { refund_amount: 12000 }, 'rejected');
    });

    it('refund and unapplied credits look up the personal wallet, not location earnings', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1' };
      await service.refundRejected('b1', 'biz1');
      const refundQ = String(hasura.executeQuery.mock.calls.find(([q]) => String(q).includes('BoostWallet'))?.[0]);
      expect(refundQ).toContain('business_location_id: { _is_null: true }');
      expect(refundQ).toContain('is_active: { _eq: true }');

      hasura.executeQuery.mockClear();
      row = { ...base, status: 'cancelled', payment_rail: 'mobile_money', payment_reference: 'RBO-1' };
      await service.processPaymentSuccess({
        id: 'tx1', entity_id: 'b1', reference: 'RBO-1', amount: 12000, currency: 'XAF',
      });
      const creditQ = String(hasura.executeQuery.mock.calls.find(([q]) => String(q).includes('BoostWallet'))?.[0]);
      expect(creditQ).toContain('business_location_id: { _is_null: true }');
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: 'acc1', idempotencyKey: 'boost-unapplied:tx1' })
      );
    });

    it('only rejected boosts get the full refund', async () => {
      row = { ...base, status: 'active' };
      await expect(service.refundRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('does not refund when resubmit already claimed the rejected boost', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1' };
      hasura.executeMutation.mockResolvedValueOnce({ update_business_boosts: { affected_rows: 0 } });
      await expect(service.refundRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
      expect(boosts.transition).not.toHaveBeenCalled();
    });

    it('finishes a claimed full refund that has not been credited yet', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1', refund_amount: 12000 };
      await service.refundRejected('b1', 'biz1');
      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 12000, idempotencyKey: 'boost-refund-rejected:b1' })
      );
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'refunded', { refund_amount: 12000 }, 'rejected');
    });

    it('auto-refunds stale rejected boosts', async () => {
      row = { ...base, status: 'rejected' };
      await service.autoRefundStaleRejected();
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ amount: 12000 }));
    });

    it('resubmit: archives old ads, clears Meta ids, back to ops review', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1', meta_ad_ids: ['ad1', 'ad2'] };
      await service.resubmitRejected('b1', 'biz1');
      expect(meta.setStatus).toHaveBeenCalledWith('ad1', 'ARCHIVED');
      const resubmit = hasura.executeMutation.mock.calls.find(([q]) => String(q).includes('ResubmitRejectedBoost'));
      expect(String(resubmit?.[0])).toContain('refund_amount: { _is_null: true }');
      expect(resubmit?.[1]).toEqual(expect.objectContaining({
        id: 'b1',
        set: expect.objectContaining({ status: 'in_review', meta_ad_ids: null, approved_at: null }),
      }));
    });

    it('resubmit refuses a boost already claimed for refund', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1', refund_amount: 12000, meta_ad_ids: ['ad1'] };
      await expect(service.resubmitRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
      expect(meta.setStatus).not.toHaveBeenCalled();
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    });

    it('resubmit refuses when the refund claim wins during the update', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1' };
      hasura.executeMutation.mockResolvedValueOnce({ update_business_boosts: { affected_rows: 0 } });
      await expect(service.resubmitRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('unspent → wallet: claims the boost before the credit', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 11.5, meta_campaign_id: 'c1' };
      const order: string[] = [];
      boosts.transition.mockImplementation(async () => {
        order.push('claim');
        return true;
      });
      accounts.registerDepositIfNotExists.mockImplementation(async () => {
        order.push('credit');
        return { success: true };
      });
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'wallet' })).resolves.toMatchObject({ refunded: 5000 });
      expect(order).toEqual(['claim', 'credit']);
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ amount: 5000, idempotencyKey: 'boost-refund-unspent:b1' }));
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'refunded', { refund_amount: 5000, unspent_choice: 'wallet' }, 'completed');
    });

    it('unspent choice lost to the other option moves no money and does not start spend', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 11.5, meta_campaign_id: 'c1', meta_adset_id: 's1', meta_ad_ids: ['a1'] };
      boosts.transition.mockResolvedValue(false);
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'wallet' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'extend' })).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
      expect(meta.activate).not.toHaveBeenCalled();
      expect(meta.updateAdSetSchedule).not.toHaveBeenCalled();
    });

    it('unspent → extend: claims the boost before Meta is turned back on', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 11.5, meta_campaign_id: 'c1', meta_adset_id: 's1', meta_ad_ids: ['a1'] };
      const order: string[] = [];
      boosts.transition.mockImplementation(async () => {
        order.push('claim');
        return true;
      });
      meta.activate.mockImplementation(async () => {
        order.push('activate');
      });
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'extend' })).resolves.toMatchObject({ extra_days: 2 });
      expect(order[0]).toBe('claim');
      expect(order.slice(1)).toEqual(['activate', 'activate', 'activate']);
      expect(meta.updateAdSetSchedule).toHaveBeenCalledWith('s1', null, expect.any(String));
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('retries the wallet credit after the unspent claim landed', async () => {
      row = { ...base, status: 'refunded', unspent_choice: 'wallet', refund_amount: 5000, meta_spend_to_date_cad: 11.5 };
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'wallet' })).resolves.toMatchObject({ refunded: 5000 });
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ amount: 5000, idempotencyKey: 'boost-refund-unspent:b1' }));
    });

    it('no choice when the budget is (almost) fully spent', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 22.9 };
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'wallet' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('activate (starts real spend)', () => {
    it('only submitted, paid boosts with Meta objects; ads, then ad set, then campaign', async () => {
      row = { ...base, status: 'submitted', payment_reference: 'RBO-1', meta_campaign_id: 'c1', meta_adset_id: 's1', meta_ad_ids: ['a1', 'a2'] };
      await expect(service.activate('b1')).resolves.toMatchObject({ status: 'in_meta_review' });
      expect(meta.activate.mock.calls.map((c) => c[0])).toEqual(['a1', 'a2', 's1', 'c1']);
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'in_meta_review', expect.anything(), 'submitted');
    });

    it('refuses anything else', async () => {
      for (const o of [{ status: 'in_review' }, { status: 'submitted', payment_reference: null }, { status: 'submitted', payment_reference: 'x', meta_ad_ids: [] }]) {
        row = { ...base, meta_campaign_id: 'c1', meta_adset_id: 's1', meta_ad_ids: ['a1'], payment_reference: 'x', ...o };
        await expect(service.activate('b1')).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(meta.activate).not.toHaveBeenCalled();
    });
  });
});

describe('BoostPaymentService (Stripe in-app + cancel)', () => {
  let row: Record<string, unknown>;
  let stripeTxs: Array<Record<string, unknown>>;
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('BoostStripeTransactions')) return { stripe_payment_transactions: stripeTxs };
      if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
      return { business_boosts_by_pk: row };
    }),
    executeMutation: jest.fn().mockResolvedValue({ update_business_boosts: { affected_rows: 1 } }),
  };
  const boosts = { transition: jest.fn().mockResolvedValue(true), assertEligible: jest.fn().mockResolvedValue(undefined) };
  const accounts = { registerPaymentIfNotExists: jest.fn(), registerDepositIfNotExists: jest.fn().mockResolvedValue({ success: true }) };
  const routing = { resolveRailForBusiness: jest.fn().mockResolvedValue('stripe') };
  const stripe = {
    createCheckout: jest.fn().mockResolvedValue({ reference: 'ST-NEW', paymentUrl: 'https://pay' }),
    createPaymentIntent: jest.fn().mockResolvedValue({ reference: 'ST-PI', clientSecret: 'pi_secret', transactionId: 'stx-pi' }),
  };
  const stripeDb = { updateTransaction: jest.fn().mockResolvedValue({}) };
  const stripeApi = {
    retrieveCheckoutSession: jest.fn(),
    expireCheckoutSession: jest.fn().mockResolvedValue({}),
    retrievePaymentIntent: jest.fn(),
    cancelPaymentIntent: jest.fn().mockResolvedValue({}),
  };
  const momo = { getProvider: jest.fn(), initiatePayment: jest.fn(), scheduleMockCallback: jest.fn() };
  const momoDb = { createTransaction: jest.fn(), updateTransaction: jest.fn() };
  let service: BoostPaymentService;

  const base = {
    id: 'b1', status: 'draft', business_id: 'biz1', currency: 'CAD', ad_budget_amount: 23, fee_amount: 4.6,
    total_amount: 27.6, meta_spend_cad: 23, meta_spend_to_date_cad: 0, duration_days: 3, payment_reference: null,
    payment_rail: null, updated_at: new Date().toISOString(), meta_campaign_id: null, meta_adset_id: null,
    meta_ad_ids: null, refund_amount: null, unspent_choice: null, ends_at: null, business: { user_id: 'u1', name: 'Shop' },
  };
  const openSession = { id: 'stx1', reference: 'ST-OLD', amount: 27.6, currency: 'CAD', status: 'pending', stripe_session_id: 'cs_old', stripe_payment_intent_id: null, entity_id: 'b1' };
  const openIntent = { id: 'stx2', reference: 'ST-PIOLD', amount: 27.6, currency: 'CAD', status: 'pending', stripe_session_id: null, stripe_payment_intent_id: 'pi_old', entity_id: 'b1' };

  let boostNotify: { notifyGiftedIfCreatedBySuperuser: jest.Mock };
  beforeEach(() => {
    boostNotify = { notifyGiftedIfCreatedBySuperuser: jest.fn().mockResolvedValue(undefined) };
    jest.clearAllMocks();
    row = { ...base };
    stripeTxs = [];
    routing.resolveRailForBusiness.mockResolvedValue('stripe');
    boosts.transition.mockResolvedValue(true);
    hasura.executeMutation.mockResolvedValue({ update_business_boosts: { affected_rows: 1 } });
    service = new BoostPaymentService(
      hasura as never, boosts as never, {} as never, {} as never, accounts as never,
      routing as never, stripe as never, stripeDb as never, stripeApi as never, momo as never, momoDb as never, boostNotify as never
    );
  });

  const pay = (extra: Record<string, unknown> = {}) =>
    service.initiatePayment({ businessId: 'biz1', userId: 'u1', boostId: 'b1', method: 'rail', ...extra });

  it('payment_sheet: PaymentIntent with the orders contract (client secret, reference, transaction id)', async () => {
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({
      payment_rail: 'stripe',
      payment_method: 'payment_sheet',
      payment_intent_client_secret: 'pi_secret',
      payment_reference: 'ST-PI',
      reference: 'ST-PI',
      payment_transaction: { transaction_id: 'stx-pi', mode: 'stripe' },
      paymentPending: true,
      amount: 27.6,
    });
    expect(stripe.createPaymentIntent).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 27.6, currency: 'CAD', paymentEntity: 'business_boost', entityId: 'b1', captureMethod: 'automatic' })
    );
    expect(stripe.createCheckout).not.toHaveBeenCalled();
  });

  it('stripe pending_payment can be retried right away and the old open Checkout session is expired first', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'open', payment_status: 'unpaid' });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({ payment_intent_client_secret: 'pi_secret' });
    expect(stripeApi.expireCheckoutSession).toHaveBeenCalledWith('cs_old');
    expect(stripeDb.updateTransaction).toHaveBeenCalledWith('stx1', expect.objectContaining({ status: 'cancelled' }));
  });

  it('retry: if Stripe shows the earlier attempt paid (late webhook), marks the boost paid and opens nothing new', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'complete', payment_status: 'paid' });
    boosts.transition.mockImplementation(async (_id: string, to: string) => {
      if (to === 'paid') row = { ...row, status: 'in_review', payment_reference: 'ST-OLD' };
      return true;
    });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({ already_paid: true, paymentPending: false });
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.objectContaining({ payment_reference: 'ST-OLD' }), 'pending_payment');
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
    expect(stripeApi.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('retry refuses to open a new attempt when Stripe cannot confirm the old one is closed', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe' };
    stripeTxs = [openIntent];
    stripeApi.retrievePaymentIntent.mockRejectedValue(new Error('stripe down'));
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toBeTruthy();
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
  });

  it('retry does not cancel a PaymentIntent row that has no Stripe id yet', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe' };
    stripeTxs = [{
      id: 'stx-inflight', reference: 'ST-INFLIGHT', amount: 27.6, currency: 'CAD', status: 'pending',
      stripe_session_id: null, stripe_payment_intent_id: null, entity_id: 'b1', created_at: new Date().toISOString(),
    }];
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toMatchObject({ status: 409 });
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
    expect(stripeApi.cancelPaymentIntent).not.toHaveBeenCalled();
  });

  it('retry closes an old Stripe row that never received an id, then opens a new attempt', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe' };
    stripeTxs = [{
      id: 'stx-orphan', reference: 'ST-ORPHAN', amount: 27.6, currency: 'CAD', status: 'pending',
      stripe_session_id: null, stripe_payment_intent_id: null, entity_id: 'b1',
      created_at: new Date(Date.now() - 120_000).toISOString(),
    }];
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({ payment_intent_client_secret: 'pi_secret' });
    expect(stripeDb.updateTransaction).toHaveBeenCalledWith('stx-orphan', expect.objectContaining({ status: 'cancelled' }));
    expect(stripe.createPaymentIntent).toHaveBeenCalled();
  });

  it('retry applies a Stripe row already marked success and opens nothing new', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [{ ...openSession, status: 'success' }];
    boosts.transition.mockImplementation(async (_id: string, to: string) => {
      if (to === 'paid') row = { ...row, status: 'in_review', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
      return true;
    });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({
      already_paid: true,
      payment_rail: 'stripe',
      paymentPending: false,
    });
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
    expect(stripeApi.expireCheckoutSession).not.toHaveBeenCalled();
    expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
  });

  it('retry does not mark a Stripe row cancelled when the paid re-read fails', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession
      .mockResolvedValueOnce({ status: 'open', payment_status: 'unpaid' })
      .mockRejectedValueOnce(new Error('stripe down'));
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toMatchObject({ status: 502 });
    expect(stripeApi.expireCheckoutSession).toHaveBeenCalledWith('cs_old');
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
  });

  it('retry refuses a processing PaymentIntent and does not open a new attempt', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-PIOLD' };
    stripeTxs = [openIntent];
    stripeApi.retrievePaymentIntent.mockResolvedValue({ status: 'processing' });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toMatchObject({ status: 409 });
    expect(stripeApi.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
  });

  it('retry treats a PaymentIntent that succeeds while it is being cancelled as already paid', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-PIOLD' };
    stripeTxs = [openIntent];
    stripeApi.retrievePaymentIntent
      .mockResolvedValueOnce({ status: 'requires_payment_method' })
      .mockResolvedValueOnce({ status: 'succeeded' });
    boosts.transition.mockImplementation(async (_id: string, to: string) => {
      if (to === 'paid') row = { ...row, status: 'in_review', payment_reference: 'ST-PIOLD' };
      return true;
    });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({ already_paid: true, paymentPending: false });
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.objectContaining({ payment_reference: 'ST-PIOLD' }), 'pending_payment');
  });

  it('retry / cancel: a delayed payment still processing (Klarna) is neither settled as paid nor closed', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'complete', payment_status: 'unpaid' });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toMatchObject({ status: 409 });
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).rejects.toMatchObject({ status: 409 });
    expect(boosts.transition).not.toHaveBeenCalled();
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
  });

  it('MoMo pending_payment still waits for the 30-minute retry window', async () => {
    routing.resolveRailForBusiness.mockResolvedValue('mobile_money');
    row = { ...base, currency: 'XAF', status: 'pending_payment', payment_rail: 'mobile_money' };
    await expect(pay({ phoneNumber: '+237670000000' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cancel: draft → cancelled, nothing on Stripe', async () => {
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).resolves.toMatchObject({ status: 'cancelled' });
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'cancelled', {}, 'draft');
    expect(stripeApi.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('cancel: pending Stripe payment expires the Checkout session and cancels the PaymentIntent', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession, openIntent];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'open', payment_status: 'unpaid' });
    stripeApi.retrievePaymentIntent.mockResolvedValue({ status: 'requires_payment_method' });
    boosts.transition.mockImplementation(async (_id: string, to: string, _extra: unknown, from: string) =>
      to !== 'cancelled' || from === row.status
    );
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).resolves.toMatchObject({ status: 'cancelled', stripe_attempts_closed: true });
    expect(stripeApi.expireCheckoutSession).toHaveBeenCalledWith('cs_old');
    expect(stripeApi.cancelPaymentIntent).toHaveBeenCalledWith('pi_old', 'boost_cancel_pi_ST-PIOLD');
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'cancelled', {}, 'pending_payment');
  });

  it('cancel is refused when the Stripe attempt is already paid, and the boost is marked paid', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'complete', payment_status: 'paid' });
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.anything(), 'pending_payment');
    expect(boosts.transition).not.toHaveBeenCalledWith('b1', 'cancelled', expect.anything(), expect.anything());
  });

  it('cancel: refuses other businesses and paid / live boosts; idempotent when already cancelled', async () => {
    await expect(service.cancelUnpaidBoost('b1', 'other')).rejects.toBeTruthy();
    row = { ...base, status: 'in_review' };
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
    row = { ...base, status: 'cancelled' };
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).resolves.toMatchObject({ status: 'cancelled', already_cancelled: true });
  });

  it('cancel loses the race to the payment webhook: reports the current status', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'mobile_money' };
    boosts.transition.mockImplementation(async (_id: string, to: string) => {
      if (to === 'cancelled') {
        row = { ...row, status: 'in_review' };
        return false;
      }
      return true;
    });
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).rejects.toThrow(/in_review/);
  });

  it('refuses a wallet payment while a card attempt is still inside the 30-minute window, and does not debit', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    stripeTxs = [openSession];
    await expect(service.initiatePayment({ businessId: 'biz1', userId: 'u1', boostId: 'b1', method: 'wallet' })).rejects.toBeInstanceOf(BadRequestException);
    expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
    expect(stripeApi.retrieveCheckoutSession).not.toHaveBeenCalled();
    expect(stripeApi.expireCheckoutSession).not.toHaveBeenCalled();
  });

  it('after the retry window, wallet pay closes the open card attempt before debiting', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD', updated_at: new Date(Date.now() - 3600_000).toISOString() };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'open', payment_status: 'unpaid' });
    accounts.registerPaymentIfNotExists.mockResolvedValue({ success: true });
    await service.initiatePayment({ businessId: 'biz1', userId: 'u1', boostId: 'b1', method: 'wallet' });
    expect(stripeApi.expireCheckoutSession).toHaveBeenCalledWith('cs_old');
    expect(accounts.registerPaymentIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ amount: 27.6, idempotencyKey: 'boost-wallet-pay:b1' }));
    expect(stripeApi.expireCheckoutSession.mock.invocationCallOrder[0]).toBeLessThan(accounts.registerPaymentIfNotExists.mock.invocationCallOrder[0]);
  });

  it('after the retry window, a card attempt Stripe already paid is not also debited from the wallet', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-OLD', updated_at: new Date(Date.now() - 3600_000).toISOString() };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'complete', payment_status: 'paid' });
    await expect(service.initiatePayment({ businessId: 'biz1', userId: 'u1', boostId: 'b1', method: 'wallet' })).resolves.toMatchObject({
      already_paid: true,
      paymentPending: false,
    });
    expect(accounts.registerPaymentIfNotExists).not.toHaveBeenCalled();
    expect(stripeApi.expireCheckoutSession).not.toHaveBeenCalled();
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.objectContaining({ payment_reference: 'ST-OLD' }), 'pending_payment');
  });

  it('does not open a PaymentIntent when the payment claim loses', async () => {
    hasura.executeMutation.mockResolvedValueOnce({ update_business_boosts: { affected_rows: 0 } });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toThrow(/already started/);
    expect(stripe.createPaymentIntent).not.toHaveBeenCalled();
    expect(boosts.transition).not.toHaveBeenCalled();
  });

  it('returns the boost to draft when Stripe creates a PaymentIntent with no client secret', async () => {
    stripe.createPaymentIntent.mockResolvedValueOnce({ reference: 'ST-PI', clientSecret: null, transactionId: 'stx-pi' });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).rejects.toMatchObject({ status: 502 });
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'draft', { payment_reference: null }, 'pending_payment');
    const references = hasura.executeMutation.mock.calls.map((c) => c[1]?.set?.payment_reference);
    expect(references).not.toContain('ST-PI');
  });

  it('retries after an already-canceled PaymentIntent without canceling it again', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-PIOLD' };
    stripeTxs = [openIntent];
    stripeApi.retrievePaymentIntent.mockResolvedValue({ status: 'canceled' });
    await expect(pay({ stripePaymentMethod: 'payment_sheet' })).resolves.toMatchObject({ payment_intent_client_secret: 'pi_secret' });
    expect(stripeApi.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(stripeDb.updateTransaction).toHaveBeenCalledWith('stx2', expect.objectContaining({ status: 'cancelled' }));
    expect(stripe.createPaymentIntent).toHaveBeenCalled();
  });

  it('does not cancel a PaymentIntent Stripe has already marked succeeded', async () => {
    row = { ...base, status: 'pending_payment', payment_rail: 'stripe', payment_reference: 'ST-PIOLD' };
    stripeTxs = [openIntent];
    stripeApi.retrievePaymentIntent.mockResolvedValue({ status: 'succeeded' });
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
    expect(stripeApi.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'paid', expect.objectContaining({ payment_reference: 'ST-PIOLD' }), 'pending_payment');
    expect(boosts.transition).not.toHaveBeenCalledWith('b1', 'cancelled', expect.anything(), expect.anything());
  });

  it('cancels a draft that still has a paid Checkout session without expiring that session', async () => {
    row = { ...base, status: 'draft', payment_rail: 'stripe' };
    stripeTxs = [openSession];
    stripeApi.retrieveCheckoutSession.mockResolvedValue({ status: 'complete', payment_status: 'paid' });
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).resolves.toMatchObject({ status: 'cancelled' });
    expect(stripeApi.expireCheckoutSession).not.toHaveBeenCalled();
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
    expect(boosts.transition).toHaveBeenCalledWith('b1', 'cancelled', {}, 'draft');
  });

  it('leaves a processing PaymentIntent alone when cancelling a draft', async () => {
    row = { ...base, status: 'draft', payment_rail: 'stripe' };
    stripeTxs = [openIntent];
    stripeApi.retrievePaymentIntent.mockResolvedValue({ status: 'processing' });
    await expect(service.cancelUnpaidBoost('b1', 'biz1')).resolves.toMatchObject({ status: 'cancelled' });
    expect(stripeApi.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(stripeDb.updateTransaction).not.toHaveBeenCalled();
  });

  it('a late payment on a cancelled boost is credited to the wallet, never applied', async () => {
    row = { ...base, status: 'cancelled', payment_rail: 'stripe', payment_reference: 'ST-OLD' };
    await service.processPaymentSuccess({ id: 'stx1', entity_id: 'b1', reference: 'ST-OLD', amount: 27.6, currency: 'CAD' });
    expect(boosts.transition).not.toHaveBeenCalled();
    expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'boost-unapplied:stx1' }));
  });
});

describe('BoostPaymentService (gift notification when paid)', () => {
  const hasura = { executeQuery: jest.fn(), executeMutation: jest.fn().mockResolvedValue({ update_business_boosts: { affected_rows: 1 } }) };
  const boosts = { transition: jest.fn() };
  const accounts = { registerPaymentIfNotExists: jest.fn().mockResolvedValue({ success: true }) };
  let boostNotify: { notifyGiftedIfCreatedBySuperuser: jest.Mock };
  let service: BoostPaymentService;
  let row: Record<string, unknown>;
  const base = {
    id: 'b1', status: 'pending_payment', business_id: 'biz1', currency: 'XAF', ad_budget_amount: 10000, fee_amount: 2000,
    total_amount: 12000, meta_spend_cad: 23, meta_spend_to_date_cad: 0, duration_days: 3, payment_reference: 'RBO-1',
    payment_rail: 'mobile_money', updated_at: new Date().toISOString(), meta_campaign_id: null, meta_adset_id: null,
    meta_ad_ids: null, refund_amount: null, unspent_choice: null, ends_at: null, business: { user_id: 'u1', name: 'Shop' },
  };
  const tx = { id: 'tx1', entity_id: 'b1', reference: 'RBO-1', amount: 12000, currency: 'XAF' };

  beforeEach(() => {
    jest.clearAllMocks();
    boostNotify = { notifyGiftedIfCreatedBySuperuser: jest.fn().mockResolvedValue(undefined) };
    row = { ...base };
    hasura.executeQuery.mockImplementation(async () => ({ business_boosts_by_pk: { ...row } }));
    boosts.transition.mockResolvedValue(true);
    service = new BoostPaymentService(
      hasura as never, boosts as never, {} as never, {} as never, accounts as never,
      {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, boostNotify as never
    );
  });

  it('checks for a superuser gift once the payment marks the boost paid', async () => {
    await service.processPaymentSuccess(tx);
    expect(boostNotify.notifyGiftedIfCreatedBySuperuser).toHaveBeenCalledTimes(1);
    expect(boostNotify.notifyGiftedIfCreatedBySuperuser).toHaveBeenCalledWith('b1');
  });

  it('does not check again on a replayed callback (payment already counted)', async () => {
    row = { ...base, status: 'in_review' };
    await service.processPaymentSuccess(tx);
    expect(boostNotify.notifyGiftedIfCreatedBySuperuser).not.toHaveBeenCalled();
  });

  it('does not check when the paid transition lost the race to another worker', async () => {
    boosts.transition.mockResolvedValue(false);
    await service.processPaymentSuccess(tx).catch(() => undefined);
    expect(boostNotify.notifyGiftedIfCreatedBySuperuser).not.toHaveBeenCalled();
  });

  it('payment still succeeds if the notification rejects unexpectedly', async () => {
    boostNotify.notifyGiftedIfCreatedBySuperuser.mockRejectedValueOnce(new Error('notify down'));
    await expect(service.processPaymentSuccess(tx)).resolves.toBeUndefined();
  });
});
