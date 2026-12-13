import { v2TaxUpdateFromSession } from './checkout-session-tax-split.util';

const fromMinor = (minor: number) => minor / 100;

describe('v2TaxUpdateFromSession', () => {
  const lines = [
    {
      amount_tax: 263,
      price: { product: { metadata: { reference: 'inv-1' } } },
    },
    {
      amount_tax: 36,
      price: { product: { metadata: { reference: 'rendasua_commission' } } },
    },
    {
      amount_tax: 15,
      price: { product: { metadata: { reference: 'service_fee' } } },
    },
  ];

  it('credits item tax to the business and keeps fee tax on the platform', () => {
    const update = v2TaxUpdateFromSession({
      lines,
      currency: 'CAD',
      sessionTaxMinor: 314,
      amountTotalMinor: 2304,
      merchantItemsSubtotal: 17.6,
      fromMinor,
    });
    expect(update).toEqual({
      itemTax: 2.63,
      commissionTax: 0.36,
      serviceFeeTax: 0.15,
      businessNetTotal: 20.23,
      clientChargedTotal: 23.04,
      itemLineTaxes: { 'inv-1': 2.63 },
    });
  });

  it('returns null when taxed lines have no reference', () => {
    const update = v2TaxUpdateFromSession({
      lines: [{ amount_tax: 263, price: { product: 'prod_123' } }],
      currency: 'CAD',
      sessionTaxMinor: 263,
      amountTotalMinor: 2000,
      merchantItemsSubtotal: 17.6,
      fromMinor,
    });
    expect(update).toBeNull();
  });

  it('returns null when session tax is higher than the line taxes', () => {
    const update = v2TaxUpdateFromSession({
      lines,
      currency: 'CAD',
      sessionTaxMinor: 400,
      amountTotalMinor: 2304,
      merchantItemsSubtotal: 17.6,
      fromMinor,
    });
    expect(update).toBeNull();
  });
});
