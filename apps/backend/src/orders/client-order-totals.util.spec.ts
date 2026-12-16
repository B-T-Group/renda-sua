import { clientOrderTotals } from './client-order-totals.util';

describe('clientOrderTotals', () => {
  it('legacy order with a finalized snapshot: tax = charged - ledger, total = charged (order 50935049)', () => {
    expect(
      clientOrderTotals({
        pricing_version: 1,
        tax_amount: 0,
        total_amount: 40.19,
        tax_snapshot: { status: 'finalized', captured_total_including_tax: 46.21 },
      })
    ).toEqual({ taxTotal: 6.02, totalPaid: 46.21 });
  });

  it('legacy order without a finalized snapshot keeps its own columns', () => {
    expect(
      clientOrderTotals({
        pricing_version: 1,
        tax_amount: 0,
        total_amount: 5000,
        tax_snapshot: { status: 'estimated', total_including_tax: 5500 },
      })
    ).toEqual({ taxTotal: 0, totalPaid: 5000 });
  });

  it('net pricing: tax = item + commission + service-fee tax, total = client_charged_total', () => {
    expect(
      clientOrderTotals({
        pricing_version: 2,
        tax_amount: 0,
        total_amount: 52.5,
        client_charged_total: 60.36,
        item_tax_amount: 5.17,
        commission_tax_amount: 2.24,
        service_fee_tax_amount: 0.45,
      })
    ).toEqual({ taxTotal: 7.86, totalPaid: 60.36 });
  });

  it('net pricing, tax-exempt business: no item tax', () => {
    expect(
      clientOrderTotals({
        pricing_version: 2,
        total_amount: 52.5,
        client_charged_total: 55.19,
        item_tax_amount: 5.17,
        items_tax_exempt: true,
        commission_tax_amount: 2.24,
        service_fee_tax_amount: 0.45,
      }).taxTotal
    ).toBe(2.69);
  });

  it('net pricing without client_charged_total falls back to the legacy path', () => {
    expect(
      clientOrderTotals({ pricing_version: 2, tax_amount: 0, total_amount: 3000 })
    ).toEqual({ taxTotal: 0, totalPaid: 3000 });
  });
});
