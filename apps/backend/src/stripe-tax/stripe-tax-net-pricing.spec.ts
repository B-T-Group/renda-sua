import { ConfigService } from '@nestjs/config';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';
import {
  checkoutLineTaxRows,
  splitCalculationTax,
} from './stripe-tax-calculation.service';

describe('Stripe Tax lines for net pricing (item tax vs Rendasua fee tax)', () => {
  const builder = new StripeTaxCheckoutBuilderService({ get: () => ({}) } as unknown as ConfigService);
  const base = {
    currency: 'CAD',
    orderItems: [{ name: 'Burger', unitPrice: 8.8, quantity: 2, reference: 'inv-1' }],
    deliveryFee: 5,
    serviceFee: 0.99,
  };

  it('items carry the merchant price; commission and service fee are their own service lines', () => {
    const lines = builder.buildLineItems({ ...base, discountAmount: 0, commissionAmount: 2.4 });
    expect(lines.map((l) => [l.reference, l.unitAmount, l.quantity, l.taxCode])).toEqual([
      ['inv-1', 880, 2, 'txcd_99999999'],
      ['rendasua_commission', 240, 1, 'txcd_10000000'],
      ['service_fee', 99, 1, 'txcd_10000000'],
    ]);
  });

  it('a Rendasua-funded discount reduces the commission line only; the rest is outside tax', () => {
    const params = { ...base, discountAmount: 3, commissionAmount: 2.4 };
    const lines = builder.buildLineItems(params);
    expect(lines.map((l) => l.reference)).toEqual(['inv-1', 'service_fee']);
    expect(lines[0].unitAmount).toBe(880);
    expect(builder.discountOutsideTax(params)).toBe(0.6);
  });

  it('legacy orders keep the proportional item discount', () => {
    const lines = builder.buildLineItems({ ...base, discountAmount: 1.76 });
    expect(lines[0].unitAmount).toBe(792);
    expect(builder.discountOutsideTax({ ...base, discountAmount: 1.76 })).toBe(0);
  });

  it('a discount with no commission stays off the item price and outside tax', () => {
    const params = { ...base, discountAmount: 3, commissionAmount: 0 };
    const lines = builder.buildLineItems(params);
    expect(lines.map((l) => l.reference)).toEqual(['inv-1', 'service_fee']);
    expect(lines[0].unitAmount).toBe(880);
    expect(builder.discountOutsideTax(params)).toBe(3);
  });

  it('drops a free or negative item and a commission the discount uses up', () => {
    const params = {
      ...base,
      orderItems: [
        { name: 'Free', unitPrice: 0, quantity: 1, reference: 'free' },
        { name: 'Credit', unitPrice: -1, quantity: 1, reference: 'credit' },
        ...base.orderItems,
      ],
      discountAmount: 5,
      commissionAmount: 2.4,
    };
    const lines = builder.buildLineItems(params);
    expect(lines.map((l) => l.reference)).toEqual(['inv-1', 'service_fee']);
    expect(lines[0].unitAmount).toBe(880);
    expect(builder.discountOutsideTax(params)).toBe(2.6);
  });

  it('splits calculation tax by level', () => {
    const split = splitCalculationTax(
      {
        line_items: {
          data: [
            { reference: 'inv-1', amount_tax: 263 },
            { reference: 'rendasua_commission', amount_tax: 36 },
            { reference: 'service_fee', amount_tax: 15 },
          ],
        },
      },
      'CAD',
      (m) => m / 100
    );
    expect(split).toEqual({
      itemTax: 2.63,
      commissionTax: 0.36,
      serviceFeeTax: 0.15,
      itemLineTaxes: { 'inv-1': 2.63 },
    });
  });

  it('maps Checkout line items from product metadata and English names', () => {
    const rows = checkoutLineTaxRows([
      { amount_tax: 1318, price: { product: { metadata: { reference: 'inv-1' } } } },
      { amount_tax: 180, description: 'Rendasua commission', price: { product: 'prod_x' } },
      { amount_tax: 15, description: 'Service fee' },
    ]);
    expect(rows).toEqual([
      { reference: 'inv-1', amount_tax: 1318 },
      { reference: 'rendasua_commission', amount_tax: 180 },
      { reference: 'service_fee', amount_tax: 15 },
    ]);
  });
});
