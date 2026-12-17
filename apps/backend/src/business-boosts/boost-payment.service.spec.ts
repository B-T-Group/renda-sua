import { BadRequestException } from '@nestjs/common';
import { BoostPaymentService } from './boost-payment.service';

describe('BoostPaymentService (money)', () => {
  let row: Record<string, unknown>;
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
      if (q.includes('StaleRejected')) return { business_boosts: [{ id: 'b1' }] };
      return { business_boosts_by_pk: row };
    }),
    executeMutation: jest.fn().mockResolvedValue({ update_business_boosts: { affected_rows: 1 } }),
  };
  const boosts = { transition: jest.fn().mockResolvedValue(true) };
  const boostMeta = { archive: jest.fn().mockResolvedValue(undefined) };
  const meta = { kind: 'stub', activate: jest.fn(), updateAdSetSchedule: jest.fn(), setStatus: jest.fn().mockResolvedValue(undefined) };
  const accounts = {
    registerPaymentIfNotExists: jest.fn().mockResolvedValue({ success: true }),
    registerDepositIfNotExists: jest.fn().mockResolvedValue({ success: true }),
  };
  const routing = { resolveRailForBusiness: jest.fn().mockResolvedValue('mobile_money') };
  const stripe = {
    createCheckout: jest.fn().mockResolvedValue({ reference: 'cs_1', paymentUrl: 'https://pay' }),
    createPaymentIntent: jest.fn(),
  };
  const momo = {
    getProvider: jest.fn().mockReturnValue('mtn'),
    initiatePayment: jest.fn().mockResolvedValue({ success: true, transactionId: 'tx-1' }),
    scheduleMockCallback: jest.fn(),
  };
  const momoDb = { createTransaction: jest.fn().mockResolvedValue({ id: 't1' }), updateTransaction: jest.fn() };
  let service: BoostPaymentService;

  const base = {
    id: 'b1', status: 'draft', business_id: 'biz1', currency: 'XAF', ad_budget_amount: 10000, fee_amount: 2000,
    total_amount: 12000, meta_spend_cad: 23, meta_spend_to_date_cad: 0, duration_days: 3, payment_reference: null,
    payment_rail: null, updated_at: new Date().toISOString(), meta_campaign_id: null, meta_adset_id: null,
    meta_ad_ids: null, refund_amount: null, unspent_choice: null, ends_at: null, business: { user_id: 'u1', name: 'Chez Ma' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    row = { ...base };
    boosts.transition.mockResolvedValue(true);
    accounts.registerPaymentIfNotExists.mockResolvedValue({ success: true });
    hasura.executeMutation.mockResolvedValue({ update_business_boosts: { affected_rows: 1 } });
    hasura.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
      if (q.includes('StaleRejected')) return { business_boosts: [{ id: 'b1' }] };
      return { business_boosts_by_pk: row };
    });
    service = new BoostPaymentService(
      hasura as never, boosts as never, boostMeta as never, meta as never, accounts as never,
      routing as never, stripe as never, momo as never, momoDb as never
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
    it('rejected and not fixed: claims refunded, then credits budget + fee', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1' };
      await expect(service.refundRejected('b1', 'biz1')).resolves.toEqual({ refunded: 12000, fee_tax_included: true });
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: 'acc1', amount: 12000, referenceId: 'b1', idempotencyKey: 'boost-refund-rejected:b1' })
      );
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'refunded', { refund_amount: 12000 }, 'rejected');
      expect(boosts.transition.mock.invocationCallOrder[0]).toBeLessThan(
        accounts.registerDepositIfNotExists.mock.invocationCallOrder[0]
      );
    });

    it('rejected refund lost to resubmit: does not credit the wallet', async () => {
      row = { ...base, status: 'rejected', payment_reference: 'RBO-1' };
      boosts.transition.mockResolvedValueOnce(false);
      let loads = 0;
      hasura.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
        loads += 1;
        return { business_boosts_by_pk: { ...row, status: loads === 1 ? 'rejected' : 'in_review' } };
      });
      await expect(service.refundRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'refunded', { refund_amount: 12000 }, 'rejected');
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('already-refunded retry credits the wallet once (idempotent key)', async () => {
      row = { ...base, status: 'refunded', refund_amount: 12000, payment_reference: 'RBO-1' };
      await expect(service.refundRejected('b1', 'biz1')).resolves.toEqual({ refunded: 12000, fee_tax_included: true });
      expect(boosts.transition).not.toHaveBeenCalled();
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: 'boost-refund-rejected:b1', amount: 12000 })
      );
    });

    it('only rejected boosts get the full refund', async () => {
      row = { ...base, status: 'active' };
      await expect(service.refundRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('unspent-refunded boost cannot take the rejected full refund', async () => {
      row = { ...base, status: 'refunded', unspent_choice: 'wallet', refund_amount: 5000 };
      await expect(service.refundRejected('b1', 'biz1')).rejects.toBeInstanceOf(BadRequestException);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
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
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'in_review', expect.objectContaining({ meta_ad_ids: null, meta_product_set_id: null, meta_creative_id: null, approved_at: null }), 'rejected');
    });

    it('unspent → wallet: claims refunded, then credits unspent share (fee kept)', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 11.5, meta_campaign_id: 'c1' };
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'wallet' })).resolves.toMatchObject({ refunded: 5000 });
      expect(accounts.registerDepositIfNotExists).toHaveBeenCalledWith(expect.objectContaining({ amount: 5000, idempotencyKey: 'boost-refund-unspent:b1' }));
      expect(boosts.transition).toHaveBeenCalledWith('b1', 'refunded', { refund_amount: 5000, unspent_choice: 'wallet' }, 'completed');
      expect(boosts.transition.mock.invocationCallOrder[0]).toBeLessThan(
        accounts.registerDepositIfNotExists.mock.invocationCallOrder[0]
      );
    });

    it('unspent → extend: claims active, then moves the Meta end date', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 11.5, meta_campaign_id: 'c1', meta_adset_id: 's1', meta_ad_ids: ['a1'] };
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'extend' })).resolves.toMatchObject({ extra_days: 2 });
      expect(boosts.transition).toHaveBeenCalledWith(
        'b1',
        'active',
        expect.objectContaining({ unspent_choice: 'extend', completed_at: null }),
        'completed'
      );
      expect(boosts.transition.mock.invocationCallOrder[0]).toBeLessThan(meta.updateAdSetSchedule.mock.invocationCallOrder[0]);
      expect(meta.updateAdSetSchedule).toHaveBeenCalledWith('s1', null, expect.any(String));
      expect(meta.activate).toHaveBeenCalledTimes(3);
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
    });

    it('unspent wallet lost to extend: does not credit the wallet or archive', async () => {
      row = { ...base, status: 'completed', meta_spend_to_date_cad: 11.5, meta_campaign_id: 'c1' };
      boosts.transition.mockResolvedValueOnce(false);
      let loads = 0;
      hasura.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
        loads += 1;
        const status = loads === 1 ? 'completed' : 'active';
        return { business_boosts_by_pk: { ...row, status, unspent_choice: loads === 1 ? null : 'extend' } };
      });
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'wallet' })).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(boosts.transition).toHaveBeenCalledWith(
        'b1',
        'refunded',
        expect.objectContaining({ unspent_choice: 'wallet' }),
        'completed'
      );
      expect(accounts.registerDepositIfNotExists).not.toHaveBeenCalled();
      expect(boostMeta.archive).not.toHaveBeenCalled();
    });

    it('unspent extend lost to wallet: does not reactivate Meta', async () => {
      row = {
        ...base,
        status: 'completed',
        meta_spend_to_date_cad: 11.5,
        meta_campaign_id: 'c1',
        meta_adset_id: 's1',
        meta_ad_ids: ['a1'],
      };
      boosts.transition.mockResolvedValueOnce(false);
      let loads = 0;
      hasura.executeQuery.mockImplementation(async (q: string) => {
        if (q.includes('BoostWallet')) return { accounts: [{ id: 'acc1' }] };
        loads += 1;
        if (loads === 1) return { business_boosts_by_pk: row };
        return { business_boosts_by_pk: { ...row, status: 'refunded', unspent_choice: 'wallet', refund_amount: 5000 } };
      });
      await expect(service.settleUnspent({ boostId: 'b1', businessId: 'biz1', choice: 'extend' })).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(boosts.transition).toHaveBeenCalledWith(
        'b1',
        'active',
        expect.objectContaining({ unspent_choice: 'extend' }),
        'completed'
      );
      expect(meta.updateAdSetSchedule).not.toHaveBeenCalled();
      expect(meta.activate).not.toHaveBeenCalled();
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
