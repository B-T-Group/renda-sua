import { OrdersService } from './orders.service';

/**
 * Agent order detail (GET /orders/:id) strips total_amount and never selected the
 * cash-at-delivery columns, so the agent app showed "Pay the merchant 0" and never
 * saw that the merchant cash payment was already confirmed.
 */
describe('Agent view of Cash at Delivery orders', () => {
  function makeService() {
    const service = Object.create(OrdersService.prototype) as OrdersService;
    Object.assign(service as any, {
      logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
      commissionsService: {
        calculateAgentEarningsSync: jest.fn().mockReturnValue({ totalEarnings: 400 }),
      },
      depositCalculationService: {
        isDepositCollected: jest.fn().mockReturnValue(false),
        remainderPaymentAmount: jest.fn().mockReturnValue(0),
      },
    });
    return service;
  }

  const cashOrder = {
    id: 'f465bf4d-752d-4bb9-9282-9a96fc162fa5',
    payment_method: 'cash_at_delivery',
    currency: 'XAF',
    current_status: 'assigned_to_agent',
    subtotal: 5350,
    total_amount: 5950,
    base_delivery_fee: 500,
    per_km_delivery_fee: 0,
    business_net_total: 5000,
    merchant_items_subtotal: 5000,
    item_tax_amount: 0,
    commission_amount: 350,
    merchant_cash_amount: 5000,
    merchant_cash_paid_at: '2027-01-01T03:10:16.556Z',
    merchant_cash_received_at: null,
    order_items: [],
  };

  it('gives the agent the merchant cash amount and the confirmation timestamp', () => {
    const out = makeService().transformOrderForAgentSync(cashOrder, true, {}, 0);
    expect(out.merchant_cash_amount).toBe(5000);
    expect(out.merchant_cash_paid_at).toBe('2027-01-01T03:10:16.556Z');
    expect(out.client_cash_to_collect).toBe(5950);
    expect(out.total_amount).toBeUndefined();
  });

  it('falls back to business_net_total when the snapshot is missing', () => {
    const out = makeService().transformOrderForAgentSync(
      { ...cashOrder, merchant_cash_amount: null },
      true,
      {},
      0
    );
    expect(out.merchant_cash_amount).toBe(5000);
  });

  it('includes item tax in the merchant cash amount when there is no snapshot', () => {
    const out = makeService().transformOrderForAgentSync(
      {
        ...cashOrder,
        merchant_cash_amount: null,
        business_net_total: null,
        merchant_items_subtotal: 5000,
        item_tax_amount: 250,
      },
      true,
      {},
      0
    );
    expect(out.merchant_cash_amount).toBe(5250);
  });

  it('does not add cash fields to non-cash orders', () => {
    const out = makeService().transformOrderForAgentSync(
      { ...cashOrder, payment_method: 'mobile_money' },
      true,
      {},
      0
    );
    expect(out.merchant_cash_amount).toBe(5000); // untouched passthrough, no computed field
    expect(out.client_cash_to_collect).toBeUndefined();
  });

  it('selects the cash-at-delivery columns in the agent order detail query', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, 'orders.service.ts'), 'utf8');
    const start = src.indexOf('const query = isAgent');
    const end = src.indexOf('\n      : `', start);
    const agentQuery = src.slice(start, end);
    for (const field of [
      'merchant_cash_amount',
      'merchant_cash_paid_at',
      'merchant_cash_received_at',
      'business_net_total',
    ]) {
      expect(agentQuery).toContain(field);
    }
  });
});
