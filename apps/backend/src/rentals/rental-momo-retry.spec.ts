import { RentalsService } from './rentals.service';
import { SUPERSEDED_BY_RETRY } from '../orders/pay-after-retry.util';
import { RENTAL_MOMO_PENDING_MAX_AGE_MS } from './rental-momo-idempotency';

describe('resumeRentalMomoTransaction', () => {
  const stale = new Date(
    Date.now() - RENTAL_MOMO_PENDING_MAX_AGE_MS - 1000
  ).toISOString();
  const data = {
    entity_id: 'RB-1',
    idempotency_key: 'rental-momo:RB-1:contract',
    reference: 'cnewref',
    amount: 12000,
    currency: 'XAF',
    description: 'rental booking RB-1',
    provider: 'fedapay',
    payment_method: 'mobile_money',
    customer_phone: '+237650000099',
    account_id: 'acc-client',
    transaction_type: 'PAYMENT' as const,
    payment_entity: 'rental_booking' as const,
  };

  function serviceWith(existing: Record<string, unknown> | null) {
    const svc: any = Object.create(RentalsService.prototype);
    svc.findRentalMomoByKey = jest.fn().mockResolvedValue(existing);
    svc.mobilePaymentsDatabaseService = {
      updateTransactionIfStatus: jest.fn().mockResolvedValue(true),
      updateTransaction: jest.fn().mockResolvedValue(undefined),
      createTransaction: jest
        .fn()
        .mockResolvedValue({ id: 'tx-new', reference: 'cnewref' }),
    };
    svc.mobilePaymentsService = {
      cancelTransaction: jest.fn().mockResolvedValue(true),
    };
    return svc;
  }

  it('CAS-cancels a stale pending collect before inserting the retry', async () => {
    const existing = {
      id: 'tx-old',
      reference: 'cold',
      status: 'pending',
      transaction_id: 'feda-1',
      created_at: stale,
      provider: 'fedapay',
    };
    const svc = serviceWith(existing);
    const opened = await svc.resumeRentalMomoTransaction(data);
    expect(
      svc.mobilePaymentsDatabaseService.updateTransactionIfStatus
    ).toHaveBeenCalledWith(
      'tx-old',
      'pending',
      expect.objectContaining({
        status: 'cancelled',
        error_code: SUPERSEDED_BY_RETRY,
        idempotency_key: null,
      })
    );
    expect(svc.mobilePaymentsDatabaseService.updateTransaction).not.toHaveBeenCalled();
    expect(svc.mobilePaymentsDatabaseService.createTransaction).toHaveBeenCalledWith(
      data
    );
    expect(opened).toEqual({
      tx: { id: 'tx-new', reference: 'cnewref' },
      send: true,
    });
    expect(svc.mobilePaymentsService.cancelTransaction).toHaveBeenCalledWith(
      'feda-1',
      'fedapay'
    );
  });

  it('does not send another prompt when the keyed row already succeeded', async () => {
    const svc = serviceWith({
      id: 'tx-old',
      reference: 'cold',
      status: 'success',
      transaction_id: 'feda-1',
      created_at: stale,
    });
    const opened = await svc.resumeRentalMomoTransaction(data);
    expect(opened.send).toBe(false);
    expect(svc.mobilePaymentsDatabaseService.createTransaction).not.toHaveBeenCalled();
    expect(
      svc.mobilePaymentsDatabaseService.updateTransactionIfStatus
    ).not.toHaveBeenCalled();
  });

  it('clears the key on a failed row without SUPERSEDED_BY_RETRY', async () => {
    const svc = serviceWith({
      id: 'tx-old',
      reference: 'cold',
      status: 'failed',
      transaction_id: null,
      created_at: stale,
    });
    await svc.resumeRentalMomoTransaction(data);
    expect(svc.mobilePaymentsDatabaseService.updateTransaction).toHaveBeenCalledWith(
      'tx-old',
      { idempotency_key: null }
    );
    expect(
      svc.mobilePaymentsDatabaseService.updateTransactionIfStatus
    ).not.toHaveBeenCalled();
    expect(svc.mobilePaymentsDatabaseService.createTransaction).toHaveBeenCalledWith(
      data
    );
  });

  it('reuses the live row when a concurrent retry already replaced it', async () => {
    const existing = {
      id: 'tx-old',
      reference: 'cold',
      status: 'pending',
      transaction_id: 'feda-1',
      created_at: stale,
      provider: 'fedapay',
    };
    const winner = {
      id: 'tx-winner',
      reference: 'cwin',
      status: 'pending',
      transaction_id: 'feda-2',
      created_at: new Date().toISOString(),
      provider: 'fedapay',
    };
    const svc = serviceWith(existing);
    svc.findRentalMomoByKey = jest
      .fn()
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(winner);
    svc.mobilePaymentsDatabaseService.updateTransactionIfStatus.mockResolvedValue(
      false
    );
    const opened = await svc.resumeRentalMomoTransaction(data);
    expect(opened).toEqual({ tx: winner, send: false });
    expect(svc.mobilePaymentsDatabaseService.createTransaction).not.toHaveBeenCalled();
  });

  it('clears the idempotency key when a stale pending row flips to failed before CAS', async () => {
    const existing = {
      id: 'tx-old',
      reference: 'cold',
      status: 'pending',
      transaction_id: 'feda-1',
      created_at: stale,
      provider: 'fedapay',
    };
    const failedRow = {
      ...existing,
      status: 'failed',
    };
    const svc = serviceWith(existing);
    svc.findRentalMomoByKey = jest
      .fn()
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(failedRow);
    svc.mobilePaymentsDatabaseService.updateTransactionIfStatus.mockResolvedValue(
      false
    );
    const opened = await svc.resumeRentalMomoTransaction(data);
    expect(svc.mobilePaymentsDatabaseService.updateTransaction).toHaveBeenCalledWith(
      'tx-old',
      { idempotency_key: null }
    );
    expect(svc.mobilePaymentsDatabaseService.createTransaction).toHaveBeenCalledWith(
      data
    );
    expect(opened).toEqual({
      tx: { id: 'tx-new', reference: 'cnewref' },
      send: true,
    });
  });

  it('does not send another prompt while a live collect is still fresh', async () => {
    const live = {
      id: 'tx-live',
      reference: 'clive',
      status: 'pending',
      transaction_id: 'feda-live',
      created_at: new Date().toISOString(),
      provider: 'fedapay',
    };
    const svc = serviceWith(live);
    const opened = await svc.resumeRentalMomoTransaction(data);
    expect(opened).toEqual({ tx: live, send: false });
    expect(
      svc.mobilePaymentsDatabaseService.updateTransactionIfStatus
    ).not.toHaveBeenCalled();
    expect(svc.mobilePaymentsDatabaseService.createTransaction).not.toHaveBeenCalled();
  });
});
