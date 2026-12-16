import { StripeTaxCalculationService } from './stripe-tax-calculation.service';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';
import { STRIPE_TAX_CODE_NONTAXABLE } from './stripe-tax.constants';

/** Combined rates used to fake Stripe Tax per province (percent). */
const PROVINCES = {
  ON: { state: 'ON', postal_code: 'M5V 2T6', rate: 0.13 }, // HST
  QC: { state: 'QC', postal_code: 'H2X 1Y4', rate: 0.05 + 0.09975 }, // GST + QST
  AB: { state: 'AB', postal_code: 'T2P 1J9', rate: 0.05 }, // GST
  BC: { state: 'BC', postal_code: 'V6B 1A1', rate: 0.05 }, // GST (PST not on these lines)
} as const;

describe('StripeTaxCalculationService.previewCheckoutLineTaxes', () => {
  const config = { taxEnabled: true, taxCountries: ['CA'] };
  const configService = { get: () => config } as never;
  const builder = new StripeTaxCheckoutBuilderService(configService);
  let stripeService: { createTaxCalculation: jest.Mock };
  let service: StripeTaxCalculationService;

  const address = (province: keyof typeof PROVINCES, country = 'CA') => ({
    address_line_1: '1 Main',
    city: 'Town',
    state: PROVINCES[province].state,
    postal_code: PROVINCES[province].postal_code,
    country,
  });

  /** Fake Stripe: tax per line = round(amount x rate); taxable lines unless nontaxable code. */
  function fakeStripe(rate: number) {
    stripeService.createTaxCalculation.mockImplementation(async (p: any) => {
      const line_items = {
        data: p.lineItems.map((l: any) => ({
          reference: l.reference,
          amount: l.amount ?? l.unitAmount * l.quantity,
          amount_tax:
            l.taxCode === STRIPE_TAX_CODE_NONTAXABLE
              ? 0
              : Math.round((l.amount ?? l.unitAmount * l.quantity) * rate),
        })),
      };
      const tax = line_items.data.reduce((s: number, x: any) => s + x.amount_tax, 0);
      const base = line_items.data.reduce((s: number, x: any) => s + x.amount, 0);
      return { id: 'taxcalc_1', amount_total: base + tax, tax_amount_exclusive: tax, line_items };
    });
  }

  const lines = [
    { business_inventory_id: 'inv-1', name: 'Bread', quantity: 2, merchantUnitPrice: 10, buyerUnitPrice: 10.75, taxCode: null },
    { business_inventory_id: 'inv-2', item_variant_id: 'v-2', name: 'Cake', quantity: 1, merchantUnitPrice: 20, buyerUnitPrice: 21.5, taxCode: null },
  ];
  const call = (over: Record<string, unknown> = {}) =>
    service.previewCheckoutLineTaxes({
      currency: 'CAD',
      deliveryAddress: address('ON'),
      lines,
      serviceFee: 0.99,
      ...over,
    } as never);

  beforeEach(() => {
    stripeService = { createTaxCalculation: jest.fn() };
    service = new StripeTaxCalculationService(
      stripeService as never,
      builder,
      configService,
      { recordEstimate: jest.fn() } as never
    );
  });

  it.each(Object.keys(PROVINCES) as Array<keyof typeof PROVINCES>)(
    'splits tax per item in %s and the parts add up exactly',
    async (province) => {
      fakeStripe(PROVINCES[province].rate);
      const result = await call({ deliveryAddress: address(province) });
      expect(result).not.toBeNull();
      const minor = (v: number) => Math.round(v * 100);
      const calc = await stripeService.createTaxCalculation.mock.results[0].value;
      // Total tax is Stripe's total, to the cent.
      expect(minor(result!.total_tax)).toBe(calc.tax_amount_exclusive);
      // items + service fee tax = total tax
      expect(
        result!.items.reduce((s, i) => s + minor(i.line_tax), 0) + minor(result!.service_fee_tax)
      ).toBe(minor(result!.total_tax));
      // after-tax lines + service fee + its tax = buyer subtotal + service fee + tax
      const afterTax = result!.items.reduce((s, i) => s + minor(i.line_total_after_tax), 0);
      const subtotal = result!.items.reduce((s, i) => s + minor(i.line_total), 0);
      expect(afterTax + minor(0.99) + minor(result!.service_fee_tax)).toBe(
        subtotal + minor(0.99) + minor(result!.total_tax)
      );
      for (const item of result!.items) {
        expect(minor(item.line_total_after_tax)).toBe(minor(item.line_total) + minor(item.line_tax));
      }
    }
  );

  it('gives each item its own tax plus a share of the commission tax (ON, HST 13%)', async () => {
    fakeStripe(0.13);
    const result = await call();
    // Stripe lines: item 1 = 2 x 10.00 = 20.00 -> 2.60 ; item 2 = 20.00 -> 2.60 ;
    // commission = (21.50 + 21.50) - 40.00 = 3.00 -> 0.39 ; service fee 0.99 -> 0.13.
    // Commission shares by commission paid: 1.50 / 1.50 on item 1 (2 x 0.75), 1.50 on item 2 -> 0.39 over [1.5, 1.5] = 0.20 + 0.19.
    expect(result).toEqual({
      currency: 'CAD',
      items: [
        {
          business_inventory_id: 'inv-1',
          quantity: 2,
          unit_price: 10.75,
          line_total: 21.5,
          line_tax: 2.8,
          line_total_after_tax: 24.3,
          unit_price_after_tax: 12.15,
        },
        {
          business_inventory_id: 'inv-2',
          item_variant_id: 'v-2',
          quantity: 1,
          unit_price: 21.5,
          line_total: 21.5,
          line_tax: 2.79,
          line_total_after_tax: 24.29,
          unit_price_after_tax: 24.29,
        },
      ],
      service_fee_tax: 0.13,
      total_tax: 5.72,
    });
  });

  it('sends the items at the merchant price with one commission line and a service fee line, no delivery, no transaction', async () => {
    fakeStripe(0.13);
    await call();
    const arg = stripeService.createTaxCalculation.mock.calls[0][0];
    expect(arg.shippingCost).toBeNull();
    expect(
      arg.lineItems.map((l: any) => [l.reference, l.amount ?? l.unitAmount * l.quantity])
    ).toEqual([
      ['line_0', 2000],
      ['line_1', 2000],
      ['rendasua_commission', 300],
      ['service_fee', 99],
    ]);
  });

  it('a tax-exempt business keeps its item lines at 0 tax but items still carry commission tax', async () => {
    fakeStripe(0.13);
    const result = await call({ itemsTaxExempt: true });
    expect(result!.items.map((i) => i.line_tax)).toEqual([0.2, 0.19]);
    expect(result!.items[0].line_total_after_tax).toBe(21.7);
  });

  it('omits the field for non-Stripe-Tax markets (XAF) without calling Stripe', async () => {
    fakeStripe(0.13);
    const result = await call({
      currency: 'XAF',
      deliveryAddress: address('ON', 'CM'),
      lines: [{ ...lines[0], merchantUnitPrice: 1000, buyerUnitPrice: 1075 }],
    });
    expect(result).toBeNull();
    expect(stripeService.createTaxCalculation).not.toHaveBeenCalled();
  });

  it('omits the field when tax is disabled', async () => {
    config.taxEnabled = false;
    try {
      expect(await call()).toBeNull();
      expect(stripeService.createTaxCalculation).not.toHaveBeenCalled();
    } finally {
      config.taxEnabled = true;
    }
  });

  it('returns null (never throws) when Stripe fails', async () => {
    stripeService.createTaxCalculation.mockRejectedValue(new Error('stripe down'));
    expect(await call()).toBeNull();
  });

  it('returns null when the line taxes do not add up to Stripe\'s total', async () => {
    stripeService.createTaxCalculation.mockResolvedValue({
      id: 'taxcalc_1',
      tax_amount_exclusive: 999,
      line_items: { data: [{ reference: 'line_0', amount_tax: 100 }] },
    });
    expect(await call()).toBeNull();
  });

  it('caches an identical request for a minute (one Stripe call)', async () => {
    fakeStripe(0.13);
    const first = await call();
    const second = await call();
    expect(second).toEqual(first);
    expect(stripeService.createTaxCalculation).toHaveBeenCalledTimes(1);
    await call({ serviceFee: 1.5 });
    expect(stripeService.createTaxCalculation).toHaveBeenCalledTimes(2);
  });

  it('rounds the after-tax unit price to the minor unit and keeps the exact line total', async () => {
    fakeStripe(0.13);
    const result = await call({
      lines: [{ ...lines[0], quantity: 3, merchantUnitPrice: 3.33, buyerUnitPrice: 3.58 }],
      serviceFee: 0,
    });
    const item = result!.items[0];
    expect(item.line_total).toBe(10.74);
    expect(Math.round(item.unit_price_after_tax * 100)).toBe(
      Math.round((item.line_total_after_tax * 100) / 3)
    );
  });
});
