import { ConfigService } from '@nestjs/config';
import { itemTaxCodeFor, StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';
import { splitCalculationTax } from './stripe-tax-calculation.service';
import { businessNetTotal } from '../order-pricing/order-pricing.util';

/**
 * Samuel 2026-12-12: item tax is always charged in Stripe Tax markets unless the business
 * selected "Tax exempt". Exempt: no item tax, the business earns only its merchant price;
 * Rendasua's commission and service fee are still taxed.
 */
describe('Quebec order: tax-exempt vs regular business', () => {
  const builder = new StripeTaxCheckoutBuilderService({ get: () => ({}) } as unknown as ConfigService);
  const quebec = { line1: '1 rue Sainte-Catherine', city: 'Montréal', state: 'QC', postal_code: 'H2X 1Y1', country: 'CA' };

  function lines(exempt: boolean) {
    return builder.buildLineItems({
      currency: 'CAD',
      orderItems: [
        { name: 'Wallet', unitPrice: 88, quantity: 1, reference: 'inv-1', taxCode: itemTaxCodeFor('txcd_99999999', exempt) },
      ],
      deliveryFee: 0,
      discountAmount: 0,
      serviceFee: 0.99,
      commissionAmount: 12,
      customerAddress: quebec as never,
    });
  }

  // Stripe Tax at QC rates (GST 5% + QST 9.975%) on what each line is sent as.
  const qcTax = (minor: number, code: string) => (code === 'txcd_00000000' ? 0 : Math.round(minor * 0.14975));

  function settle(exempt: boolean) {
    const sent = lines(exempt);
    const split = splitCalculationTax(
      { line_items: { data: sent.map((l) => ({ reference: l.reference, amount_tax: qcTax(l.unitAmount * l.quantity, l.taxCode) })) } },
      'CAD',
      (m) => m / 100
    );
    return { sent, split, net: businessNetTotal(88, split.itemTax, 'CAD') };
  }

  it('regular business: item tax charged and passed to the business with its price', () => {
    const { sent, split, net } = settle(false);
    expect(sent[0].taxCode).toBe('txcd_99999999');
    expect(split.itemTax).toBe(13.18);
    expect(split.commissionTax).toBe(1.8);
    expect(split.serviceFeeTax).toBe(0.15);
    expect(net).toBe(101.18);
  });

  it('exempt business: no item tax, business earns only its price; fee taxes still charged', () => {
    const { sent, split, net } = settle(true);
    expect(sent[0].taxCode).toBe('txcd_00000000');
    expect(sent.find((l) => l.reference === 'rendasua_commission')?.taxCode).toBe('txcd_10000000');
    expect(split.itemTax).toBe(0);
    expect(split.commissionTax).toBe(1.8);
    expect(split.serviceFeeTax).toBe(0.15);
    expect(net).toBe(88);
  });

  it('a missing or false flag never exempts', () => {
    expect(itemTaxCodeFor('txcd_40060003', false)).toBe('txcd_40060003');
    expect(itemTaxCodeFor('txcd_40060003', null)).toBe('txcd_40060003');
    expect(itemTaxCodeFor(undefined, undefined)).toBeUndefined();
  });
});
