import { HttpException, HttpStatus } from '@nestjs/common';
import { GET_ACCOUNT_BY_ID_FOR_USER } from '../hasura/hasura.queries';
import { phoneRequiredException } from '../users/phone-required.service';
import { StripePaymentsController } from './stripe-payments.controller';

describe('StripePaymentsController', () => {
  const ctx = {} as any;
  let controller: StripePaymentsController;
  let hasuraUserService: {
    getUser: jest.Mock;
  };
  let hasuraSystemService: {
    executeQuery: jest.Mock;
  };
  let databaseService: {
    getTransactionById: jest.Mock;
    listTransactions: jest.Mock;
  };
  let payoutService: {
    executePayout: jest.Mock;
  };
  let phoneRequired: {
    assertHasPhoneNumber: jest.Mock;
  };

  beforeEach(() => {
    hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({ id: 'user-123' }),
    };
    hasuraSystemService = {
      executeQuery: jest.fn(),
    };
    databaseService = {
      getTransactionById: jest.fn(),
      listTransactions: jest.fn(),
    };
    payoutService = {
      executePayout: jest.fn(),
    };
    phoneRequired = {
      assertHasPhoneNumber: jest.fn().mockResolvedValue(undefined),
    };

    controller = new StripePaymentsController(
      {} as any,
      databaseService as any,
      hasuraUserService as any,
      hasuraSystemService as any,
      {} as any,
      {} as any,
      payoutService as any,
      {} as any,
      {} as any,
      {} as any,
      phoneRequired as any
    );
  });

  describe('withdraw', () => {
    const request = {
      amount: 100,
      currency: 'CAD',
      accountId: 'account-123',
      description: 'Withdraw balance',
    };

    it('rejects a withdrawal when the account has no phone number', async () => {
      phoneRequired.assertHasPhoneNumber.mockRejectedValue(
        phoneRequiredException('withdrawal')
      );

      let error: HttpException | undefined;
      try {
        await controller.withdraw(ctx, request);
      } catch (caught: any) {
        error = caught;
      }

      expect(error).toBeInstanceOf(HttpException);
      expect(error?.getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect(error?.getResponse()).toEqual(
        expect.objectContaining({
          code: 'PHONE_NUMBER_REQUIRED',
          action: 'withdrawal',
        })
      );
      expect(phoneRequired.assertHasPhoneNumber).toHaveBeenCalledWith(
        'user-123',
        'withdrawal'
      );
      expect(payoutService.executePayout).not.toHaveBeenCalled();
    });

    it('rejects withdrawals from accounts not owned by the user', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({ accounts: [] });

      let error: HttpException | undefined;
      try {
        await controller.withdraw(ctx, request);
      } catch (caught: any) {
        error = caught;
      }

      expect(error).toBeInstanceOf(HttpException);
      expect(error?.getStatus()).toBe(HttpStatus.NOT_FOUND);

      expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
        GET_ACCOUNT_BY_ID_FOR_USER,
        { accountId: request.accountId, userId: 'user-123' }
      );
      expect(payoutService.executePayout).not.toHaveBeenCalled();
    });

    it('executes payout after account ownership is verified', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        accounts: [{ id: request.accountId }],
      });
      payoutService.executePayout.mockResolvedValue({
        success: true,
        data: { transactionId: 'tx-123' },
      });

      await expect(controller.withdraw(ctx, request)).resolves.toEqual({
        success: true,
        data: { transactionId: 'tx-123' },
      });

      expect(payoutService.executePayout).toHaveBeenCalledWith(
        {
          amount: request.amount,
          currency: request.currency,
          accountId: request.accountId,
          userId: 'user-123',
          description: request.description,
        },
        { throwOnFailure: true }
      );
    });
  });

  describe('getById', () => {
    it('rejects transactions whose account is not owned by the user', async () => {
      databaseService.getTransactionById.mockResolvedValue({
        id: 'transaction-123',
        account_id: 'foreign-account',
      });
      hasuraSystemService.executeQuery.mockResolvedValue({ accounts: [] });

      let error: HttpException | undefined;
      try {
        await controller.getById(ctx, 'transaction-123');
      } catch (caught: any) {
        error = caught;
      }

      expect(error).toBeInstanceOf(HttpException);
      expect(error?.getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
        GET_ACCOUNT_BY_ID_FOR_USER,
        { accountId: 'foreign-account', userId: 'user-123' }
      );
    });
  });

  describe('list', () => {
    it('requires accountId before listing Stripe transactions', async () => {
      let error: HttpException | undefined;
      try {
        await controller.list(ctx, undefined, undefined, undefined, undefined);
      } catch (caught: any) {
        error = caught;
      }

      expect(error).toBeInstanceOf(HttpException);
      expect(error?.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(databaseService.listTransactions).not.toHaveBeenCalled();
    });
  });
});

describe('StripePaymentsController initiate vs Cash at Pickup', () => {
  const ctx = {} as any;
  let controller: StripePaymentsController;
  let executeQuery: jest.Mock;
  let createCheckout: jest.Mock;

  beforeEach(() => {
    executeQuery = jest.fn();
    createCheckout = jest.fn().mockResolvedValue({ paymentUrl: 'https://stripe.test' });
    controller = new StripePaymentsController(
      {} as any,
      {} as any,
      { getUser: jest.fn().mockResolvedValue({ id: 'user-123', email: 'c@example.com' }) } as any,
      { executeQuery } as any,
      {} as any,
      {} as any,
      {} as any,
      { createCheckout } as any,
      {} as any,
      {} as any
    );
    jest.spyOn(controller as any, 'resolveUserEmail').mockResolvedValue('c@example.com');
  });

  const body = {
    amount: 1500,
    currency: 'XAF',
    accountId: 'account-1',
    paymentEntity: 'order',
    entityId: 'ORD-1',
  } as any;

  it('rejects a Stripe checkout for a Cash at Delivery order', async () => {
    executeQuery.mockResolvedValue({ orders: [{ payment_method: 'cash_at_delivery' }] });
    let error: HttpException | undefined;
    try {
      await controller.initiate(ctx, body);
    } catch (caught: any) {
      error = caught;
    }
    expect(error).toBeInstanceOf(HttpException);
    expect(error?.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error?.getResponse()).toMatchObject({
      error: 'CASH_AT_DELIVERY_ONLINE_PAYMENT_NOT_ALLOWED',
    });
    expect(createCheckout).not.toHaveBeenCalled();
  });

  it('rejects a Stripe checkout for a Cash at Pickup order', async () => {
    executeQuery.mockResolvedValue({ orders: [{ payment_method: 'cash_at_pickup' }] });
    let error: HttpException | undefined;
    try {
      await controller.initiate(ctx, body);
    } catch (caught: any) {
      error = caught;
    }
    expect(error).toBeInstanceOf(HttpException);
    expect(error?.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error?.getResponse()).toMatchObject({
      error: 'CASH_AT_PICKUP_ONLINE_PAYMENT_NOT_ALLOWED',
    });
    expect(createCheckout).not.toHaveBeenCalled();
  });

  it('still creates a checkout for a normal online order', async () => {
    executeQuery.mockResolvedValue({ orders: [{ payment_method: 'online' }] });
    await expect(controller.initiate(ctx, body)).resolves.toMatchObject({ success: true });
    expect(createCheckout).toHaveBeenCalled();
  });

  it('does not look up orders for non-order payments', async () => {
    await expect(
      controller.initiate(ctx, { ...body, paymentEntity: 'account', entityId: 'account-1' })
    ).resolves.toMatchObject({ success: true });
    expect(executeQuery).not.toHaveBeenCalled();
  });
});
