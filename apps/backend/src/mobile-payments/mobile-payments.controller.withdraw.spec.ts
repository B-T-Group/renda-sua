import { HttpException, HttpStatus } from '@nestjs/common';
import { phoneRequiredException } from '../users/phone-required.service';
import { MobilePaymentsController } from './mobile-payments.controller';

describe('MobilePaymentsController GIVE_CHANGE withdraw gates', () => {
  const ctx = {} as never;
  let controller: MobilePaymentsController;
  let mobilePaymentsService: {
    isWithdrawalDestinationCmOrGa: jest.Mock;
    resolveProviderFromRequest: jest.Mock;
  };
  let accountsService: {
    getAccountBalance: jest.Mock;
    getBusinessWithdrawalPinStateByAccountId: jest.Mock;
  };
  let giveChangePayoutService: {
    executeGiveChangePayout: jest.Mock;
  };
  let hasuraUserService: {
    getUser: jest.Mock;
  };
  let transactionAccessService: {
    canView: jest.Mock;
  };
  let phoneRequired: {
    assertHasPhoneNumber: jest.Mock;
  };

  beforeEach(() => {
    mobilePaymentsService = {
      isWithdrawalDestinationCmOrGa: jest.fn().mockReturnValue(true),
      resolveProviderFromRequest: jest.fn().mockReturnValue('freemopay'),
    };
    accountsService = {
      getAccountBalance: jest.fn().mockResolvedValue({
        availableBalance: 5000,
        currency: 'XAF',
      }),
      getBusinessWithdrawalPinStateByAccountId: jest.fn().mockResolvedValue(null),
    };
    giveChangePayoutService = {
      executeGiveChangePayout: jest.fn().mockResolvedValue({
        success: true,
        data: { transactionId: 'tx-1' },
      }),
    };
    hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({ id: 'user-1' }),
    };
    transactionAccessService = {
      canView: jest.fn().mockResolvedValue(true),
    };
    phoneRequired = {
      assertHasPhoneNumber: jest.fn().mockResolvedValue(undefined),
    };

    controller = new MobilePaymentsController(
      mobilePaymentsService as never,
      {} as never,
      accountsService as never,
      giveChangePayoutService as never,
      hasuraUserService as never,
      {} as never,
      {} as never,
      {} as never,
      transactionAccessService as never,
      {} as never,
      undefined,
      phoneRequired as never
    );
  });

  const withdrawRequest = {
    amount: 200,
    currency: 'XAF',
    description: 'Wallet withdrawal',
    customerPhone: '+237670000000',
    accountId: 'acct-1',
    transactionType: 'GIVE_CHANGE' as const,
    provider: 'freemopay' as const,
    paymentMethod: 'mobile_money' as const,
  };

  async function expectHttpError(
    run: () => Promise<unknown>
  ): Promise<HttpException> {
    try {
      await run();
    } catch (caught: any) {
      expect(caught).toBeInstanceOf(HttpException);
      return caught;
    }
    throw new Error('expected HttpException');
  }

  it('rejects GIVE_CHANGE without an account before calling the provider', async () => {
    const { accountId: _accountId, ...noAccount } = withdrawRequest;

    const error = await expectHttpError(() =>
      controller.initiatePayment(ctx, noAccount)
    );

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({ error: 'ACCOUNT_REQUIRED' })
    );
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(mobilePaymentsService.resolveProviderFromRequest).not.toHaveBeenCalled();
  });

  it('rejects GIVE_CHANGE for an account the caller cannot access', async () => {
    transactionAccessService.canView.mockResolvedValue(false);

    const error = await expectHttpError(() =>
      controller.initiatePayment(ctx, withdrawRequest)
    );

    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({ error: 'ACCOUNT_NOT_FOUND' })
    );
    expect(transactionAccessService.canView).toHaveBeenCalledWith(
      { account_id: 'acct-1' },
      'user-1'
    );
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
    expect(accountsService.getAccountBalance).not.toHaveBeenCalled();
  });

  it('rejects GIVE_CHANGE when the caller cannot be resolved', async () => {
    hasuraUserService.getUser.mockRejectedValue(new Error('no user'));

    const error = await expectHttpError(() =>
      controller.initiatePayment(ctx, withdrawRequest)
    );

    expect(error.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({ error: 'UNAUTHORIZED' })
    );
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('rejects withdrawals below the 150 minimum', async () => {
    const error = await expectHttpError(() =>
      controller.initiatePayment(ctx, { ...withdrawRequest, amount: 149 })
    );

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({ error: 'MIN_WITHDRAW_AMOUNT' })
    );
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('rejects withdrawals to a non-CM/GA phone before payout', async () => {
    mobilePaymentsService.isWithdrawalDestinationCmOrGa.mockReturnValue(false);

    const error = await expectHttpError(() =>
      controller.initiatePayment(ctx, {
        ...withdrawRequest,
        customerPhone: '+15551234567',
      })
    );

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({ error: 'WITHDRAW_PHONE_REGION_NOT_ALLOWED' })
    );
    expect(
      mobilePaymentsService.isWithdrawalDestinationCmOrGa
    ).toHaveBeenCalledWith('+15551234567');
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('rejects a withdrawal when the account has no phone number', async () => {
    phoneRequired.assertHasPhoneNumber.mockRejectedValue(
      phoneRequiredException('withdrawal')
    );

    const error = await expectHttpError(() =>
      controller.initiatePayment(ctx, withdrawRequest)
    );

    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({
        code: 'PHONE_NUMBER_REQUIRED',
        action: 'withdrawal',
      })
    );
    expect(phoneRequired.assertHasPhoneNumber).toHaveBeenCalledWith(
      'user-1',
      'withdrawal'
    );
    expect(giveChangePayoutService.executeGiveChangePayout).not.toHaveBeenCalled();
  });

  it('pays out after ownership, destination phone, and minimum amount pass', async () => {
    await expect(
      controller.initiatePayment(ctx, withdrawRequest)
    ).resolves.toEqual({
      success: true,
      data: expect.objectContaining({ transactionId: 'tx-1' }),
    });

    expect(transactionAccessService.canView).toHaveBeenCalledWith(
      { account_id: 'acct-1' },
      'user-1'
    );
    expect(giveChangePayoutService.executeGiveChangePayout).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acct-1',
        amount: 200,
        customerPhone: '+237670000000',
      }),
      expect.objectContaining({ initiatorUserId: 'user-1' })
    );
  });

  it('surfaces ambiguous provider outcome with status and reason in withdrawal response', async () => {
    giveChangePayoutService.executeGiveChangePayout.mockResolvedValue({
      success: true,
      data: {
        transactionId: 'tx-ambig',
        providerTransactionId: 'fedapay-ambig-123',
        status: 'pending',
        reason: 'provider_ambiguous',
      },
    });

    await expect(
      controller.initiatePayment(ctx, withdrawRequest)
    ).resolves.toEqual({
      success: true,
      data: expect.objectContaining({
        transactionId: 'tx-ambig',
        providerTransactionId: 'fedapay-ambig-123',
        status: 'pending',
        reason: 'provider_ambiguous',
      }),
    });
  });
});
