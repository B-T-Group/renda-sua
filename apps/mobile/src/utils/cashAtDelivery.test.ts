import { describe, expect, it } from 'vitest';
import {
  CASH_AT_DELIVERY_PAYMENT_METHOD,
  formatCashAmount,
  getCashAtDeliveryCapReason,
  isCashAtDeliveryOrder,
  resolveMerchantCashAmount,
  resolveClientCashToCollect,
} from './cashAtDelivery';

describe('cashAtDelivery util (mobile)', () => {
  it('reads the client cash to collect from client_cash_to_collect when total_amount is stripped', () => {
    expect(resolveClientCashToCollect({ client_cash_to_collect: 5950 })).toBe(5950);
    expect(resolveClientCashToCollect({ total_amount: 5950 })).toBe(5950);
    expect(resolveClientCashToCollect({})).toBe(0);
  });

  it('identifies cash_at_delivery orders', () => {
    expect(isCashAtDeliveryOrder({ payment_method: CASH_AT_DELIVERY_PAYMENT_METHOD })).toBe(true);
    expect(isCashAtDeliveryOrder({ payment_method: 'cash_at_pickup' })).toBe(false);
    expect(isCashAtDeliveryOrder(null)).toBe(false);
  });

  it('resolves merchant cash amount from merchant_cash_amount or business_net_total (never service fee)', () => {
    expect(
      resolveMerchantCashAmount({
        merchant_cash_amount: 10000,
        business_net_total: 10000,
        subtotal: 10700,
        total_amount: 12500,
      })
    ).toBe(10000);

    expect(
      resolveMerchantCashAmount({
        business_net_total: 4750,
        subtotal: 5000,
      })
    ).toBe(4750);
  });

  it('formats EN/FR cap reason copy with French typography', () => {
    const fr = getCashAtDeliveryCapReason(25000, 'XAF', true);
    expect(fr).toContain('jusqu’à');
    expect(fr).toContain('FCFA');
    expect(fr.toLowerCase()).not.toContain('held');
    expect(fr.toLowerCase()).not.toContain('protected');

    const en = getCashAtDeliveryCapReason(150, 'CAD', false);
    expect(en).toContain('Cash at delivery available up to');
    expect(en).toContain('150.00');
    expect(en).toContain('CAD');
  });

  it('formats XAF without decimals and CAD with 2 decimals', () => {
    expect(formatCashAmount(12500, 'XAF', true)).toContain('FCFA');
    expect(formatCashAmount(150, 'CAD', false)).toContain('150.00');
  });
});
