import {
  exportOrderManageErrorKey,
  exportOrderManageStep,
  exportOrderManagerMustAct,
  exportOrderSellerStatus,
} from './exportOrderManageStep';

describe('exportOrderManageStep', () => {
  it.each([
    ['SUBMITTED', 'review'],
    ['IN_REVIEW', 'review'],
    ['MFR_QUOTE', 'price'],
    ['PROFORMA_ISSUED', 'reprice'],
    ['DEPOSIT_REQUIRED', 'waitDeposit'],
    ['IN_PRODUCTION', 'ready'],
    ['BALANCE_REQUIRED', 'waitBalance'],
    ['FINANCED_60', 'ship'],
    ['SHIPPED', 'waitDelivery'],
    ['REJECTED', 'stopped'],
  ])('%s -> %s', (status, step) => {
    expect(exportOrderManageStep(status)).toBe(step);
  });

  it('flags only the steps the seller can act on', () => {
    expect(exportOrderManagerMustAct('SUBMITTED')).toBe(true);
    expect(exportOrderManagerMustAct('PAID_IN_FULL')).toBe(true);
    expect(exportOrderManagerMustAct('DEPOSIT_REQUIRED')).toBe(false);
  });

  it('explains a ship refused for an unpaid supplier balance', () => {
    expect(
      exportOrderManageErrorKey(
        'Manufacturer balance must be paid before SHIPPED'
      )
    ).toBe('balanceNotPaid');
    expect(exportOrderManageErrorKey('Order must be in MFR_QUOTE')).toBe(
      'actionError'
    );
  });
});

describe('exportOrderSellerStatus', () => {
  const t = (_k: string, fallback: string) => fallback;
  it('rewords buyer-voiced statuses and highlights only seller actions', () => {
    expect(
      exportOrderSellerStatus(t, 'MFR_QUOTE', 'Preparing your quote', 'default')
    ).toEqual({
      label: 'Price needed',
      color: 'warning',
    });
    expect(
      exportOrderSellerStatus(t, 'DEPOSIT_REQUIRED', 'Deposit due', 'warning')
    ).toEqual({
      label: 'Awaiting deposit',
      color: 'info',
    });
    expect(
      exportOrderSellerStatus(t, 'DELIVERED', 'Delivered', 'success')
    ).toEqual({
      label: 'Delivered',
      color: 'success',
    });
  });
});
