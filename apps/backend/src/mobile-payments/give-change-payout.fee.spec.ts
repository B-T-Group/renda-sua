import { HttpException } from '@nestjs/common';
import { GiveChangePayoutService } from './give-change-payout.service';

describe('GiveChangePayoutService disbursement fee wiring', () => {
  let databaseService: any;
  let mobilePaymentsService: any;
  let accountsService: any;
  let fedaPayService: any;
  let feeConfigService: any;
  let service: GiveChangePayoutService;

  beforeEach(() => {
    databaseService = {
      createTransaction: jest.fn().mockResolvedValue({ id: 'tx-1' }),
      updateTransaction: jest.fn().mockResolvedValue({}),
    };
    mobilePaymentsService = {
      initiatePayment: jest.fn().mockResolvedValue({
        success: true,
        transactionId: 'prov-tx-1',
        provider: 'freemopay',
      }),
    };
    accountsService = {
      getAccountBalance: jest.fn().mockResolvedValue({
        availableBalance: 50000,
        currency: 'XAF',
      }),
      registerHoldIfNotExists: jest.fn().mockResolvedValue({ success: true }),
      registerReleaseIfNotExists: jest.fn().mockResolvedValue({ success: true }),
      registerTransaction: jest.fn().mockResolvedValue({ success: true }),
    };
    fedaPayService = {};
    feeConfigService = {
      computeDisbursementFee: jest.fn(),
    };
    service = new GiveChangePayoutService(
      databaseService,
      mobilePaymentsService,
      accountsService,
      fedaPayService,
      feeConfigService
    );
  });

  it('sends full amount to provider and snapshots fee when bearer is PLATFORM', async () => {
    feeConfigService.computeDisbursementFee.mockResolvedValue({
      configId: 'cfg-1',
      bearer: 'PLATFORM',
      direction: 'DISBURSEMENT',
      rateBps: 200,
      fixedFee: 0,
      feeAmount: 200,
      grossAmount: 10000,
      netAmount: 9800,
    });

    const res = await service.executeGiveChangePayout(
      {
        amount: 10000,
        currency: 'XAF',
        description: 'Merchant withdrawal',
        customerPhone: '+237670000000',
        accountId: 'acc-1',
        provider: 'freemopay',
      },
      { throwOnWithdrawalFailure: true }
    );

    expect(res.success).toBe(true);
    expect(accountsService.registerHoldIfNotExists).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10000 })
    );
    expect(mobilePaymentsService.initiatePayment).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10000 }),
      expect.any(String),
      undefined
    );
    expect(databaseService.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_fee_config_id: 'cfg-1',
        fee_direction: 'DISBURSEMENT',
        fee_bearer: 'PLATFORM',
        fee_rate_bps: 200,
        fee_amount: 200,
        gross_amount: 10000,
        net_amount: 10000,
      })
    );
  });

  it('deducts disbursement fee from provider payout while holding gross from wallet when bearer is MERCHANT', async () => {
    feeConfigService.computeDisbursementFee.mockResolvedValue({
      configId: 'cfg-2',
      bearer: 'MERCHANT',
      direction: 'DISBURSEMENT',
      rateBps: 200,
      fixedFee: 0,
      feeAmount: 200,
      grossAmount: 10000,
      netAmount: 9800,
    });

    const res = await service.executeGiveChangePayout(
      {
        amount: 10000,
        currency: 'XAF',
        description: 'Merchant withdrawal',
        customerPhone: '+237670000000',
        accountId: 'acc-1',
        provider: 'freemopay',
      },
      { throwOnWithdrawalFailure: true }
    );

    expect(res.success).toBe(true);
    // Wallet holds full requested gross withdrawal
    expect(accountsService.registerHoldIfNotExists).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10000 })
    );
    // Provider disburses net amount (gross - fee)
    expect(mobilePaymentsService.initiatePayment).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 9800 }),
      expect.any(String),
      undefined
    );
    expect(databaseService.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_fee_config_id: 'cfg-2',
        fee_direction: 'DISBURSEMENT',
        fee_bearer: 'MERCHANT',
        fee_rate_bps: 200,
        fee_amount: 200,
        gross_amount: 10000,
        net_amount: 9800,
      })
    );
  });

  it('rejects MERCHANT-borne withdrawal when net amount is <= 0', async () => {
    feeConfigService.computeDisbursementFee.mockResolvedValue({
      configId: 'cfg-2',
      bearer: 'MERCHANT',
      direction: 'DISBURSEMENT',
      rateBps: 200,
      fixedFee: 0,
      feeAmount: 100,
      grossAmount: 100,
      netAmount: 0,
    });

    await expect(
      service.executeGiveChangePayout(
        {
          amount: 100,
          currency: 'XAF',
          description: 'Tiny withdrawal',
          customerPhone: '+237670000000',
          accountId: 'acc-1',
          provider: 'freemopay',
        },
        { throwOnWithdrawalFailure: true }
      )
    ).rejects.toThrow(HttpException);

    expect(accountsService.registerHoldIfNotExists).not.toHaveBeenCalled();
    expect(mobilePaymentsService.initiatePayment).not.toHaveBeenCalled();
  });
});
