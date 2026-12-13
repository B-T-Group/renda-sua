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

  it('sends a Canada delivery fee as an untaxed shipping option, in cents', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'cs_ca' });
    (service as any).client = { checkout: { sessions: { create } } };

    await service.createCheckoutSession({
      amount: 20,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-ca-1',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      deliveryFee: 0.7,
      taxLineItems: [
        { name: 'Widget', unitAmount: 2000, quantity: 1, taxCode: 'txcd_99999999' },
      ],
    });

    const params = create.mock.calls[0][0];
    expect(params.automatic_tax).toEqual({ enabled: true });
    expect(params.shipping_options).toEqual([
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          fixed_amount: { amount: 70, currency: 'cad' },
          display_name: 'Delivery',
          tax_behavior: 'exclusive',
          tax_code: 'txcd_00000000',
        },
      },
    ]);
    expect(params.line_items).toEqual([
      expect.objectContaining({
        price_data: expect.objectContaining({
          product_data: expect.objectContaining({ tax_code: 'txcd_99999999' }),
        }),
      }),
    ]);
    expect(JSON.stringify(params)).not.toContain('txcd_92010001');
    expect(create).toHaveBeenCalledWith(params, { idempotencyKey: 'checkout_ord-ca-1' });
  });

  it('keeps an XAF delivery fee in francs and still untaxed', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'cs_xaf' });
    (service as any).client = { checkout: { sessions: { create } } };

    await service.createCheckoutSession({
      amount: 5000,
      currency: 'XAF',
      description: 'Order',
      reference: 'ord-cm-1',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      deliveryFee: 1500,
      taxLineItems: [
        { name: 'Plat', unitAmount: 3500, quantity: 1, taxCode: 'txcd_99999999' },
      ],
    });

    const shipping = create.mock.calls[0][0].shipping_options[0];
    expect(shipping.shipping_rate_data.fixed_amount).toEqual({
      amount: 1500,
      currency: 'xaf',
    });
    expect(shipping.shipping_rate_data.tax_code).toBe('txcd_00000000');
  });

  it('takes an outside-tax discount off untaxed delivery before taxing items', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'cs_disc' });
    const coupons = jest.fn();
    (service as any).client = { checkout: { sessions: { create } }, coupons: { create: coupons } };

    await service.createCheckoutSession({
      amount: 22.99,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-disc',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      deliveryFee: 5,
      outsideTaxDiscount: 0.6,
      taxLineItems: [
        { name: 'Burger', unitAmount: 880, quantity: 2, taxCode: 'txcd_99999999', reference: 'inv-1' },
      ],
    });

    const params = create.mock.calls[0][0];
    expect(params.shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(440);
    expect(params.line_items[0].price_data.unit_amount).toBe(880);
    expect(params.discounts).toBeUndefined();
    expect(coupons).not.toHaveBeenCalled();
  });

  it('coupons the outside-tax discount that delivery cannot absorb', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'cs_coupon' });
    const coupons = jest.fn().mockResolvedValue({ id: 'coup_1' });
    (service as any).client = { checkout: { sessions: { create } }, coupons: { create: coupons } };

    await service.createCheckoutSession({
      amount: 90,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-pickup',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      deliveryFee: 0,
      outsideTaxDiscount: 10,
      taxLineItems: [
        { name: 'Burger', unitAmount: 10000, quantity: 1, taxCode: 'txcd_99999999', reference: 'inv-1' },
      ],
    });

    expect(coupons).toHaveBeenCalledWith(
      expect.objectContaining({ amount_off: 1000, currency: 'cad', duration: 'once' }),
      { idempotencyKey: 'coupon_ord-pickup_cad_1000' }
    );
    expect(create.mock.calls[0][0].discounts).toEqual([{ coupon: 'coup_1' }]);
    expect(create.mock.calls[0][0].shipping_options).toBeUndefined();
  });

  it('keys the coupon by amount so a rebuilt session with another discount does not collide', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'cs_split' });
    const coupons = jest.fn().mockResolvedValue({ id: 'coup_2' });
    (service as any).client = { checkout: { sessions: { create } }, coupons: { create: coupons } };
    const base = {
      amount: 90,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-retry',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      taxLineItems: [
        { name: 'Burger', unitAmount: 10000, quantity: 1, taxCode: 'txcd_99999999', reference: 'inv-1' },
      ],
    };

    // Delivery 3 absorbs first, coupon gets the remaining 7.
    await service.createCheckoutSession({ ...base, deliveryFee: 3, outsideTaxDiscount: 10 });
    await service.createCheckoutSession({ ...base, deliveryFee: 0, outsideTaxDiscount: 10 });

    expect(create.mock.calls[0][0].shipping_options).toBeUndefined();
    expect(coupons.mock.calls[0][0]).toEqual(expect.objectContaining({ amount_off: 700 }));
    expect(coupons.mock.calls[0][1]).toEqual({ idempotencyKey: 'coupon_ord-retry_cad_700' });
    expect(coupons.mock.calls[1][1]).toEqual({ idempotencyKey: 'coupon_ord-retry_cad_1000' });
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

  describe('hosted Checkout tax address', () => {
    const base = {
      amount: 22.99,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-addr',
      customerEmail: 'buyer@example.com',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      metadata: { accountId: 'acct-1' },
      shippingName: 'Ada Buyer',
      customerAddress: {
        line1: '1 Rue Sainte-Catherine',
        city: 'Montréal',
        state: 'QC',
        postal_code: 'H2X 1K4',
        country: 'CA',
      },
      taxLineItems: [
        { name: 'Shirt', unitAmount: 2000, quantity: 1, taxCode: 'txcd_99999999', reference: 'inv-1' },
      ],
    };

    function stub(existing: any[] = []) {
      const create = jest.fn().mockResolvedValue({ id: 'cs_addr' });
      const customers = {
        list: jest.fn().mockResolvedValue({ data: existing }),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({ id: 'cus_new' }),
      };
      (service as any).client = { checkout: { sessions: { create } }, customers };
      return { create, customers };
    }

    it('gives Checkout the tax address through a Customer, never payment_intent_data.shipping', async () => {
      const { create, customers } = stub();

      await service.createCheckoutSession(base as any);

      const params = create.mock.calls[0][0];
      expect(params.automatic_tax).toEqual({ enabled: true });
      expect(params.payment_intent_data.shipping).toBeUndefined();
      expect(params.customer).toBe('cus_new');
      expect(params.customer_email).toBeUndefined();
      expect(customers.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'buyer@example.com',
          metadata: { rendasua_account_id: 'acct-1' },
          shipping: expect.objectContaining({
            name: 'Ada Buyer',
            address: expect.objectContaining({ city: 'Montréal', state: 'QC', country: 'CA' }),
          }),
        }),
        { idempotencyKey: 'customer_ord-addr' }
      );
    });

    it('reuses the buyer Customer and refreshes its shipping address', async () => {
      const { create, customers } = stub([
        { id: 'cus_other', metadata: { rendasua_account_id: 'acct-9' } },
        { id: 'cus_mine', metadata: { rendasua_account_id: 'acct-1' } },
      ]);

      await service.createCheckoutSession(base as any);

      expect(customers.create).not.toHaveBeenCalled();
      expect(customers.update).toHaveBeenCalledWith(
        'cus_mine',
        expect.objectContaining({
          shipping: expect.objectContaining({
            address: expect.objectContaining({ postal_code: 'H2X 1K4' }),
          }),
        })
      );
      expect(create.mock.calls[0][0].customer).toBe('cus_mine');
    });

    it('keeps the delivery shipping option, line items and coupon with the customer', async () => {
      const { create } = stub();
      (service as any).client.coupons = { create: jest.fn().mockResolvedValue({ id: 'coup_a' }) };

      await service.createCheckoutSession({ ...base, deliveryFee: 3, outsideTaxDiscount: 5 } as any);

      const params = create.mock.calls[0][0];
      expect(params.line_items[0].price_data.unit_amount).toBe(2000);
      expect(params.shipping_options).toBeUndefined();
      expect(params.discounts).toEqual([{ coupon: 'coup_a' }]);
      expect(params.customer).toBe('cus_new');
    });
  });

  it('omits shipping when the delivery fee is zero, negative, or under one cent', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'cs_free' });
    (service as any).client = { checkout: { sessions: { create } } };
    const base = {
      amount: 20,
      currency: 'CAD',
      description: 'Order',
      reference: 'ord-free',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
      automaticTax: true,
      taxLineItems: [
        { name: 'Widget', unitAmount: 2000, quantity: 1, taxCode: 'txcd_99999999' },
      ],
    };

    for (const deliveryFee of [0, -2, 0.004]) {
      await service.createCheckoutSession({ ...base, deliveryFee });
    }

    expect(create).toHaveBeenCalledTimes(3);
    for (const [params] of create.mock.calls) {
      expect(params.shipping_options).toBeUndefined();
      expect(params.automatic_tax).toEqual({ enabled: true });
    }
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
