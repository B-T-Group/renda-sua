import { ConflictException } from '@nestjs/common';
import { MobilePaymentPhonesService } from './mobile-payment-phones.service';

describe('MobilePaymentPhonesService', () => {
  const hasuraSystemService = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
    getRendasuaHQUser: jest.fn(),
    getAccount: jest.fn(),
  };
  const mobilePaymentsDatabaseService = {
    createTransaction: jest.fn(),
    updateTransaction: jest.fn(),
    getTransactionById: jest.fn(),
  };
  const mobilePaymentsService = {
    getProvider: jest.fn(),
    getProviderForCountry: jest.fn(),
    initiatePayment: jest.fn(),
  };
  const giveChangePayoutService = {
    executeGiveChangePayout: jest.fn(),
  };
  const merchantLifecycleService = {
    getBusinessIdForUser: jest.fn(),
    upsertPaymentAccount: jest.fn(),
  };
  const paymentRoutingService = {
    resolveRailForUser: jest.fn(),
    resolveRailForCountry: jest.fn(),
  };
  const mobilePaymentPhoneSeedService = {
    ensureFromContactPhone: jest.fn(),
    linkPhoneToLocation: jest.fn(),
    ensureAndLinkContactPhoneToLocation: jest.fn(),
  };

  let service: MobilePaymentPhonesService;

  const phoneRow = {
    id: 'phone-1',
    user_id: 'user-1',
    phone_e164: '+237600000001',
    is_verified: false,
    is_default: false,
    verified_at: null,
    last_verification_transaction_id: 'tx-1',
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MobilePaymentPhonesService(
      hasuraSystemService as never,
      mobilePaymentsDatabaseService as never,
      mobilePaymentsService as never,
      giveChangePayoutService as never,
      merchantLifecycleService as never,
      paymentRoutingService as never,
      mobilePaymentPhoneSeedService as never
    );
    paymentRoutingService.resolveRailForUser.mockResolvedValue('mobile_money');
    mobilePaymentsService.getProvider.mockReturnValue({});
  });

  describe('getBusinessPhoneVerificationStep', () => {
    it('is incomplete when only some locations have a verified phone', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        business_locations: [
          { id: 'loc-1', mobile_payment_phone: { is_verified: true } },
          { id: 'loc-2', mobile_payment_phone: { is_verified: false } },
        ],
      });

      const step = await service.getBusinessPhoneVerificationStep(
        'user-1',
        'biz-1'
      );

      expect(step.complete).toBe(false);
      expect(step.hasVerifiedPhone).toBe(true);
      expect(step.locationCountNeedingPhone).toBe(1);
    });

    it('is complete only when every active location is verified', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        business_locations: [
          { id: 'loc-1', mobile_payment_phone: { is_verified: true } },
          { id: 'loc-2', mobile_payment_phone: { is_verified: true } },
        ],
      });

      const step = await service.getBusinessPhoneVerificationStep(
        'user-1',
        'biz-1'
      );

      expect(step.complete).toBe(true);
      expect(step.locationCountNeedingPhone).toBe(0);
    });
  });

  describe('updateForUser', () => {
    it('clears verification when E164 changes', async () => {
      jest.spyOn(service, 'getByIdForUser').mockResolvedValue(phoneRow);
      jest.spyOn(service as any, 'findByUserAndE164').mockResolvedValue(null);
      jest.spyOn(service as any, 'syncLocationPhonesFromRegistry').mockResolvedValue(undefined);
      jest.spyOn(service, 'onVerificationLost').mockResolvedValue(undefined);

      hasuraSystemService.executeMutation.mockResolvedValue({
        update_user_mobile_payment_phones_by_pk: {
          ...phoneRow,
          phone_e164: '+237600000002',
          is_verified: false,
        },
      });

      const updated = await service.updateForUser(
        'user-1',
        'phone-1',
        '237',
        '600000002'
      );

      expect(updated.is_verified).toBe(false);
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
        expect.stringContaining('is_verified: false'),
        expect.objectContaining({ id: 'phone-1', phone: '+237600000002' })
      );
      expect(service.onVerificationLost).toHaveBeenCalledWith('user-1');
    });
  });

  describe('deleteForUser', () => {
    it('unlinks locations and agent then deletes', async () => {
      jest.spyOn(service, 'getByIdForUser').mockResolvedValue(phoneRow);
      jest.spyOn(service as any, 'maybeUnverifyAgent').mockResolvedValue(undefined);
      hasuraSystemService.executeMutation.mockResolvedValue({});

      await service.deleteForUser('user-1', 'phone-1');

      const mutations = hasuraSystemService.executeMutation.mock.calls.map(
        (c) => c[0] as string
      );
      expect(mutations.some((q) => q.includes('UnlinkLocPhones'))).toBe(true);
      expect(mutations.some((q) => q.includes('UnlinkAgentPhone'))).toBe(true);
      expect(mutations.some((q) => q.includes('DeletePhone'))).toBe(true);
      expect(service['maybeUnverifyAgent']).toHaveBeenCalledWith('user-1');
    });
  });

  describe('completeVerificationFromTransaction', () => {
    const paymentTx = {
      id: 'tx-1',
      payment_entity: 'phone_verification',
      customer_phone: '+237600000001',
    };

    it('replays refund and activation when phone is already verified', async () => {
      jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue({
        ...phoneRow,
        is_verified: true,
        last_verification_transaction_id: 'tx-1',
      });
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue(paymentTx);
      jest.spyOn(service as any, 'refundVerificationIfNeeded').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'activateAfterVerification').mockResolvedValue(undefined);

      await service.completeVerificationFromTransaction('phone-1', 'tx-1');

      expect(service['markVerified']).not.toHaveBeenCalled();
      expect(service['refundVerificationIfNeeded']).toHaveBeenCalled();
      expect(service['activateAfterVerification']).toHaveBeenCalledWith('user-1');
    });

    it('activates even when the refund fails, and surfaces the failure', async () => {
      jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue(phoneRow);
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue(paymentTx);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'refundVerificationIfNeeded')
        .mockRejectedValue(new Error('payout unavailable'));
      jest.spyOn(service as any, 'activateAfterVerification').mockResolvedValue(undefined);

      await expect(
        service.completeVerificationFromTransaction('phone-1', 'tx-1')
      ).rejects.toThrow(/refund: payout unavailable/);

      expect(service['markVerified']).toHaveBeenCalledWith('phone-1', 'tx-1');
      expect(service['activateAfterVerification']).toHaveBeenCalledWith('user-1');
    });

    it('refunds even when activation fails, and surfaces the failure', async () => {
      jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue(phoneRow);
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue(paymentTx);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'refundVerificationIfNeeded').mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'activateAfterVerification')
        .mockRejectedValue(new Error('agent lookup failed'));

      await expect(
        service.completeVerificationFromTransaction('phone-1', 'tx-1')
      ).rejects.toThrow(/activation: agent lookup failed/);

      expect(service['refundVerificationIfNeeded']).toHaveBeenCalled();
    });

    it('marks verified and activates on first success', async () => {
      jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue(phoneRow);
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue(paymentTx);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'refundVerificationIfNeeded').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'activateAfterVerification').mockResolvedValue(undefined);

      await service.completeVerificationFromTransaction('phone-1', 'tx-1');

      expect(service['markVerified']).toHaveBeenCalledWith('phone-1', 'tx-1');
      expect(service['activateAfterVerification']).toHaveBeenCalledWith('user-1');
    });

    it('ignores stale callbacks for a superseded verification tx', async () => {
      jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue({
        ...phoneRow,
        last_verification_transaction_id: 'tx-new',
      });
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'refundSupersededVerificationIfSuccessful')
        .mockResolvedValue(undefined);

      await service.completeVerificationFromTransaction('phone-1', 'tx-1');

      expect(service['markVerified']).not.toHaveBeenCalled();
      expect(
        service['refundSupersededVerificationIfSuccessful']
      ).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'phone-1' }),
        'tx-1'
      );
    });

    it('refunds superseded successful verification charges', async () => {
      jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue({
        ...phoneRow,
        last_verification_transaction_id: 'tx-new',
      });
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue({
        id: 'tx-1',
        payment_entity: 'phone_verification',
        status: 'success',
        customer_phone: '+237600000001',
      });
      jest
        .spyOn(service as any, 'refundVerificationTransaction')
        .mockResolvedValue(undefined);

      await service.completeVerificationFromTransaction('phone-1', 'tx-1');

      expect(service['refundVerificationTransaction']).toHaveBeenCalledWith(
        '+237600000001',
        'tx-1'
      );
    });
  });

  describe('getVerificationMethod', () => {
    it('defaults to question when config is missing', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        application_configurations: [],
      });
      await expect(service.getVerificationMethod()).resolves.toBe('question');
    });

    it('returns transaction when configured', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        application_configurations: [{ string_value: 'transaction' }],
      });
      await expect(service.getVerificationMethod()).resolves.toBe('transaction');
    });
  });

  describe('confirmVerification', () => {
    it('marks the phone verified when method is question', async () => {
      jest.spyOn(service, 'getVerificationMethod').mockResolvedValue('question');
      jest.spyOn(service, 'getByIdForUser')
        .mockResolvedValueOnce(phoneRow)
        .mockResolvedValueOnce({ ...phoneRow, is_verified: true });
      jest.spyOn(service as any, 'assertMobileMoneyRail').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'activateAfterVerification').mockResolvedValue(undefined);

      const result = await service.confirmVerification('user-1', 'phone-1');

      expect(service['markVerified']).toHaveBeenCalledWith('phone-1', null);
      expect(service['activateAfterVerification']).toHaveBeenCalledWith('user-1');
      expect(result.is_verified).toBe(true);
    });

    it('still returns verified phone when activation fails', async () => {
      jest.spyOn(service, 'getVerificationMethod').mockResolvedValue('question');
      jest.spyOn(service, 'getByIdForUser')
        .mockResolvedValueOnce(phoneRow)
        .mockResolvedValueOnce({ ...phoneRow, is_verified: true });
      jest.spyOn(service as any, 'assertMobileMoneyRail').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'activateAfterVerification')
        .mockRejectedValue(new Error('agent lookup failed'));

      const result = await service.confirmVerification('user-1', 'phone-1');

      expect(service['markVerified']).toHaveBeenCalledWith('phone-1', null);
      expect(result.is_verified).toBe(true);
    });

    it('rejects when method is transaction', async () => {
      jest.spyOn(service, 'getVerificationMethod').mockResolvedValue('transaction');
      await expect(
        service.confirmVerification('user-1', 'phone-1')
      ).rejects.toThrow(/Question-based verification is not enabled/);
    });

    it('links and releases held payouts when the phone is already verified', async () => {
      jest.spyOn(service, 'getVerificationMethod').mockResolvedValue('question');
      jest.spyOn(service, 'getByIdForUser').mockResolvedValue({
        ...phoneRow,
        is_verified: true,
      });
      jest.spyOn(service as any, 'assertMobileMoneyRail').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
      jest.spyOn(service as any, 'activateAfterVerification').mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'releaseHeldLocationPayoutsForUser')
        .mockResolvedValue(undefined);

      const result = await service.confirmVerification('user-1', 'phone-1');

      expect(service['markVerified']).not.toHaveBeenCalled();
      expect(service['activateAfterVerification']).not.toHaveBeenCalled();
      expect(service['releaseHeldLocationPayoutsForUser']).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ id: 'phone-1', is_verified: true })
      );
      expect(result.is_verified).toBe(true);
    });
  });

  describe('initiateVerification', () => {
    it('rejects when method is question', async () => {
      jest.spyOn(service, 'getVerificationMethod').mockResolvedValue('question');
      await expect(
        service.initiateVerification('user-1', 'phone-1')
      ).rejects.toThrow(/Transaction-based verification is not enabled/);
    });
    describe('transaction mode routing by phone country', () => {
      const countryProvider = (tgActive: boolean) => async (iso: string | null) => {
        if (iso === 'CM') return 'freemopay';
        if (iso === 'TG') return tgActive ? 'fedapay' : 'mypvit';
        return 'mypvit';
      };

      const arrange = (phoneE164: string, tgActive = true) => {
        jest.spyOn(service, 'getVerificationMethod').mockResolvedValue('transaction');
        jest.spyOn(service as any, 'getByIdForUser').mockResolvedValue({
          ...phoneRow,
          phone_e164: phoneE164,
          last_verification_transaction_id: null,
        });
        mobilePaymentsService.getProviderForCountry.mockImplementation(
          countryProvider(tgActive)
        );
        hasuraSystemService.getRendasuaHQUser.mockResolvedValue({ id: 'hq-user' });
        hasuraSystemService.getAccount.mockImplementation(
          async (_id: string, currency: string) => ({ id: `hq-${currency}` })
        );
        hasuraSystemService.executeMutation.mockResolvedValue({});
        mobilePaymentsDatabaseService.createTransaction.mockResolvedValue({ id: 'tx-v' });
        mobilePaymentsService.initiatePayment.mockResolvedValue({
          success: true,
          transactionId: 'ptx-1',
        });
      };

      it.each([
        ['+22896000000', 'TG', 'fedapay', 'XOF'],
        ['+237600000001', 'CM', 'freemopay', 'XAF'],
        ['+24162000000', 'GA', 'mypvit', 'XAF'],
      ])('%s -> %s routes to %s in %s', async (phone, iso, provider, currency) => {
        arrange(phone);

        await service.initiateVerification('user-1', 'phone-1');

        expect(mobilePaymentsService.getProviderForCountry).toHaveBeenCalledWith(iso);
        expect(mobilePaymentsService.getProvider).not.toHaveBeenCalled();
        expect(hasuraSystemService.getAccount).toHaveBeenCalledWith('hq-user', currency);
        expect(mobilePaymentsDatabaseService.createTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ provider, currency, account_id: `hq-${currency}` })
        );
        expect(mobilePaymentsService.initiatePayment).toHaveBeenCalledWith(
          expect.objectContaining({
            provider,
            currency,
            customerPhone: phone,
            callbackUrl: expect.stringMatching(
              new RegExp(`/mobile-payments/callback/${provider}$`)
            ),
          }),
          expect.any(String)
        );
      });

      it('refuses a +228 number while FedaPay TG is off, before any charge row', async () => {
        arrange('+22896000000', false);

        await expect(
          service.initiateVerification('user-1', 'phone-1')
        ).rejects.toThrow(/not available in Togo/);
        expect(mobilePaymentsDatabaseService.createTransaction).not.toHaveBeenCalled();
        expect(mobilePaymentsService.initiatePayment).not.toHaveBeenCalled();
      });
    });
  });

  describe('refundVerificationTransaction', () => {
    beforeEach(() => {
      jest.spyOn(service as any, 'findRefundForVerification').mockResolvedValue(null);
      hasuraSystemService.getRendasuaHQUser.mockResolvedValue({ id: 'hq-user' });
      hasuraSystemService.getAccount.mockImplementation(
        async (_id: string, currency: string) => ({ id: `hq-${currency}` })
      );
      mobilePaymentsService.getProviderForCountry.mockImplementation(
        async (iso: string | null) =>
          iso === 'TG' ? 'fedapay' : iso === 'CM' ? 'freemopay' : 'mypvit'
      );
    });

    it.each([
      ['+22896000000', 'fedapay', 'XOF'],
      ['+237600000001', 'freemopay', 'XAF'],
      ['+24162000000', 'mypvit', 'XAF'],
    ])('refunds %s via %s in %s from the HQ account in that currency', async (phone, provider, currency) => {
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue(null);
      await (service as any).refundVerificationTransaction(phone, 'tx-1');

      expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
        expect.objectContaining({
          provider,
          currency,
          customerPhone: phone,
          accountId: `hq-${currency}`,
          entityId: 'tx-1',
        }),
        { throwOnWithdrawalFailure: false }
      );
    });

    it('refunds through the stored charge rail even if TG was switched off since', async () => {
      mobilePaymentsService.getProviderForCountry.mockResolvedValue('mypvit');
      mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue({
        id: 'tx-1',
        provider: 'fedapay',
        currency: 'XOF',
      });

      await (service as any).refundVerificationTransaction('+22896000000', 'tx-1');

      expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'fedapay', currency: 'XOF', accountId: 'hq-XOF' }),
        { throwOnWithdrawalFailure: false }
      );
    });
  });

  describe('findRefundForVerification', () => {
    it('types entity_id and status as text, not enums', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        mobile_payment_transactions: [],
      });

      await (service as any).findRefundForVerification(
        'tx-1',
        '+237600000001'
      );

      const [query, variables] =
        hasuraSystemService.executeQuery.mock.calls[0];
      expect(query).toContain('$entityId: String!');
      expect(query).not.toContain('uuid!');
      expect(query).toContain('_in: ["success", "pending"]');
      expect(variables).toEqual({
        entityId: 'tx-1',
        desc: 'Phone verification refund +237600000001',
      });
    });
  });

  describe('setDefaultForUser', () => {
    it('clears other defaults then marks the phone default', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        user_mobile_payment_phones: [{ ...phoneRow, is_default: false }],
      });
      hasuraSystemService.executeMutation
        .mockResolvedValueOnce({
          update_user_mobile_payment_phones: { affected_rows: 1 },
        })
        .mockResolvedValueOnce({
          update_user_mobile_payment_phones_by_pk: {
            ...phoneRow,
            is_default: true,
          },
        });

      const result = await service.setDefaultForUser('user-1', 'phone-1');

      expect(result.is_default).toBe(true);
      expect(hasuraSystemService.executeMutation).toHaveBeenCalledTimes(2);
    });
  });

  describe('resolveCheckoutPaymentPhone', () => {
    it('uses an explicit registry phone and marks it default', async () => {
      jest.spyOn(service, 'getByIdForUser').mockResolvedValue({
        ...phoneRow,
        is_default: false,
      } as any);
      jest.spyOn(service, 'setDefaultForUser').mockResolvedValue({
        ...phoneRow,
        is_default: true,
      } as any);

      const result = await service.resolveCheckoutPaymentPhone({
        userId: 'user-1',
        mobilePaymentPhoneId: 'phone-1',
      });

      expect(result).toEqual({
        phoneE164: '+237600000001',
        phoneId: 'phone-1',
        source: 'registry',
      });
      expect(service.setDefaultForUser).toHaveBeenCalledWith('user-1', 'phone-1');
    });

    it('falls back to profile and links when no default exists', async () => {
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({
          user_mobile_payment_phones: [],
        })
        .mockResolvedValueOnce({
          user_mobile_payment_phones: [],
        });
      mobilePaymentPhoneSeedService.ensureFromContactPhone.mockResolvedValue({
        ...phoneRow,
        is_default: false,
      });
      jest.spyOn(service, 'setDefaultForUser').mockResolvedValue({
        ...phoneRow,
        is_default: true,
      } as any);

      const result = await service.resolveCheckoutPaymentPhone({
        userId: 'user-1',
        profilePhone: '+237600000001',
        profileCountry: 'CM',
        linkProfileIfNeeded: true,
      });

      expect(result.source).toBe('registry');
      expect(result.phoneId).toBe('phone-1');
      expect(
        mobilePaymentPhoneSeedService.ensureFromContactPhone
      ).toHaveBeenCalled();
    });

    it('promotes an existing registry phone when none is marked default', async () => {
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({ user_mobile_payment_phones: [] })
        .mockResolvedValueOnce({
          user_mobile_payment_phones: [{ ...phoneRow, is_default: false }],
        });
      jest.spyOn(service, 'setDefaultForUser').mockResolvedValue({
        ...phoneRow,
        is_default: true,
      } as any);

      const result = await service.resolveCheckoutPaymentPhone({
        userId: 'user-1',
      });

      expect(result).toEqual({
        phoneE164: '+237600000001',
        phoneId: 'phone-1',
        source: 'registry',
      });
      expect(service.setDefaultForUser).toHaveBeenCalledWith('user-1', 'phone-1');
    });

    it('returns profile source when linking is not possible', async () => {
      hasuraSystemService.executeQuery
        .mockResolvedValueOnce({ user_mobile_payment_phones: [] })
        .mockResolvedValueOnce({ user_mobile_payment_phones: [] });
      mobilePaymentPhoneSeedService.ensureFromContactPhone.mockResolvedValue(
        null
      );

      const result = await service.resolveCheckoutPaymentPhone({
        userId: 'user-1',
        profilePhone: '+15551234567',
        profileCountry: 'US',
        linkProfileIfNeeded: true,
      });

      expect(result).toEqual({
        phoneE164: '+15551234567',
        phoneId: null,
        source: 'profile',
      });
    });
  });
});
