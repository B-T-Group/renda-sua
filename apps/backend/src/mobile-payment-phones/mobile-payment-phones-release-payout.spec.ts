import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MobilePaymentPhonesService } from './mobile-payment-phones.service';

describe('MobilePaymentPhonesService confirmVerification + held payout release', () => {
  const hasuraSystemService = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const giveChangePayoutService = {
    executeGiveChangePayout: jest.fn(),
  };
  const merchantLifecycleService = {
    getBusinessIdForUser: jest.fn(),
  };
  const paymentRoutingService = {
    resolveRailForUser: jest.fn(),
  };
  const mobilePaymentPhoneSeedService = {
    linkPhoneToLocation: jest.fn(),
  };
  const mobilePaymentsDatabaseService = {
    getTransactionById: jest.fn(),
  };

  const phoneRow = {
    id: 'phone-1',
    user_id: 'user-1',
    phone_e164: '+237677123456',
    is_verified: false,
    is_default: true,
    verified_at: null,
    last_verification_transaction_id: null,
    created_at: '2026-12-01',
    updated_at: '2026-12-01',
  };

  let service: MobilePaymentPhonesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MobilePaymentPhonesService(
      hasuraSystemService as never,
      mobilePaymentsDatabaseService as never,
      {} as never,
      giveChangePayoutService as never,
      merchantLifecycleService as never,
      paymentRoutingService as never,
      mobilePaymentPhoneSeedService as never
    );
    paymentRoutingService.resolveRailForUser.mockResolvedValue('mobile_money');
    merchantLifecycleService.getBusinessIdForUser.mockResolvedValue('biz-1');
    giveChangePayoutService.executeGiveChangePayout.mockResolvedValue({});
    hasuraSystemService.executeMutation.mockResolvedValue({});
  });

  it('links the confirmed phone to an owned businessLocationId and releases held wallet balance', async () => {
    let verified = false;
    hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
      if (q.includes('MarkVerified')) verified = true;
      return {};
    });
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return {
          user_mobile_payment_phones: [{ ...phoneRow, is_verified: verified }],
        };
      }
      if (q.includes('AssertLocOwner')) {
        return { business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' } };
      }
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [{ id: 'loc-1', auto_withdraw_commissions: true }],
        };
      }
      if (q.includes('HeldLocationAccounts')) {
        return {
          accounts: [
            {
              id: 'acct-1',
              currency: 'XAF',
              available_balance: 12500,
              business_location_id: 'loc-1',
            },
          ],
        };
      }
      return {};
    });

    const res = await service.confirmVerification('user-1', 'phone-1', 'loc-1');
    expect(res.is_verified).toBe(true);
    expect(mobilePaymentPhoneSeedService.linkPhoneToLocation).toHaveBeenCalledWith(
      'loc-1',
      expect.objectContaining({ id: 'phone-1', is_verified: true })
    );
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12500,
        currency: 'XAF',
        customerPhone: '+237677123456',
        accountId: 'acct-1',
      }),
      { throwOnWithdrawalFailure: false }
    );
  });

  it('rejects linking a businessLocationId owned by another business without marking verified', async () => {
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return { user_mobile_payment_phones: [phoneRow] };
      }
      if (q.includes('AssertLocOwner')) {
        return {
          business_locations_by_pk: { id: 'loc-other', business_id: 'biz-other' },
        };
      }
      return {};
    });

    await expect(
      service.confirmVerification('user-1', 'phone-1', 'loc-other')
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('links an already-verified phone to the location and releases held wallet balance', async () => {
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return {
          user_mobile_payment_phones: [{ ...phoneRow, is_verified: true }],
        };
      }
      if (q.includes('AssertLocOwner')) {
        return { business_locations_by_pk: { id: 'loc-1', business_id: 'biz-1' } };
      }
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [{ id: 'loc-1', auto_withdraw_commissions: true }],
        };
      }
      if (q.includes('HeldLocationAccounts')) {
        return {
          accounts: [
            {
              id: 'acct-1',
              currency: 'XAF',
              available_balance: 12500,
              business_location_id: 'loc-1',
            },
          ],
        };
      }
      return {};
    });

    const res = await service.confirmVerification('user-1', 'phone-1', 'loc-1');
    expect(res.is_verified).toBe(true);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    expect(mobilePaymentPhoneSeedService.linkPhoneToLocation).toHaveBeenCalledWith(
      'loc-1',
      expect.objectContaining({ id: 'phone-1', is_verified: true })
    );
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12500,
        currency: 'XAF',
        customerPhone: '+237677123456',
        accountId: 'acct-1',
      }),
      { throwOnWithdrawalFailure: false }
    );
  });

  it('releases held wallets when a verified phone is linked after confirm', async () => {
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [{ id: 'loc-1', auto_withdraw_commissions: true }],
        };
      }
      if (q.includes('HeldLocationAccounts')) {
        return {
          accounts: [
            {
              id: 'acct-1',
              currency: 'XAF',
              available_balance: 12500,
              business_location_id: 'loc-1',
            },
          ],
        };
      }
      return {
        user_mobile_payment_phones: [{ ...phoneRow, is_verified: true }],
      };
    });

    await service.releaseHeldPayoutsForLinkedPhone('user-1', 'phone-1');
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 12500, accountId: 'acct-1' }),
      { throwOnWithdrawalFailure: false }
    );
  });

  it('does not release when the linked phone is still unverified', async () => {
    hasuraSystemService.executeQuery.mockResolvedValue({
      user_mobile_payment_phones: [phoneRow],
    });
    await service.releaseHeldPayoutsForLinkedPhone('user-1', 'phone-1');
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('does not release payout when auto_withdraw_commissions is false', async () => {
    let verified = false;
    hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
      if (q.includes('MarkVerified')) verified = true;
      return {};
    });
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return {
          user_mobile_payment_phones: [{ ...phoneRow, is_verified: verified }],
        };
      }
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [{ id: 'loc-1', auto_withdraw_commissions: false }],
        };
      }
      return {};
    });

    await service.confirmVerification('user-1', 'phone-1');
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('releases already-linked location wallets when confirm omits businessLocationId', async () => {
    let verified = false;
    hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
      if (q.includes('MarkVerified')) verified = true;
      return {};
    });
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return {
          user_mobile_payment_phones: [{ ...phoneRow, is_verified: verified }],
        };
      }
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [
            { id: 'loc-1', auto_withdraw_commissions: null },
            { id: 'loc-2', auto_withdraw_commissions: true },
          ],
        };
      }
      if (q.includes('HeldLocationAccounts')) {
        return {
          accounts: [
            {
              id: 'acct-1',
              currency: 'XAF',
              available_balance: 12500,
              business_location_id: 'loc-1',
            },
            {
              id: 'acct-2',
              currency: 'XAF',
              available_balance: '800.4',
              business_location_id: 'loc-2',
            },
          ],
        };
      }
      return {};
    });

    await service.confirmVerification('user-1', 'phone-1');
    expect(mobilePaymentPhoneSeedService.linkPhoneToLocation).not.toHaveBeenCalled();
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledTimes(2);
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12500,
        accountId: 'acct-1',
        customerPhone: '+237677123456',
      }),
      { throwOnWithdrawalFailure: false }
    );
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 800, accountId: 'acct-2' }),
      { throwOnWithdrawalFailure: false }
    );
  });

  it('keeps the phone verified when a held payout throws', async () => {
    let verified = false;
    hasuraSystemService.executeMutation.mockImplementation(async (q: string) => {
      if (q.includes('MarkVerified')) verified = true;
      return {};
    });
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return {
          user_mobile_payment_phones: [{ ...phoneRow, is_verified: verified }],
        };
      }
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [{ id: 'loc-1', auto_withdraw_commissions: true }],
        };
      }
      if (q.includes('HeldLocationAccounts')) {
        return {
          accounts: [
            {
              id: 'acct-1',
              currency: 'XAF',
              available_balance: 12500,
              business_location_id: 'loc-1',
            },
          ],
        };
      }
      return {};
    });
    giveChangePayoutService.executeGiveChangePayout.mockRejectedValue(
      new Error('provider down')
    );

    const res = await service.confirmVerification('user-1', 'phone-1');
    expect(res.is_verified).toBe(true);
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalled();
  });

  it('refuses confirm on a Stripe rail and does not mark the phone verified', async () => {
    paymentRoutingService.resolveRailForUser.mockResolvedValue('stripe');
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return { user_mobile_payment_phones: [phoneRow] };
      }
      return {};
    });

    await expect(
      service.confirmVerification('user-1', 'phone-1', 'loc-1')
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('refuses linking a location when the caller has no business', async () => {
    merchantLifecycleService.getBusinessIdForUser.mockResolvedValue(null);
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('application_configurations')) {
        return { application_configurations: [{ string_value: 'question' }] };
      }
      if (q.includes('user_mobile_payment_phones')) {
        return { user_mobile_payment_phones: [phoneRow] };
      }
      return {};
    });

    await expect(
      service.confirmVerification('user-1', 'phone-1', 'loc-1')
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('releases held location wallets after a successful transaction verification', async () => {
    jest.spyOn(service as any, 'fetchPhoneById').mockResolvedValue({
      ...phoneRow,
      last_verification_transaction_id: 'tx-1',
    });
    mobilePaymentsDatabaseService.getTransactionById.mockResolvedValue({
      id: 'tx-1',
      payment_entity: 'phone_verification',
      customer_phone: '+237677123456',
    });
    jest.spyOn(service as any, 'markVerified').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'refundVerificationIfNeeded').mockResolvedValue(undefined);
    hasuraSystemService.executeQuery.mockImplementation(async (q: string) => {
      if (q.includes('VerifiedPhoneLocations')) {
        return {
          business_locations: [{ id: 'loc-1', auto_withdraw_commissions: true }],
        };
      }
      if (q.includes('HeldLocationAccounts')) {
        return {
          accounts: [
            {
              id: 'acct-1',
              currency: 'XAF',
              available_balance: 12500,
              business_location_id: 'loc-1',
            },
          ],
        };
      }
      return {};
    });

    await service.completeVerificationFromTransaction('phone-1', 'tx-1');
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12500,
        accountId: 'acct-1',
        customerPhone: '+237677123456',
      }),
      { throwOnWithdrawalFailure: false }
    );
  });
});
