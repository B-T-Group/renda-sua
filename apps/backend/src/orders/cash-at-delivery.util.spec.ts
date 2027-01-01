import {
  CASH_AT_DELIVERY_PAYMENT_METHOD,
  checkCashAtDeliveryMaxOrderAmount,
  computeCashAtDeliveryBreakdown,
  defaultAgentCashOwedLimit,
  defaultCashAtDeliveryMaxOrderAmount,
  isCashAtDeliveryOrder,
  isCashAtDeliveryRequested,
  isCashDeliveryMerchantCashPaid,
  resolveOrderMerchantCashAmount,
} from './cash-at-delivery.util';

describe('cash-at-delivery.util', () => {
  it('detects cash_at_delivery orders and requests', () => {
    expect(isCashAtDeliveryOrder({ payment_method: CASH_AT_DELIVERY_PAYMENT_METHOD })).toBe(true);
    expect(isCashAtDeliveryOrder({ payment_method: 'cash_at_pickup' })).toBe(false);
    expect(isCashAtDeliveryOrder(null)).toBe(false);

    expect(isCashAtDeliveryRequested({ payment_method: 'cash_at_delivery' })).toBe(true);
    expect(isCashAtDeliveryRequested({ payment_method: ' CASH_AT_DELIVERY ' })).toBe(true);
    expect(isCashAtDeliveryRequested({ payment_method: 'online' })).toBe(false);

    expect(
      isCashDeliveryMerchantCashPaid({
        payment_method: 'cash_at_delivery',
        merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
      })
    ).toBe(true);
    expect(
      isCashDeliveryMerchantCashPaid({
        payment_method: 'cash_at_delivery',
        merchant_cash_paid_at: null,
      })
    ).toBe(false);
    expect(
      isCashDeliveryMerchantCashPaid({
        payment_method: 'mobile_money',
        merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
      })
    ).toBe(false);
  });

  it('computes exact XAF shop example (added_to_price, 7% commission, 80% agent delivery)', () => {
    const res = computeCashAtDeliveryBreakdown({
      currency: 'XAF',
      totalAmount: 12500, // 10700 buyer items + 300 service fee + 1500 delivery
      businessNetTotal: 10000, // merchant listed price
      commissionAmount: 700,
      serviceFee: 300,
      baseDeliveryFee: 1000,
      perKmDeliveryFee: 500,
      agentDeliveryPay: 1200, // 80% of 1500
      taxAmount: 0,
      itemTaxAmount: 0,
    });

    expect(res.clientCashCollected).toBe(12500);
    expect(res.merchantCashPaid).toBe(10000);
    expect(res.agentDeliveryPay).toBe(1200);
    expect(res.rendasuaOwed).toBe(1300); // 700 + 300 + 300
    expect(res.rendasuaCommission).toBe(700);
    expect(res.rendasuaServiceFee).toBe(300);
    expect(res.rendasuaDeliveryShare).toBe(300);
    expect(res.merchantCashPaid + res.agentDeliveryPay + res.rendasuaOwed).toBe(
      res.clientCashCollected
    );
  });

  it('computes exact XAF restaurant example (included_in_price, 5% commission, 80% agent delivery)', () => {
    const res = computeCashAtDeliveryBreakdown({
      currency: 'XAF',
      totalAmount: 6200, // 5000 buyer items + 200 service fee + 1000 delivery
      businessNetTotal: 4750, // 5000 - 250 commission
      commissionAmount: 250,
      serviceFee: 200,
      baseDeliveryFee: 1000,
      perKmDeliveryFee: 0,
      agentDeliveryPay: 800, // 80% of 1000
      taxAmount: 0,
      itemTaxAmount: 0,
    });

    expect(res.clientCashCollected).toBe(6200);
    expect(res.merchantCashPaid).toBe(4750);
    expect(res.agentDeliveryPay).toBe(800);
    expect(res.rendasuaOwed).toBe(650); // 250 + 200 + 200
    expect(res.merchantCashPaid + res.agentDeliveryPay + res.rendasuaOwed).toBe(
      res.clientCashCollected
    );
  });

  it('computes CAD 2-decimal split with item tax vs platform tax accurately', () => {
    const res = computeCashAtDeliveryBreakdown({
      currency: 'CAD',
      totalAmount: 138.45,
      businessNetTotal: 115.0, // 100 merchant + 15 item tax
      commissionAmount: 12.0,
      serviceFee: 2.5,
      baseDeliveryFee: 6.0,
      perKmDeliveryFee: 0,
      agentDeliveryPay: 4.8,
      taxAmount: 17.95, // 15 item tax + 2.95 platform tax
      itemTaxAmount: 15.0,
    });

    expect(res.platformTaxAmount).toBe(2.95);
    expect(res.rendasuaOwed).toBe(18.65);
    expect(
      Math.round((res.merchantCashPaid + res.agentDeliveryPay + res.rendasuaOwed) * 100) / 100
    ).toBe(res.clientCashCollected);
  });

  it('allows negative rendasuaOwed when Rendasua-funded discount exceeds Rendasua share', () => {
    const res = computeCashAtDeliveryBreakdown({
      currency: 'XAF',
      totalAmount: 9500, // heavy promo discount
      businessNetTotal: 10000,
      commissionAmount: 700,
      serviceFee: 300,
      baseDeliveryFee: 1000,
      perKmDeliveryFee: 0,
      agentDeliveryPay: 800,
    });
    expect(res.rendasuaOwed).toBe(-1300);
  });

  it('resolves merchant cash amount without ever including service fee', () => {
    expect(
      resolveOrderMerchantCashAmount({
        merchant_cash_amount: 4750,
        business_net_total: 4750,
        subtotal: 5000,
        currency: 'XAF',
      })
    ).toBe(4750);

    expect(
      resolveOrderMerchantCashAmount({
        business_net_total: 10000,
        subtotal: 10700,
        currency: 'XAF',
      })
    ).toBe(10000);

    expect(
      resolveOrderMerchantCashAmount({
        merchant_items_subtotal: 100,
        item_tax_amount: 14.98,
        currency: 'CAD',
      })
    ).toBe(114.98);
  });

  it('returns sensible default owed limits per currency', () => {
    expect(defaultAgentCashOwedLimit('XAF')).toBe(50000);
    expect(defaultAgentCashOwedLimit('CAD')).toBe(150);
    expect(defaultAgentCashOwedLimit('CDF')).toBe(250000);
  });

  it('checks Cash at Delivery max order amount defaults and boundaries', () => {
    expect(defaultCashAtDeliveryMaxOrderAmount('XAF')).toBe(25000);
    expect(defaultCashAtDeliveryMaxOrderAmount('XOF')).toBe(25000);
    expect(defaultCashAtDeliveryMaxOrderAmount('CAD')).toBe(150);
    expect(defaultCashAtDeliveryMaxOrderAmount('CDF')).toBe(120000);

    expect(checkCashAtDeliveryMaxOrderAmount(25000, 25000)).toEqual({
      exceeded: false,
      maxAmount: 25000,
    });
    expect(checkCashAtDeliveryMaxOrderAmount(25001, 25000)).toEqual({
      exceeded: true,
      maxAmount: 25000,
    });
  });
});
