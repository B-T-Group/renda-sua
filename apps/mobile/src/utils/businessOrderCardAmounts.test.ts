import { describe, expect, it } from 'vitest';
import { businessOrderCardAmounts, cardTaxKinds, legacyItemTax } from './businessOrderCardAmounts';

const QC_BREAKDOWN = (gst: number, qst: number, base: number) => ({
  taxes: [
    { tax_type: 'gst', percentage: '5.0', amount_minor: gst, taxable_amount_minor: base },
    { tax_type: 'qst', percentage: '9.975', amount_minor: qst, taxable_amount_minor: base },
  ],
});

// Order 50935049 (prod, pricing_version 1): subtotal 39.20 CAD, service fee 0.99 CAD,
// stored tax 6.02 CAD (5.87 on items + 0.15 on the fee), business payout 34.50 CAD.
const order50935049 = {
  pricing_version: 1,
  currency: 'CAD',
  subtotal: 39.2,
  service_fee: 0.99,
  item_tax_amount: 0,
  tax_breakdown: QC_BREAKDOWN(201, 401, 4019),
  tax_jurisdiction: { country: 'CA', state: 'Quebec', city: 'Montréal' },
  business_items_amount: 34.5,
};

describe('businessOrderCardAmounts', () => {
  it('older Canada order: items = listed subtotal, item tax from tax_breakdown, earn = payout + item tax', () => {
    const a = businessOrderCardAmounts(order50935049);
    expect(a.itemsAmount).toBe(39.2);
    expect(a.itemTax).toBe(5.87);
    expect(a.youEarn).toBe(40.37);
    expect(a.showTax).toBe(true);
    expect(a.taxKinds).toEqual(['gst', 'qst']);
  });

  it('order 78552920: 34.00 listed, 5.09 item tax, 29.92 paid', () => {
    const a = businessOrderCardAmounts({
      ...order50935049,
      subtotal: 34,
      business_items_amount: 29.92,
      tax_breakdown: QC_BREAKDOWN(175, 349, 3499),
    });
    expect(a.itemTax).toBe(5.09);
    expect(a.youEarn).toBe(35.01);
  });

  it('older order without business_items_amount hides the earn row instead of guessing', () => {
    const a = businessOrderCardAmounts({ ...order50935049, business_items_amount: undefined });
    expect(a.youEarn).toBeNull();
    expect(a.itemTax).toBe(5.87);
  });

  it('older order whose item_tax_amount was reconciled uses the stored value', () => {
    expect(businessOrderCardAmounts({ ...order50935049, item_tax_amount: 5.87 }).itemTax).toBe(5.87);
  });

  it('net-priced Canada order: merchant price, item tax and business_net_total', () => {
    const a = businessOrderCardAmounts({
      pricing_version: 2,
      currency: 'CAD',
      subtotal: 44.55,
      merchant_items_subtotal: 39.2,
      item_tax_amount: 5.87,
      business_net_total: 45.07,
      service_fee: 0.99,
      tax_breakdown: QC_BREAKDOWN(300, 600, 5000),
    } as never);
    expect(a).toMatchObject({ itemsAmount: 39.2, itemTax: 5.87, youEarn: 45.07, showTax: true });
    expect(a.taxKinds).toEqual(['gst', 'qst']);
  });

  it('net-priced order falls back to items + tax when business_net_total is missing', () => {
    const a = businessOrderCardAmounts({
      pricing_version: 2,
      currency: 'CAD',
      merchant_items_subtotal: 22,
      item_tax_amount: 3.74,
    });
    expect(a.youEarn).toBe(25.74);
  });

  it('tax-exempt business shows 0 tax and earns the items only', () => {
    const a = businessOrderCardAmounts({
      pricing_version: 2,
      currency: 'CAD',
      merchant_items_subtotal: 22,
      item_tax_amount: 3.74,
      items_tax_exempt: true,
      business_net_total: 22,
    });
    expect(a).toMatchObject({ itemTax: 0, taxExempt: true, youEarn: 22 });
  });

  it('XAF order: items only, no tax or earn rows', () => {
    const a = businessOrderCardAmounts({
      pricing_version: 2,
      currency: 'XAF',
      subtotal: 13440,
      merchant_items_subtotal: 12500,
      item_tax_amount: 0,
      business_net_total: 12500,
    });
    expect(a).toMatchObject({ itemsAmount: 12500, showTax: false, youEarn: null, taxKinds: [] });
  });

  it('older XAF order shows the listed subtotal and nothing else', () => {
    const a = businessOrderCardAmounts({ pricing_version: 1, currency: 'XAF', subtotal: 12500 });
    expect(a).toMatchObject({ itemsAmount: 12500, showTax: false, youEarn: null });
  });

  it('never reads the service fee or the delivery fee', () => {
    const a = businessOrderCardAmounts({
      ...order50935049,
      service_fee: 99,
      base_delivery_fee: 50,
      total_amount: 999,
      client_charged_total: 999,
    } as never);
    expect(a.itemsAmount).toBe(39.2);
    expect(a.youEarn).toBe(40.37);
  });
});

describe('legacyItemTax', () => {
  it('splits per tax type, half-up, like the reconcile script', () => {
    expect(legacyItemTax(order50935049)).toBe(5.87);
    expect(legacyItemTax({ subtotal: 10.1, tax_breakdown: { taxes: [{ tax_type: 'gst', percentage: '5.0' }] } })).toBe(0.51);
  });
  it('is 0 without a breakdown or subtotal', () => {
    expect(legacyItemTax({ subtotal: 20 })).toBe(0);
    expect(legacyItemTax({ subtotal: 0, tax_breakdown: QC_BREAKDOWN(1, 1, 1) })).toBe(0);
  });
});

describe('cardTaxKinds', () => {
  it('prefers the order breakdown', () => {
    expect(cardTaxKinds({ tax_breakdown: { taxes: [{ tax_type: 'hst' }] } })).toEqual(['hst']);
  });
  it('falls back to the province, as a code, a name or a jurisdiction object', () => {
    expect(cardTaxKinds({ tax_jurisdiction: 'CA-QC' })).toEqual(['gst', 'qst']);
    expect(cardTaxKinds({ tax_jurisdiction: { state: 'Quebec' } })).toEqual(['gst', 'qst']);
    expect(cardTaxKinds({ tax_jurisdiction: { state: 'ON' } })).toEqual(['hst']);
    expect(cardTaxKinds({ tax_jurisdiction: null })).toEqual([]);
  });
});
