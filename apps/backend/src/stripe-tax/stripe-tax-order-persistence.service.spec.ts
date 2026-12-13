import {
  allTaxAttributed,
  StripeTaxOrderPersistenceService,
} from './stripe-tax-order-persistence.service';

describe('StripeTaxOrderPersistenceService', () => {
  const hasura = {
    executeMutation: jest.fn(),
    executeQuery: jest.fn(),
  };
  const stripeService = {
    retrieveCheckoutSessionExpanded: jest.fn(),
    listCheckoutSessionLineItems: jest.fn(),
  };
  const paymentsDb = {
    updateTransaction: jest.fn(),
  };
  const taxBuilder = {
    fromMinorUnits: jest.fn((amount: number) => amount / 100),
  };

  const service = new StripeTaxOrderPersistenceService(
    hasura as any,
    stripeService as any,
    paymentsDb as any,
    taxBuilder as any
  );

  const session = {
    id: 'cs_1',
    amount_total: 11500,
    amount_subtotal: 10000,
    total_details: {
      amount_tax: 1500,
      breakdown: { tax: [{ amount: 1500 }] },
    },
    customer_details: {
      address: { state: 'ON', country: 'CA' },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    stripeService.listCheckoutSessionLineItems.mockResolvedValue([]);
  });

  it('skips finalize when order tax is already finalized', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders: [{ id: 'order-1', currency: 'CAD', tax_status: 'finalized' }],
    });

    await service.finalizeFromCheckoutSession('ORD-1', { id: 'cs_1', amount_total: 11500 } as any, 'tx-1');

    expect(hasura.executeMutation).not.toHaveBeenCalled();
    expect(paymentsDb.updateTransaction).not.toHaveBeenCalled();
  });

  it('persists tax snapshot from checkout session totals', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders: [{ id: 'order-1', currency: 'CAD', tax_status: 'estimated', pricing_version: 2 }],
    });

    await service.finalizeFromCheckoutSession('ORD-1', session as any, 'tx-1');

    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('update_orders_by_pk'),
      expect.objectContaining({
        orderId: 'order-1',
        set: expect.objectContaining({
          tax_amount: 15,
          total_amount: 115,
          tax_status: 'finalized',
        }),
      })
    );
    expect(paymentsDb.updateTransaction).toHaveBeenCalledWith('tx-1', {
      amount: 115,
      amount_subtotal: 100,
      amount_tax: 15,
    });
  });

  it('writes item tax into business_net_total for a net-priced order', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders: [
        {
          id: 'order-1',
          currency: 'CAD',
          tax_status: 'estimated',
          pricing_version: 2,
          merchant_items_subtotal: 88,
        },
      ],
    });
    stripeService.listCheckoutSessionLineItems.mockResolvedValue([
      {
        amount_tax: 1305,
        price: {
          product: { metadata: { reference: '11111111-1111-1111-1111-111111111111' } },
        },
      },
      {
        amount_tax: 180,
        price: { product: { metadata: { reference: 'rendasua_commission' } } },
      },
      {
        amount_tax: 15,
        description: 'Service fee',
        price: { product: { metadata: { reference: 'service_fee' } } },
      },
    ]);

    await service.finalizeFromCheckoutSession('ORD-1', session as any, 'tx-1');

    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('FinalizeOrderTax'),
      expect.objectContaining({
        set: expect.objectContaining({
          item_tax_amount: 13.05,
          commission_tax_amount: 1.8,
          service_fee_tax_amount: 0.15,
          business_net_total: 101.05,
          client_charged_total: 115,
        }),
      })
    );
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('SaveOrderItemTax'),
      expect.objectContaining({
        orderId: 'order-1',
        inv: '11111111-1111-1111-1111-111111111111',
        tax: 13.05,
      })
    );
  });

  it('reads more than 10 Checkout lines and attributes every one', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders: [
        { id: 'order-1', currency: 'CAD', tax_status: 'estimated', pricing_version: 2, merchant_items_subtotal: 120 },
      ],
    });
    const inv = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
    const itemLines = Array.from({ length: 12 }, (_, i) => ({
      amount_tax: 100,
      price: { product: { metadata: { reference: inv(i + 1) } } },
    }));
    stripeService.listCheckoutSessionLineItems.mockResolvedValue([
      ...itemLines,
      { amount_tax: 300, price: { product: { metadata: { reference: 'rendasua_commission' } } } },
    ]);

    await service.finalizeFromCheckoutSession(
      'ORD-1',
      { ...session, total_details: { amount_tax: 1500, breakdown: null } } as any,
      'tx-1'
    );

    const set = hasura.executeMutation.mock.calls[0][1].set;
    expect(set.item_tax_amount).toBe(12);
    expect(set.commission_tax_amount).toBe(3);
    expect(set.business_net_total).toBe(132);
    const itemTaxWrites = hasura.executeMutation.mock.calls.filter(([q]) =>
      String(q).includes('SaveOrderItemTax')
    );
    expect(itemTaxWrites).toHaveLength(12);
    expect(itemTaxWrites[11][1]).toEqual(expect.objectContaining({ inv: inv(12), tax: 1 }));
  });

  it('does not credit a split when session tax is not fully attributed to lines', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders: [
        { id: 'order-1', currency: 'CAD', tax_status: 'estimated', pricing_version: 2, merchant_items_subtotal: 88 },
      ],
    });
    stripeService.listCheckoutSessionLineItems.mockResolvedValue([
      { amount_tax: 1000, price: { product: { metadata: { reference: 'inv-1' } } } },
      { amount_tax: 180, price: { product: { metadata: { reference: 'rendasua_commission' } } } },
    ]);

    await service.finalizeFromCheckoutSession('ORD-1', session as any, 'tx-1');

    const set = hasura.executeMutation.mock.calls[0][1].set;
    expect(set.tax_status).toBe('finalized');
    expect(set.item_tax_amount).toBeUndefined();
    expect(set.business_net_total).toBeUndefined();
    expect(
      hasura.executeMutation.mock.calls.some(([q]) => String(q).includes('SaveOrderItemTax'))
    ).toBe(false);
  });

  it('allTaxAttributed rejects unreferenced taxed lines and mismatched totals', () => {
    expect(allTaxAttributed([{ reference: 'inv-1', amount_tax: 100 }], 100)).toBe(true);
    expect(allTaxAttributed([{ reference: null, amount_tax: 100 }], 100)).toBe(false);
    expect(allTaxAttributed([{ reference: null, amount_tax: 0 }, { reference: 'x', amount_tax: 5 }], 5)).toBe(true);
    expect(allTaxAttributed([{ reference: 'inv-1', amount_tax: 90 }], 100)).toBe(false);
    expect(allTaxAttributed([{ reference: 'inv-1', amount_tax: 110 }], 100)).toBe(false);
  });

  it('does not guess a tax split on a legacy order', async () => {
    hasura.executeQuery.mockResolvedValue({
      orders: [
        {
          id: 'order-1',
          currency: 'CAD',
          tax_status: 'estimated',
          pricing_version: 1,
          merchant_items_subtotal: 88,
        },
      ],
    });
    stripeService.listCheckoutSessionLineItems.mockResolvedValue([
      {
        amount_tax: 1318,
        price: { product: { metadata: { reference: 'inv-1' } } },
      },
    ]);

    await service.finalizeFromCheckoutSession('ORD-1', session as any, 'tx-1');

    const set = hasura.executeMutation.mock.calls[0][1].set;
    expect(set.item_tax_amount).toBeUndefined();
    expect(set.business_net_total).toBeUndefined();
  });
});
