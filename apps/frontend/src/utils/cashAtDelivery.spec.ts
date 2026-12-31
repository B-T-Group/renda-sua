import {
  formatCashAmount,
  getCashAtDeliveryCapReason,
  isCashAtDeliveryOrder,
  resolveMerchantCashAmount,
} from './cashAtDelivery';

describe('frontend cashAtDelivery utils', () => {
  it('identifies cash_at_delivery orders only', () => {
    expect(isCashAtDeliveryOrder({ payment_method: 'cash_at_delivery' })).toBe(true);
    expect(isCashAtDeliveryOrder({ payment_method: 'cash_at_pickup' })).toBe(false);
    expect(isCashAtDeliveryOrder({ payment_method: 'mobile_money' })).toBe(false);
  });

  it('prefers merchant_cash_amount and falls back to business_net_total, never client total', () => {
    expect(
      resolveMerchantCashAmount({
        merchant_cash_amount: 10000,
        business_net_total: 9800,
        total_amount: 12500,
      })
    ).toBe(10000);
    expect(
      resolveMerchantCashAmount({
        business_net_total: 4750,
        total_amount: 6200,
      })
    ).toBe(4750);
  });

  it('formats XAF as FCFA and builds localized cap reason', () => {
    expect(formatCashAmount(25000, 'XAF', true)).toContain('FCFA');
    expect(formatCashAmount(150, 'CAD', false)).toContain('CAD');
    expect(getCashAtDeliveryCapReason(25000, 'XAF', true)).toContain(
      'Paiement en espèces à la livraison disponible jusqu’à'
    );
    expect(getCashAtDeliveryCapReason(150, 'CAD', false)).toContain(
      'Cash at delivery available up to'
    );
  });
});
