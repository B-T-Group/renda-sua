/* eslint-disable @typescript-eslint/no-explicit-any */
import { OrdersService } from './orders.service';
import { OrderOffersService } from './order-offers.service';
import {
  isCashAtDeliveryOrder,
  isLegacyPayAtDeliveryRequest,
  payOnDeliveryItemsAllowed,
} from './cash-at-delivery.util';

describe('unified pay on delivery', () => {
  const base = {
    input: { payment_timing: 'pay_at_delivery' },
    fulfillment: 'delivery',
    rail: 'mobile_money',
    isDiaspora: false,
    payAfterConfirm: false,
  };

  it('maps older client requests only for ordinary Mobile Money deliveries', () => {
    expect(isLegacyPayAtDeliveryRequest(base)).toBe(true);
    expect(isLegacyPayAtDeliveryRequest({ ...base, rail: 'stripe' })).toBe(
      false
    );
    expect(isLegacyPayAtDeliveryRequest({ ...base, isDiaspora: true })).toBe(
      false
    );
    expect(
      isLegacyPayAtDeliveryRequest({ ...base, fulfillment: 'pickup' })
    ).toBe(false);
    expect(
      isLegacyPayAtDeliveryRequest({ ...base, fulfillment: 'shipping' })
    ).toBe(false);
    expect(
      isLegacyPayAtDeliveryRequest({ ...base, payAfterConfirm: true })
    ).toBe(false);
    expect(
      isLegacyPayAtDeliveryRequest({
        ...base,
        input: { payment_timing: 'pay_now' },
      })
    ).toBe(false);
  });

  it('distinguishes stored unified orders from stored legacy orders', () => {
    expect(isCashAtDeliveryOrder({ payment_method: 'cash_at_delivery' })).toBe(
      true
    );
    expect(isCashAtDeliveryOrder({ payment_method: 'pay_on_delivery' })).toBe(
      false
    );
  });

  it('requires every item to allow pay on delivery', () => {
    expect(
      payOnDeliveryItemsAllowed([
        { item: { pay_on_delivery_enabled: true } },
        { item: { pay_on_delivery_enabled: true } },
      ])
    ).toBe(true);
    expect(
      payOnDeliveryItemsAllowed([
        { item: { pay_on_delivery_enabled: true } },
        { item: { pay_on_delivery_enabled: false } },
      ])
    ).toBe(false);
    expect(payOnDeliveryItemsAllowed([{}])).toBe(false);
    expect(payOnDeliveryItemsAllowed([])).toBe(false);
  });

  describe('claiming and accepting', () => {
    const stop = new Error('passed internal-agent check');
    function setup(paymentMethod: string) {
      const service: any = Object.create(OrdersService.prototype);
      const executeMutation = jest.fn();
      Object.assign(service, {
        assertAgentVerifiedForClaim: jest.fn(),
        getAgentStatus: jest.fn().mockResolvedValue('active'),
        getOrderWithItems: jest.fn().mockResolvedValue({
          id: 'order-1',
          current_status: 'ready_for_pickup',
          fulfillment_method: 'delivery',
          payment_timing: 'pay_at_delivery',
          payment_method: paymentMethod,
          verified_agent_delivery: false,
        }),
        assertClaimableFulfillment: jest.fn(),
        agentCashLedgerService: undefined,
        ownClaimDedicatedAssignment: jest.fn().mockRejectedValue(stop),
        resolveOrderHoldAmount: jest.fn().mockRejectedValue(stop),
        hasuraSystemService: { executeMutation },
      });
      return { service, executeMutation };
    }

    it.each(['claim', 'offer_accept'] as const)(
      'rejects an external agent on %s',
      async (fundsCheckSource) => {
        const { service, executeMutation } = setup('cash_at_delivery');
        await expect(
          service.claimOrderForAgent({
            orderId: 'order-1',
            user: {},
            agent: { id: 'external', is_verified: true, is_internal: false },
            fundsCheckSource,
          })
        ).rejects.toThrow('This order requires an internal agent.');
        expect(executeMutation).not.toHaveBeenCalled();
      }
    );

    it.each([
      { paymentMethod: 'cash_at_delivery', internal: true },
      { paymentMethod: 'pay_on_delivery', internal: false },
      { paymentMethod: 'online', internal: false },
    ])(
      'lets the claim continue for $paymentMethod (internal: $internal)',
      async ({ paymentMethod, internal }) => {
        const { service } = setup(paymentMethod);
        await expect(
          service.claimOrderForAgent({
            orderId: 'order-1',
            user: {},
            agent: { id: 'agent', is_verified: true, is_internal: internal },
            fundsCheckSource: 'claim',
          })
        ).rejects.toBe(stop);
      }
    );
  });

  it('filters existing offers and offer details for external agents', async () => {
    const executeQuery = jest.fn().mockResolvedValue({ order_offers: [] });
    const service: any = Object.create(OrderOffersService.prototype);
    Object.assign(service, { hasuraSystemService: { executeQuery } });

    await service.getActiveOfferForAgent('order-1', 'agent-1');
    await service.getOfferDetailsForAgent('order-1', 'agent-1');
    await service.getPendingOfferForAgent('agent-1');

    expect(executeQuery).toHaveBeenCalledTimes(3);
    for (const [query] of executeQuery.mock.calls) {
      expect(query).toContain('agent: { is_internal: { _eq: true } }');
      expect(query).toContain('payment_method: { _neq: "cash_at_delivery" }');
      expect(query).toContain('payment_method: { _is_null: true }');
    }
  });
});
