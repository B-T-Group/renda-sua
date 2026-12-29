import { MobilePaymentsController } from './mobile-payments.controller';

describe('MobilePaymentsController collection fee snapshot', () => {
  const ctx = {} as never;
  let databaseService: {
    createTransaction: jest.Mock;
    updateTransaction: jest.Mock;
  };
  let mobilePaymentsService: {
    resolveProviderFromRequest: jest.Mock;
    initiatePayment: jest.Mock;
  };
  let feeConfigService: { computeCollectionFee: jest.Mock };
  let controller: MobilePaymentsController;

  const request = {
    amount: 10000,
    currency: 'XAF',
    description: 'Order payment',
    customerPhone: '+237670000000',
    provider: 'freemopay',
    transactionType: 'PAYMENT' as const,
  };

  beforeEach(() => {
    databaseService = {
      createTransaction: jest.fn().mockResolvedValue({ id: 'tx-1' }),
      updateTransaction: jest.fn().mockResolvedValue({}),
    };
    mobilePaymentsService = {
      resolveProviderFromRequest: jest.fn().mockResolvedValue('freemopay'),
      initiatePayment: jest.fn().mockResolvedValue({
        success: true,
        transactionId: 'prov-1',
        provider: 'freemopay',
      }),
    };
    feeConfigService = {
      computeCollectionFee: jest.fn(),
    };
    controller = new MobilePaymentsController(
      mobilePaymentsService as never,
      databaseService as never,
      {} as never,
      {} as never,
      { getUser: jest.fn().mockResolvedValue({ id: 'user-1' }) } as never,
      {} as never,
      {} as never,
      {} as never,
      { canView: jest.fn().mockResolvedValue(true) } as never,
      { get: jest.fn() } as never,
      feeConfigService as never
    );
  });

  it('snapshots a PLATFORM collection fee and still charges the customer the full amount', async () => {
    feeConfigService.computeCollectionFee.mockResolvedValue({
      configId: 'cfg-1',
      bearer: 'PLATFORM',
      direction: 'COLLECTION',
      rateBps: 250,
      feeAmount: 250,
      netAmount: 9750,
    });

    const res = await controller.initiatePayment(ctx, request as never);

    expect(res.success).toBe(true);
    expect(feeConfigService.computeCollectionFee).toHaveBeenCalledWith({
      countryCode: 'CM',
      provider: 'freemopay',
      currency: 'XAF',
      amount: 10000,
    });
    expect(databaseService.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 10000,
        payment_fee_config_id: 'cfg-1',
        fee_direction: 'COLLECTION',
        fee_bearer: 'PLATFORM',
        fee_rate_bps: 250,
        fee_amount: 250,
        gross_amount: 10000,
        net_amount: 10000,
      })
    );
    expect(mobilePaymentsService.initiatePayment).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10000 }),
      expect.any(String),
      'user-1'
    );
  });

  it('records MERCHANT net as amount minus fee without reducing the provider charge', async () => {
    feeConfigService.computeCollectionFee.mockResolvedValue({
      configId: 'cfg-2',
      bearer: 'MERCHANT',
      direction: 'COLLECTION',
      rateBps: 200,
      feeAmount: 200,
      netAmount: 9800,
    });

    await controller.initiatePayment(ctx, request as never);

    expect(databaseService.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        fee_bearer: 'MERCHANT',
        fee_amount: 200,
        gross_amount: 10000,
        net_amount: 9800,
      })
    );
    expect(mobilePaymentsService.initiatePayment).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10000 }),
      expect.any(String),
      'user-1'
    );
  });

  it('omits fee snapshot fields when no active config exists', async () => {
    feeConfigService.computeCollectionFee.mockResolvedValue(null);

    await controller.initiatePayment(ctx, request as never);

    const created = databaseService.createTransaction.mock.calls[0][0];
    expect(created.payment_fee_config_id).toBeUndefined();
    expect(created.fee_amount).toBeUndefined();
    expect(created.net_amount).toBeUndefined();
  });
});
