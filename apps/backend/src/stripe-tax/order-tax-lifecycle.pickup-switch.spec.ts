import { OrderTaxLifecycleService } from './order-tax-lifecycle.service';

jest.mock('../common/utils/money-alert.util', () => ({
  reportMoneyAnomaly: jest.fn(),
}));
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';

const builder = {
  fromMinorUnits: (m: number, c: string) =>
    ['XAF', 'XOF'].includes(c.toUpperCase()) ? m : m / 100,
  toMinorUnits: (a: number, c: string) =>
    ['XAF', 'XOF'].includes(c.toUpperCase()) ? Math.round(a) : Math.round(a * 100),
};

/**
 * Pickup switch (order-type commissions): the lower commission and its tax go back to the client
 * and the same amount is reversed on the Stripe tax transaction.
 */
describe('OrderTaxLifecycleService pickup switch', () => {
  let repo: Record<string, jest.Mock>;
  let stripe: Record<string, jest.Mock>;
  let paymentsDb: Record<string, jest.Mock>;
  let service: OrderTaxLifecycleService;

  // CAD order: 1.36 commission at 12 % -> 0.64 at 6 % (0.72 back) and tax 0.20 -> 0.09 (0.11 back).
  const snap = (over: Record<string, unknown> = {}) => ({
    id: 's-1',
    status: 'finalized',
    currency: 'CAD',
    stripe_tax_calculation_id: 'taxcalc_1',
    stripe_tax_transaction_id: 'tax_txn_1',
    total_including_tax: 30.5,
    estimated_tax_amount: 3.5,
    pre_tax_amount: 27,
    captured_total_including_tax: 30.5,
    pickup_switch_adjustment_minor: null,
    pickup_switch_tax_adjustment_minor: null,
    ...over,
  });
  const ctx = (snapshot: Record<string, unknown> | null, tax_status = 'finalized') => ({
    order: { id: 'o-1', currency: 'CAD', tax_status },
    snapshot,
  });
  const args = { orderNumber: 'ORD-1', commissionRefund: 0.72, taxRefund: 0.11 };

  beforeEach(() => {
    (reportMoneyAnomaly as jest.Mock).mockClear();
    repo = {
      getContextByOrderNumber: jest.fn(),
      recordPickupSwitchAdjustment: jest.fn().mockResolvedValue(true),
      reapplyPickupSwitchToEstimate: jest.fn().mockResolvedValue(undefined),
      getReversalState: jest
        .fn()
        .mockResolvedValue({ alreadyReversed: false, reversedMinor: 0, refundIds: [] }),
      insertReversal: jest.fn().mockResolvedValue(undefined),
      upsertEstimate: jest.fn().mockResolvedValue(undefined),
      markFinalized: jest.fn().mockResolvedValue({ snapshotsUpdated: 1, ordersUpdated: 1 }),
      fillFinalizedGaps: jest.fn().mockResolvedValue({ filled: 1 }),
    };
    stripe = {
      createTaxReversal: jest.fn().mockResolvedValue({ id: 'taxtr_1' }),
      createTaxTransactionFromCalculation: jest.fn().mockResolvedValue({ id: 'tax_txn_1' }),
      retrieveTaxCalculation: jest.fn().mockResolvedValue({
        id: 'taxcalc_1',
        amount_total: 3050,
        tax_amount_exclusive: 350,
        tax_breakdown: [],
        customer_details: null,
      }),
      retrievePaymentIntent: jest.fn(),
    };
    paymentsDb = { getTransactionByEntityId: jest.fn(), listRefundsForOrder: jest.fn().mockResolvedValue([]) };
    service = new OrderTaxLifecycleService(
      repo as never,
      stripe as never,
      builder as never,
      paymentsDb as never
    );
  });

  it('finalized: records the adjustment and reverses 0.83 CAD (commission + tax) as a partial flat amount', async () => {
    repo.getContextByOrderNumber
      .mockResolvedValueOnce(ctx(snap()))
      .mockResolvedValueOnce(
        ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 }))
      );
    await expect(service.recordPickupSwitchTaxAdjustment(args)).resolves.toBe('reversed');

    expect(repo.recordPickupSwitchAdjustment).toHaveBeenCalledWith({
      orderId: 'o-1',
      adjustmentMinor: 83,
      taxAdjustmentMinor: 11,
      taxMajor: 0.11,
      commissionMajor: 0.72,
    });
    expect(stripe.createTaxReversal).toHaveBeenCalledWith({
      originalTransactionId: 'tax_txn_1',
      mode: 'partial',
      flatAmountMinor: 83,
      reference: 'pickup-switch-o-1',
      idempotencyKey: 'tax_reversal_pickup-switch-o-1_83',
      metadata: { orderNumber: 'ORD-1', source: 'pickup_switch' },
    });
    expect(repo.insertReversal).toHaveBeenCalledWith({
      snapshotId: 's-1',
      orderId: 'o-1',
      stripeRefundId: 'pickup-switch-o-1',
      stripeTaxReversalId: 'taxtr_1',
      reference: 'pickup-switch-o-1',
      mode: 'partial',
      amountMinor: 83,
      currency: 'CAD',
    });
    expect(reportMoneyAnomaly).not.toHaveBeenCalled();
  });

  it('never reverses the whole transaction, even if the adjustment equals its total', async () => {
    const adj = snap({
      total_including_tax: 0.83,
      pickup_switch_adjustment_minor: 83,
      pickup_switch_tax_adjustment_minor: 11,
    });
    repo.getContextByOrderNumber.mockResolvedValue(ctx(adj));
    await service.recordPickupSwitchTaxAdjustment(args);
    expect(stripe.createTaxReversal).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'partial', flatAmountMinor: 83 })
    );
  });

  it('is capped by what earlier reversals left on the transaction', async () => {
    repo.getContextByOrderNumber.mockResolvedValue(
      ctx(snap({ total_including_tax: 1, pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 }))
    );
    repo.getReversalState.mockResolvedValue({ alreadyReversed: false, reversedMinor: 40, refundIds: ['re_1'] });
    await service.reversePickupSwitch('ORD-1');
    expect(stripe.createTaxReversal).toHaveBeenCalledWith(expect.objectContaining({ flatAmountMinor: 60 }));
  });

  it('retry after a recorded reversal does not reverse twice', async () => {
    repo.getContextByOrderNumber.mockResolvedValue(
      ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 }))
    );
    repo.getReversalState.mockResolvedValue({
      alreadyReversed: true,
      reversedMinor: 83,
      refundIds: ['pickup-switch-o-1'],
    });
    await expect(service.recordPickupSwitchTaxAdjustment(args)).resolves.toBe('already_reversed');
    expect(repo.recordPickupSwitchAdjustment).not.toHaveBeenCalled();
    expect(stripe.createTaxReversal).not.toHaveBeenCalled();
    expect(repo.getReversalState).toHaveBeenCalledWith('s-1', 'pickup-switch-o-1');
  });

  it('estimated snapshot: records the adjustment, creates no reversal yet', async () => {
    repo.getContextByOrderNumber
      .mockResolvedValueOnce(ctx(snap({ status: 'estimated', stripe_tax_transaction_id: null, captured_total_including_tax: null }), 'estimated'))
      .mockResolvedValueOnce(
        ctx(
          snap({
            status: 'estimated',
            stripe_tax_transaction_id: null,
            captured_total_including_tax: null,
            pickup_switch_adjustment_minor: 83,
            pickup_switch_tax_adjustment_minor: 11,
          }),
          'estimated'
        )
      );
    await expect(service.recordPickupSwitchTaxAdjustment(args)).resolves.toBe('deferred');
    expect(repo.recordPickupSwitchAdjustment).toHaveBeenCalledTimes(1);
    expect(stripe.createTaxReversal).not.toHaveBeenCalled();
  });

  it('no Stripe Tax snapshot (Mobile Money, wallet): nothing to report', async () => {
    repo.getContextByOrderNumber.mockResolvedValue(ctx(null, 'none'));
    await expect(service.recordPickupSwitchTaxAdjustment(args)).resolves.toBe('skipped');
    expect(repo.recordPickupSwitchAdjustment).not.toHaveBeenCalled();
    expect(stripe.createTaxReversal).not.toHaveBeenCalled();
  });

  it('a Stripe failure is reported to Sentry and returned as failed, never thrown', async () => {
    repo.getContextByOrderNumber.mockResolvedValue(
      ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 }))
    );
    stripe.createTaxReversal.mockRejectedValue(new Error('stripe is down'));
    await expect(service.recordPickupSwitchTaxAdjustment(args)).resolves.toBe('failed');
    expect(repo.insertReversal).not.toHaveBeenCalled();
    expect(reportMoneyAnomaly).toHaveBeenCalledWith(
      expect.anything(),
      'pickup_switch_tax_reversal_failed',
      expect.stringContaining('stripe is down'),
      { orderNumber: 'ORD-1' }
    );
  });

  describe('finalization after the switch', () => {
    const pi = { id: 'pi_1', status: 'succeeded', amount_received: 3050, metadata: { stripe_tax_calculation_id: 'taxcalc_1' } };
    const pending = snap({
      status: 'estimated',
      stripe_tax_transaction_id: null,
      captured_total_including_tax: null,
      pickup_switch_adjustment_minor: 83,
      pickup_switch_tax_adjustment_minor: 11,
    });

    it('creates the tax transaction, finalizes net of the switch, then reverses the difference', async () => {
      repo.getContextByOrderNumber
        .mockResolvedValueOnce(ctx(pending, 'estimated'))
        .mockResolvedValue(
          ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11, captured_total_including_tax: 29.67 }))
        );
      await expect(
        service.finalizeAfterCapture({ orderNumber: 'ORD-1', paymentIntent: pi })
      ).resolves.toBe('finalized');
      expect(repo.markFinalized).toHaveBeenCalledWith(
        expect.objectContaining({ taxTransactionId: 'tax_txn_1', capturedTotalIncludingTax: 29.67 })
      );
      expect(stripe.createTaxReversal).toHaveBeenCalledWith(
        expect.objectContaining({
          originalTransactionId: 'tax_txn_1',
          mode: 'partial',
          flatAmountMinor: 83,
          reference: 'pickup-switch-o-1',
        })
      );
    });

    it('re-applies the adjustment when a new calculation overwrites the estimate', async () => {
      repo.getContextByOrderNumber
        .mockResolvedValueOnce(ctx({ ...pending, stripe_tax_calculation_id: 'taxcalc_old' }, 'estimated'))
        .mockResolvedValue(ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 })));
      await service.finalizeAfterCapture({ orderNumber: 'ORD-1', paymentIntent: pi });
      expect(repo.upsertEstimate).toHaveBeenCalled();
      expect(repo.reapplyPickupSwitchToEstimate).toHaveBeenCalledWith({
        orderId: 'o-1',
        taxMajor: 0.11,
        commissionMajor: 0.72,
      });
    });

    it('an order without a switch finalizes with no extra reversal call', async () => {
      repo.getContextByOrderNumber.mockResolvedValue(ctx(snap({ status: 'estimated', stripe_tax_transaction_id: null, captured_total_including_tax: null }), 'estimated'));
      await service.finalizeAfterCapture({ orderNumber: 'ORD-1', paymentIntent: pi });
      expect(repo.markFinalized).toHaveBeenCalledWith(
        expect.objectContaining({ capturedTotalIncludingTax: 30.5 })
      );
      expect(stripe.createTaxReversal).not.toHaveBeenCalled();
    });
  });

  describe('reconcile', () => {
    it('catches up a recorded adjustment whose reversal failed earlier (real run)', async () => {
      repo.getContextByOrderNumber.mockResolvedValue(
        ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 }))
      );
      paymentsDb.getTransactionByEntityId.mockResolvedValue({ status: 'success', stripe_payment_intent_id: 'pi_1' });
      const item = await service.reconcileOrder('ORD-1', { dryRun: false });
      expect(item.reversals).toBe(1);
      expect(stripe.createTaxReversal).toHaveBeenCalledTimes(1);
    });

    it('dry run only counts it', async () => {
      repo.getContextByOrderNumber.mockResolvedValue(
        ctx(snap({ pickup_switch_adjustment_minor: 83, pickup_switch_tax_adjustment_minor: 11 }))
      );
      paymentsDb.getTransactionByEntityId.mockResolvedValue({ status: 'success', stripe_payment_intent_id: 'pi_1' });
      const item = await service.reconcileOrder('ORD-1', { dryRun: true });
      expect(item.reversals).toBe(1);
      expect(stripe.createTaxReversal).not.toHaveBeenCalled();
    });
  });
});
