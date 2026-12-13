import { STRIPE_TAX_REQUEST_TIMEOUT_MS, StripeService } from './stripe.service';

describe('StripeService', () => {
  const createAccount = jest.fn();
  let nodeEnv = 'production';
  let service: StripeService;

  beforeEach(() => {
    jest.clearAllMocks();
    nodeEnv = 'production';
    service = new StripeService({
      get: jest.fn((key: string) => {
        if (key === 'app.nodeEnv') return nodeEnv;
        return undefined;
      }),
    } as never);
    (service as any).client = { accounts: { create: createAccount } };
  });

  it('prefills profile fields without test identity data in production', async () => {
    createAccount.mockResolvedValue({ id: 'acct_123' });

    await service.createExpressAccount({
      country: 'CA',
      email: 'owner@example.com',
      userId: 'user-123',
      firstName: 'Ada',
      lastName: 'Lovelace',
      phone: '+15145550123',
      businessName: 'Ada Rentals',
    });

    const params = createAccount.mock.calls[0][0];
    expect(params).toMatchObject({
      type: 'express',
      country: 'CA',
      email: 'owner@example.com',
      business_type: 'individual',
      metadata: { userId: 'user-123' },
    });
    expect(params.business_profile).toMatchObject({
      url: 'https://www.rendasua.com',
      product_description: 'Sell my stock online',
      mcc: '5999',
      name: 'Ada Rentals',
    });
    expect(params.individual).toEqual({
      email: 'owner@example.com',
      first_name: 'Ada',
      last_name: 'Lovelace',
      phone: '+15145550123',
    });
  });

  it('adds Stripe test identity prefill only outside production', async () => {
    nodeEnv = 'development';
    createAccount.mockResolvedValue({ id: 'acct_123' });

    await service.createExpressAccount({
      country: 'CA',
      email: 'owner@example.com',
      userId: 'user-123',
      phone: '5145550123',
    });

    expect(createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        individual: expect.objectContaining({
          dob: { day: 1, month: 1, year: 1901 },
          address: {
            line1: 'address_full_match',
            city: 'Montreal',
            state: 'QC',
            postal_code: 'H2Y1C6',
            country: 'CA',
          },
        }),
      }),
      { idempotencyKey: 'connect_account_user-123' }
    );
    expect(createAccount.mock.calls[0][0].individual.phone).toBeUndefined();
  });

  it('maps PaymentIntent 4xx to HttpException 400 and omits invalid receipt email', async () => {
    const create = jest.fn().mockRejectedValue({
      statusCode: 400,
      message: 'Amount must be at least $0.50 cad',
    });
    (service as any).client = { paymentIntents: { create } };

    await expect(
      service.createPaymentIntent({
        amount: 0.25,
        currency: 'CAD',
        description: 'Order RS123',
        reference: 'pi_ref_1',
        customerEmail: '',
      })
    ).rejects.toMatchObject({
      status: 400,
      message: 'Amount must be at least $0.50 cad',
    });
    expect(create).toHaveBeenCalledWith(
      expect.not.objectContaining({ receipt_email: expect.anything() }),
      { idempotencyKey: 'pi_pi_ref_1' }
    );
  });

  describe('hosted Checkout with computed tax', () => {
    const tax = {
      calculationId: 'taxcalc_1',
      lines: [
        { name: 'Shirt', unitAmount: 2000, quantity: 1 },
        { name: 'Service fee', unitAmount: 99, quantity: 1 },
      ],
      taxMinor: 315,
      taxLabel: 'Taxes',
      shippingMinor: 0,
      discountMinor: 0,
    };
    const base = {
      amount: 20.99,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-tax',
      customerEmail: 'buyer@example.com',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      metadata: { reference: 'ord-tax', paymentEntity: 'order', entityId: 'ORD-1' },
    };
    function stub() {
      const create = jest.fn().mockResolvedValue({ id: 'cs_tax' });
      const coupons = { create: jest.fn().mockResolvedValue({ id: 'coup_1' }) };
      (service as any).client = { checkout: { sessions: { create } }, coupons };
      return { create, coupons };
    }

    it('shows buyer-price lines, the service fee and one Taxes line, with automatic tax off', async () => {
      const { create, coupons } = stub();
      await service.createCheckoutSession({ ...base, computedTax: tax });
      const params = create.mock.calls[0][0];
      expect(params.automatic_tax).toBeUndefined();
      expect(params.customer).toBeUndefined();
      expect(params.customer_email).toBe('buyer@example.com');
      expect(params.payment_intent_data.shipping).toBeUndefined();
      expect(params.line_items.map((l: any) => [l.price_data.product_data.name, l.price_data.unit_amount, l.quantity])).toEqual([
        ['Shirt', 2000, 1],
        ['Service fee', 99, 1],
        ['Taxes', 315, 1],
      ]);
      expect(params.line_items.some((l: any) => /commission/i.test(l.price_data.product_data.name))).toBe(false);
      expect(params.metadata.stripe_tax_calculation_id).toBe('taxcalc_1');
      expect(params.payment_intent_data.metadata.stripe_tax_calculation_id).toBe('taxcalc_1');
      expect(params.payment_intent_data.metadata.entityId).toBe('ORD-1');
      expect(params.shipping_options).toBeUndefined();
      expect(params.discounts).toBeUndefined();
      expect(coupons.create).not.toHaveBeenCalled();
    });

    it('charges delivery as an untaxed shipping option and the discount as one amount-keyed coupon', async () => {
      const { create, coupons } = stub();
      await service.createCheckoutSession({
        ...base,
        computedTax: { ...tax, shippingMinor: 440, discountMinor: 700, taxMinor: 209 },
      });
      const params = create.mock.calls[0][0];
      expect(params.shipping_options[0].shipping_rate_data.fixed_amount).toEqual({ amount: 440, currency: 'cad' });
      expect(params.shipping_options[0].shipping_rate_data.tax_code).toBe('txcd_00000000');
      expect(coupons.create).toHaveBeenCalledWith(
        expect.objectContaining({ amount_off: 700, currency: 'cad', duration: 'once' }),
        { idempotencyKey: 'coupon_ord-tax_cad_700' }
      );
      expect(params.discounts).toEqual([{ coupon: 'coup_1' }]);
    });

    it('FR: shows "Frais de service" and "Livraison", and sets the Checkout locale', async () => {
      const { create } = stub();
      await service.createCheckoutSession({
        ...base,
        locale: 'fr',
        computedTax: {
          ...tax,
          lines: [tax.lines[0], { name: 'Frais de service', unitAmount: 99, quantity: 1 }],
          deliveryLabel: 'Livraison',
          shippingMinor: 500,
          locale: 'fr',
        },
      });
      const params = create.mock.calls[0][0];
      expect(params.locale).toBe('fr');
      expect(params.line_items.map((l: any) => l.price_data.product_data.name)).toEqual(['Shirt', 'Frais de service', 'Taxes']);
      expect(params.shipping_options[0].shipping_rate_data.display_name).toBe('Livraison');
    });

    it('omits the Taxes line when tax is 0 and keeps one plain line without computed tax', async () => {
      const { create } = stub();
      await service.createCheckoutSession({ ...base, computedTax: { ...tax, taxMinor: 0 } });
      expect(create.mock.calls[0][0].line_items).toHaveLength(2);
      await service.createCheckoutSession({ ...base });
      const plain = create.mock.calls[1][0];
      expect(plain.line_items).toEqual([
        expect.objectContaining({ quantity: 1, price_data: expect.objectContaining({ unit_amount: 2099 }) }),
      ]);
      expect(plain.metadata.stripe_tax_calculation_id).toBeUndefined();
    });
  });

  it('reads every Checkout line item page by page (more than 10 lines)', async () => {
    const page = (from: number, count: number, hasMore: boolean) => ({
      data: Array.from({ length: count }, (_, i) => ({ id: `li_${from + i}`, amount_tax: 1 })),
      has_more: hasMore,
    });
    const listLineItems = jest
      .fn()
      .mockResolvedValueOnce(page(1, 100, true))
      .mockResolvedValueOnce(page(101, 12, false));
    (service as any).client = { checkout: { sessions: { listLineItems } } };

    const lines = await service.listCheckoutSessionLineItems('cs_big');

    expect(lines).toHaveLength(112);
    expect(listLineItems).toHaveBeenCalledTimes(2);
    expect(listLineItems.mock.calls[1][1]).toEqual(
      expect.objectContaining({ limit: 100, starting_after: 'li_100', expand: ['data.price.product'] })
    );
  });


  it('passes a valid receipt_email through to PaymentIntent create', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'pi_123' });
    (service as any).client = { paymentIntents: { create } };

    await expect(
      service.createPaymentIntent({
        amount: 12.5,
        currency: 'CAD',
        description: 'Order RS123',
        reference: 'pi_ref_2',
        customerEmail: 'buyer@example.com',
      })
    ).resolves.toEqual({ id: 'pi_123' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1250,
        currency: 'cad',
        receipt_email: 'buyer@example.com',
      }),
      { idempotencyKey: 'pi_pi_ref_2' }
    );
  });

  it('retries Express account create when Stripe reports an in-progress idempotency key', async () => {
    jest.spyOn(service as any, 'delay').mockResolvedValue(undefined);
    createAccount
      .mockRejectedValueOnce({
        message:
          'There is currently another in-progress request using this Idempotent Key: connect_account_user-123',
      })
      .mockResolvedValueOnce({ id: 'acct_123' });

    await expect(
      service.createExpressAccount({
        country: 'CA',
        email: 'owner@example.com',
        userId: 'user-123',
      })
    ).resolves.toEqual({ id: 'acct_123' });
    expect(createAccount).toHaveBeenCalledTimes(2);
  });

  describe('Stripe Tax transactions', () => {
    const createFromCalculation = jest.fn();
    const createReversal = jest.fn();

    beforeEach(() => {
      (service as any).client = {
        tax: { transactions: { createFromCalculation, createReversal } },
      };
      createFromCalculation.mockResolvedValue({ id: 'tax_txn_1' });
      createReversal.mockResolvedValue({ id: 'taxtr_1' });
    });

    it('passes an idempotency key when creating a tax transaction, and none otherwise', async () => {
      await service.createTaxTransactionFromCalculation('taxcalc_1', 'ORD-1', 'tax_txn_ORD-1');
      expect(createFromCalculation).toHaveBeenLastCalledWith(
        { calculation: 'taxcalc_1', reference: 'ORD-1' },
        { idempotencyKey: 'tax_txn_ORD-1', timeout: STRIPE_TAX_REQUEST_TIMEOUT_MS }
      );
      await service.createTaxTransactionFromCalculation('taxcalc_1', 'ORD-1');
      expect(createFromCalculation).toHaveBeenLastCalledWith(
        { calculation: 'taxcalc_1', reference: 'ORD-1' },
        { timeout: STRIPE_TAX_REQUEST_TIMEOUT_MS }
      );
    });

    it('creates a partial reversal with a negative flat amount', async () => {
      await service.createTaxReversal({
        originalTransactionId: 'tax_txn_1',
        mode: 'partial',
        flatAmountMinor: 4000,
        reference: 'ORD-1_re_1',
        idempotencyKey: 'tax_reversal_re_1',
        metadata: { orderNumber: 'ORD-1' },
      });
      expect(createReversal).toHaveBeenCalledWith(
        {
          original_transaction: 'tax_txn_1',
          mode: 'partial',
          reference: 'ORD-1_re_1',
          flat_amount: -4000,
          metadata: { orderNumber: 'ORD-1' },
        },
        { idempotencyKey: 'tax_reversal_re_1', timeout: STRIPE_TAX_REQUEST_TIMEOUT_MS }
      );
    });

    it('creates a full reversal without a flat amount', async () => {
      await service.createTaxReversal({
        originalTransactionId: 'tax_txn_1',
        mode: 'full',
        flatAmountMinor: 11300,
        reference: 'ORD-1_re_2',
        idempotencyKey: 'tax_reversal_re_2',
      });
      const [params] = createReversal.mock.calls[0];
      expect(params).toEqual({
        original_transaction: 'tax_txn_1',
        mode: 'full',
        reference: 'ORD-1_re_2',
      });
    });
  });
});
