import { StripeTaxCalculationService } from './stripe-tax-calculation.service';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';

/**
 * Hosted Checkout before/after parity. "Before" (automatic tax on the old Checkout lines:
 * merchant items, a "Rendasua commission" line, the service fee, delivery as nontaxable
 * shipping, a pre-tax coupon for the discount above commission + delivery) is written out
 * by hand per case. "After" is calculateForHostedCheckout: the same taxed lines go to a
 * Stripe Tax Calculation, and the buyer sees buyer-price lines + fee + one Taxes line.
 * The fake Stripe Tax below rounds each line's tax per component, like Stripe.
 */
const RATES: Record<string, number[]> = { QC: [0.05, 0.09975], ON: [0.13] };
const ZERO_CODES = new Set(['txcd_00000000', 'txcd_40000003']);

function fakeCalculation(params: any) {
  const rates = RATES[params.customerAddress.state] ?? [];
  const lines = params.lineItems.map((l: any) => {
    const amount = l.amount ?? l.unitAmount * l.quantity;
    const tax = ZERO_CODES.has(l.taxCode) ? 0 : rates.reduce((s, r) => s + Math.round(amount * r), 0);
    return { reference: l.reference ?? l.name, amount, amount_tax: tax };
  });
  const tax = lines.reduce((s: number, l: any) => s + l.amount_tax, 0);
  return { id: 'taxcalc_x', tax_amount_exclusive: tax, line_items: { data: lines } };
}

describe('hosted Checkout computed tax parity', () => {
  const config = { get: () => ({ taxEnabled: true, taxCountries: ['CA'] }) };
  const builder = new StripeTaxCheckoutBuilderService(config as any);
  const stripe = { createTaxCalculation: jest.fn(async (p: any) => fakeCalculation(p)) };
  const lifecycle = { recordEstimate: jest.fn() };
  const service = new StripeTaxCalculationService(stripe as any, builder, config as any, lifecycle as any);

  const addr = (state: string) => ({
    address_line_1: '1 Main', city: 'X', state, postal_code: 'H2X 1K4', country: 'CA',
  });
  const shirt = (taxCode = 'txcd_99999999') => ({
    orderItems: [{ name: 'Shirt', unitPrice: 17.6, quantity: 1, taxCode, reference: 'inv-1' }],
    displayItems: [{ name: 'Shirt', unitPrice: 20, quantity: 1 }],
  });
  const run = (over: any) =>
    service.calculateForHostedCheckout({
      orderNumber: 'ORD-1', orderId: 'o-1', currency: 'CAD', deliveryFee: 0, discountAmount: 0,
      serviceFee: 0.99, commissionAmount: 2.4, deliveryAddress: addr('QC'), preferredLanguage: 'en', ...shirt(), ...over,
    });
  const charged = (r: any) =>
    r.checkout.lines.reduce((s: number, l: any) => s + l.unitAmount * l.quantity, 0) -
    r.checkout.discountMinor + r.checkout.taxMinor + r.checkout.shippingMinor;

  beforeEach(() => jest.clearAllMocks());

  it('(a) Quebec net-priced order: same total and split, no commission line shown', async () => {
    // Before: Shirt 17.60 + Rendasua commission 2.40 + Service fee 0.99, tax 3.15 => 24.14
    const r = (await run({}))!;
    expect(charged(r)).toBe(2414);
    expect(r.amountTotal).toBe(24.14);
    expect(r.split).toEqual({ itemTax: 2.64, commissionTax: 0.36, serviceFeeTax: 0.15, itemLineTaxes: { 'inv-1': 2.64 } });
    expect(r.checkout.lines).toEqual([
      { name: 'Shirt', unitAmount: 2000, quantity: 1 },
      { name: 'Service fee', unitAmount: 99, quantity: 1 },
    ]);
    expect(r.checkout).toEqual(expect.objectContaining({ taxMinor: 315, discountMinor: 0, shippingMinor: 0, calculationId: 'taxcalc_x' }));
    const sent = stripe.createTaxCalculation.mock.calls[0][0].lineItems;
    expect(sent.map((l: any) => [l.reference, l.amount ?? l.unitAmount * l.quantity, l.taxCode])).toEqual([
      ['inv-1', 1760, 'txcd_99999999'],
      ['rendasua_commission', 240, 'txcd_10000000'],
      ['service_fee', 99, 'txcd_10000000'],
    ]);
    expect(lifecycle.recordEstimate).toHaveBeenCalledWith(expect.objectContaining({ orderId: 'o-1' }));
  });

  it('(b) Ontario HST with delivery and a discount under the commission', async () => {
    // Before: 17.60 + commission (2.40-1.00) 1.40 + 0.99 + delivery 5.00, HST 2.60 => 27.59
    const r = (await run({ deliveryAddress: addr('ON'), deliveryFee: 5, discountAmount: 1 }))!;
    expect(charged(r)).toBe(2759);
    expect(r.split).toEqual(expect.objectContaining({ itemTax: 2.29, commissionTax: 0.18, serviceFeeTax: 0.13 }));
    expect(r.checkout).toEqual(expect.objectContaining({ shippingMinor: 500, discountMinor: 100, taxMinor: 260 }));
  });

  it('(c) tax-exempt business: no item tax, fee taxes unchanged', async () => {
    // Before: item sent as txcd_00000000 => 0, commission 0.36, fee 0.15 => 21.50
    const r = (await run(shirt('txcd_00000000')))!;
    expect(charged(r)).toBe(2150);
    expect(r.split).toEqual(expect.objectContaining({ itemTax: 0, commissionTax: 0.36, serviceFeeTax: 0.15 }));
  });

  it('(d) zero-rated item in Ontario: item tax 0, commission and fee taxed', async () => {
    // Before: 17.60 + 2.40 + 0.99 + HST on fees 0.44 => 21.43
    const r = (await run({ ...shirt('txcd_40000003'), deliveryAddress: addr('ON') }))!;
    expect(charged(r)).toBe(2143);
    expect(r.split).toEqual(expect.objectContaining({ itemTax: 0, commissionTax: 0.31, serviceFeeTax: 0.13 }));
  });

  it('(e) discount above commission: delivery absorbs first, rest is a pre-tax coupon', async () => {
    // Before: discount 10 > commission 2.40 => commission line gone, excess 7.60;
    // delivery 3.00 absorbs 3.00, coupon 4.60 over item 17.60 + fee 0.99 (4.36 / 0.24),
    // tax on 13.24 + 0.75 = 2.09 => 18.59 - 4.60 + 2.09 = 16.08
    const r = (await run({ deliveryFee: 3, discountAmount: 10 }))!;
    expect(charged(r)).toBe(1608);
    expect(r.amountTotal).toBe(16.08);
    const sent = stripe.createTaxCalculation.mock.calls[0][0];
    expect(sent.lineItems.map((l: any) => [l.reference, l.amount])).toEqual([['inv-1', 1324], ['service_fee', 75]]);
    expect(sent.shippingCost).toBeNull();
    expect(r.split).toEqual(expect.objectContaining({ itemTax: 1.98, commissionTax: 0, serviceFeeTax: 0.11 }));
    expect(r.checkout).toEqual(expect.objectContaining({ shippingMinor: 0, discountMinor: 700, taxMinor: 209 }));
  });

  it('FR client: French Checkout labels, same amounts and split as EN', async () => {
    const en = (await run({ deliveryFee: 5 }))!;
    const fr = (await run({ deliveryFee: 5, preferredLanguage: 'fr-CA' }))!;
    expect(fr.checkout.lines.map((l) => l.name)).toEqual(['Shirt', 'Frais de service']);
    expect(fr.checkout).toEqual(expect.objectContaining({ taxLabel: 'Taxes', deliveryLabel: 'Livraison', locale: 'fr' }));
    expect(en.checkout.lines.map((l) => l.name)).toEqual(['Shirt', 'Service fee']);
    expect(en.checkout).toEqual(expect.objectContaining({ deliveryLabel: 'Delivery', locale: 'en' }));
    expect({ ...fr.checkout, lines: 0, deliveryLabel: 0, locale: 0 }).toEqual({ ...en.checkout, lines: 0, deliveryLabel: 0, locale: 0 });
    expect(fr.checkout.lines.map((l) => [l.unitAmount, l.quantity])).toEqual(en.checkout.lines.map((l) => [l.unitAmount, l.quantity]));
    expect(fr.split).toEqual(en.split);
    expect(fr.amountTotal).toBe(en.amountTotal);
  });

  it('no preferred language defaults to FR, like other client-facing backend copy', async () => {
    const r = (await run({ preferredLanguage: null }))!;
    expect(r.checkout.lines.map((l) => l.name)).toEqual(['Shirt', 'Frais de service']);
    expect(r.checkout.locale).toBe('fr');
  });

  it('returns null outside tax markets (no Checkout tax lines)', async () => {
    const r = await run({ deliveryAddress: { ...addr('Centre'), country: 'CM' } });
    expect(r).toBeNull();
    expect(stripe.createTaxCalculation).not.toHaveBeenCalled();
  });
});

describe('applyPreTaxCoupon', () => {
  const builder = new StripeTaxCheckoutBuilderService({ get: () => ({}) } as any);
  it('spreads the coupon so line totals add up exactly and caps it at the base', () => {
    const lines = [
      { name: 'a', unitAmount: 333, quantity: 3, taxCode: 'x', reference: 'a' },
      { name: 'b', unitAmount: 1, quantity: 1, taxCode: 'x', reference: 'b' },
    ];
    const out = builder.applyPreTaxCoupon(lines, 500);
    expect(out.reduce((s, l) => s + (l.amount ?? 0), 0)).toBe(1000 - 500);
    expect(builder.applyPreTaxCoupon(lines, 5000)).toEqual([]);
    expect(builder.applyPreTaxCoupon(lines, 0)).toBe(lines);
  });
});
