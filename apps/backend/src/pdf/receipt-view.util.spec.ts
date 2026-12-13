import {
  buildBusinessStatementView,
  buildClientReceiptView,
  canadianTaxLines,
  formatReceiptMoney,
  ReceiptOrderInput,
} from './receipt-view.util';

const quebecOrder = (over: Partial<ReceiptOrderInput> = {}): ReceiptOrderInput => ({
  order_number: 'RS-10482',
  created_at: '2026-12-12T20:02:00Z',
  current_status: 'delivered',
  currency: 'CAD',
  subtotal: 100,
  base_delivery_fee: 5.99,
  per_km_delivery_fee: 0,
  service_fee: 0.99,
  total_amount: 106.98,
  tax_amount: 0,
  payment_source: 'credit_card',
  pricing_version: 2,
  merchant_items_subtotal: 88,
  item_tax_amount: 13.18,
  commission_tax_amount: 1.8,
  service_fee_tax_amount: 0.15,
  client_charged_total: 122.11,
  business_net_total: 101.18,
  tax_jurisdiction: { state: 'QC', country: 'CA' },
  client: { user: { first_name: 'Marie', last_name: 'Tremblay' } },
  business: { name: 'Maple Shop', gst_number: '123456789RT0001', qst_number: null },
  business_location: { address: { city: 'Montreal', state: 'Quebec', country: 'Canada' } },
  order_items: [{ item_name: 'Wool sweater', quantity: 1, unit_price: 100, total_price: 100, merchant_unit_price: 88 }],
  ...over,
});

describe('receipt money format', () => {
  it('EN puts the currency after the amount; FR is $CA like the app; XAF is FCFA', () => {
    expect(formatReceiptMoney(1234.5, 'CAD', 'en')).toBe('1,234.50\u00a0CAD');
    expect(formatReceiptMoney(100, 'CAD', 'fr')).toBe('100,00\u00a0$CA');
    expect(formatReceiptMoney(2500, 'XAF', 'en')).toBe('2,500\u00a0FCFA');
    expect(formatReceiptMoney(2500, 'XAF', 'fr')).toBe('2\u00a0500\u00a0FCFA');
  });
});

describe('canadianTaxLines', () => {
  it('splits Quebec tax into GST 5% and QST 9.975%, adding up exactly', () => {
    const lines = canadianTaxLines(13.18, 'QC', 'CAD', 'en');
    expect(lines.map((l) => [l.label, l.amount])).toEqual([['GST', 4.4], ['QST', 8.78]]);
    expect(canadianTaxLines(13.18, 'QC', 'CAD', 'fr').map((l) => l.label)).toEqual(['TPS', 'TVQ']);
  });
  it('HST in Ontario, GST only in Alberta', () => {
    expect(canadianTaxLines(13, 'ON', 'CAD', 'en').map((l) => l.label)).toEqual(['HST']);
    expect(canadianTaxLines(5, 'AB', 'CAD', 'en').map((l) => [l.label, l.amount])).toEqual([['GST', 5]]);
  });
});

describe('buyer receipt (mockup 04)', () => {
  it('items, delivery, service fee, two tax groups and the total actually paid', () => {
    const v = buildClientReceiptView(quebecOrder(), { gst: null, qst: null }, 'en');
    expect(v.summary.map((r) => [r.label, r.value])).toEqual([
      ['Items', '100.00\u00a0CAD'],
      ['Delivery fee', '5.99\u00a0CAD'],
      ['Service fee', '0.99\u00a0CAD'],
    ]);
    expect(v.taxGroups.map((g) => g.title)).toEqual([
      'Taxes on items (collected for the business)',
      'Taxes on Rendasua fees',
    ]);
    expect(v.taxGroups[0].lines).toEqual([
      { label: 'GST (5%)', value: '4.40\u00a0CAD' },
      { label: 'QST (9.975%)', value: '8.78\u00a0CAD' },
    ]);
    // Business numbers: only the one that is set; Rendasua's are empty, so no line.
    expect(v.taxGroups[0].registration).toBe('GST: 123456789RT0001');
    expect(v.taxGroups[1].registration).toBeNull();
    expect(v.total).toBe('122.11\u00a0CAD');
    expect(v.payment).toBe('card (Stripe)');
  });

  it('prints Rendasua numbers when configured, in French', () => {
    const v = buildClientReceiptView(quebecOrder(), { gst: '111', qst: '222' }, 'fr');
    expect(v.taxGroups[1].registration).toBe('TPS\u00a0: 111 · TVQ\u00a0: 222');
    expect(v.taxGroups[1].lines[0].label).toBe('TPS (5\u00a0%)');
  });

  it('tax-exempt business: no item-tax group, fee taxes stay', () => {
    const v = buildClientReceiptView(
      quebecOrder({ items_tax_exempt: true, item_tax_amount: 0, client_charged_total: 108.93 }),
      { gst: null, qst: null },
      'en'
    );
    expect(v.taxGroups.map((g) => g.title)).toEqual(['Taxes on Rendasua fees']);
    expect(v.total).toBe('108.93\u00a0CAD');
  });

  it('Mobile Money (XAF): no tax groups', () => {
    const v = buildClientReceiptView(
      quebecOrder({ currency: 'XAF', payment_source: 'mobile_money', item_tax_amount: 0, commission_tax_amount: 0, service_fee_tax_amount: 0, client_charged_total: 2650, subtotal: 2500, base_delivery_fee: 150, service_fee: 0 }),
      { gst: null, qst: null },
      'en'
    );
    expect(v.taxGroups).toEqual([]);
    expect(v.payment).toBe('Mobile Money');
    expect(v.total).toBe('2,650\u00a0FCFA');
  });

  it('legacy orders keep one tax line', () => {
    const v = buildClientReceiptView(
      quebecOrder({ pricing_version: 1, tax_amount: 15.13, total_amount: 122.11 }),
      { gst: null, qst: null },
      'en'
    );
    expect(v.taxGroups).toEqual([]);
    expect(v.summary.find((r) => r.label === 'Tax')?.value).toBe('15.13\u00a0CAD');
  });
});

describe('business statement (mockup 05)', () => {
  it('item cost at the business price, item tax split, payout = cost + tax', () => {
    const v = buildBusinessStatementView(quebecOrder(), 'en');
    expect(v.items[0]).toEqual({ name: 'Wool sweater', quantity: 1, unitPrice: '88.00\u00a0CAD', total: '88.00\u00a0CAD' });
    expect(v.itemCost).toBe('88.00\u00a0CAD');
    expect(v.itemTax).toBe('13.18\u00a0CAD');
    expect(v.itemTaxLines.map((l) => l.value)).toEqual(['4.40\u00a0CAD', '8.78\u00a0CAD']);
    expect(v.payout).toBe('101.18\u00a0CAD');
  });

  it('exempt: no item tax, payout is the item cost', () => {
    const v = buildBusinessStatementView(quebecOrder({ items_tax_exempt: true, item_tax_amount: 0, business_net_total: 88 }), 'fr');
    expect(v.itemTax).toBeNull();
    expect(v.exemptNote).toContain('Exonéré');
    expect(v.payout).toBe('88,00\u00a0$CA');
  });
});
