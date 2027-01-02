import { describe, expect, it } from 'vitest';
import {
  clientJourneyActiveIndex,
  clientJourneyMessage,
  clientJourneySteps,
  isClientJourneyPickup,
  orderProgressSteps,
  orderToPhaseInput,
  resolveOrderPhase,
  type OrderPhaseSource,
} from './orderPhase';

describe('clientJourneySteps', () => {
  it('drops on the way and ends at picked up for store pickup', () => {
    expect(isClientJourneyPickup({ fulfillmentMethod: 'pickup' })).toBe(true);
    expect(isClientJourneyPickup({ paymentTiming: 'pay_at_pickup' })).toBe(true);
    expect(clientJourneySteps(true)).toEqual([
      'placed',
      'confirmed',
      'preparing',
      'picked_up',
    ]);
  });

  it('keeps the delivery path for delivery and shipping', () => {
    expect(isClientJourneyPickup({ fulfillmentMethod: 'delivery' })).toBe(false);
    expect(clientJourneySteps(false)).toEqual([
      'placed',
      'confirmed',
      'preparing',
      'on_the_way',
      'delivered',
    ]);
  });

  it('fills the last pickup step when the order is done', () => {
    expect(clientJourneyActiveIndex('done', 4)).toBe(3);
    expect(clientJourneyActiveIndex('ready', 4)).toBe(2);
    expect(clientJourneyMessage('done', true).key).toBe(
      'client.journey.messagePickedUp'
    );
    expect(clientJourneyMessage('ready', true).key).toBe(
      'client.journey.messageReadyPickup'
    );
    expect(clientJourneyMessage('done', false).key).toBe(
      'client.journey.messageDelivered'
    );
  });
});

describe('orderProgressSteps', () => {
  it('uses a short carrier shipping path', () => {
    expect(orderProgressSteps('shipping')).toEqual([
      'pending',
      'confirmed',
      'shipped',
      'complete',
    ]);
  });
});

describe('resolveOrderPhase shipping', () => {
  it('asks the merchant to mark confirmed shipping orders as shipped', () => {
    const info = resolveOrderPhase(
      { status: 'confirmed', fulfillmentMethod: 'shipping' },
      'business'
    );
    expect(info.phase).toBe('prepare');
    expect(info.primaryActionId).toBe('mark_shipped');
  });

  it('asks the client to confirm receipt after ship', () => {
    const info = resolveOrderPhase(
      { status: 'shipped', fulfillmentMethod: 'shipping' },
      'client'
    );
    expect(info.phase).toBe('in_delivery');
    expect(info.primaryActionId).toBe('confirm_receipt');
    expect(info.hubGroup).toBe('action_needed');
  });

  it('treats awaiting_shipment like confirmed', () => {
    const info = resolveOrderPhase(
      { status: 'awaiting_shipment', fulfillmentMethod: 'shipping' },
      'business'
    );
    expect(info.phase).toBe('prepare');
    expect(info.primaryActionId).toBe('mark_shipped');
  });

  it('hides agent claim actions for shipping orders', () => {
    const info = resolveOrderPhase(
      { status: 'confirmed', fulfillmentMethod: 'shipping' },
      'agent'
    );
    expect(info.primaryActionId).toBe('none');
  });
});

describe('resolveOrderPhase client hub groups', () => {
  it('puts delivered in Past: confirm-receipt does not accept it, so there is nothing to do', () => {
    const delivered = resolveOrderPhase(
      { status: 'delivered', fulfillmentMethod: 'delivery' },
      'client'
    );
    expect(delivered.hubGroup).toBe('past');
    expect(delivered.primaryActionId).toBe('none');
    expect(
      resolveOrderPhase(
        { status: 'complete', fulfillmentMethod: 'delivery' },
        'client'
      ).hubGroup
    ).toBe('past');
  });

  it('puts confirm-receipt deliveries in Action', () => {
    expect(
      resolveOrderPhase(
        { status: 'awaiting_client_confirmation', fulfillmentMethod: 'delivery' },
        'client'
      ).hubGroup
    ).toBe('action_needed');
    expect(
      resolveOrderPhase(
        { status: 'out_for_delivery', fulfillmentMethod: 'delivery' },
        'client'
      ).hubGroup
    ).toBe('action_needed');
  });
});

describe('resolveOrderPhase client confirm delivery', () => {
  it('asks the client to confirm receipt instead of sending a PIN', () => {
    const info = resolveOrderPhase(
      { status: 'awaiting_client_confirmation', fulfillmentMethod: 'delivery' },
      'client'
    );
    expect(info.primaryActionId).toBe('confirm_receipt');
  });

  it('lets business generate overwrite while awaiting client confirmation', () => {
    expect(
      resolveOrderPhase(
        { status: 'awaiting_client_confirmation', fulfillmentMethod: 'delivery' },
        'business'
      ).primaryActionId
    ).toBe('generate_overwrite');
  });

  it('uses mark-delivered next-step copy unless GET usesLegacyPin', () => {
    expect(
      resolveOrderPhase(
        { status: 'out_for_delivery', fulfillmentMethod: 'delivery' },
        'agent'
      ).nextStepKey
    ).toBe('orders.nextStep.ofdAgentMark');
    expect(
      resolveOrderPhase(
        {
          status: 'out_for_delivery',
          fulfillmentMethod: 'delivery',
          usesLegacyPin: true,
        },
        'agent'
      ).nextStepKey
    ).toBe('orders.nextStep.ofdAgent');
  });

  it('never offers Send PIN, even for mid-flight PIN orders', () => {
    expect(
      resolveOrderPhase(
        { status: 'out_for_delivery', fulfillmentMethod: 'delivery' },
        'client'
      ).primaryActionId
    ).toBe('confirm_receipt');
    expect(
      resolveOrderPhase(
        {
          status: 'out_for_delivery',
          fulfillmentMethod: 'delivery',
          usesLegacyPin: true,
        },
        'client'
      ).primaryActionId
    ).toBe('none');
  });
});

describe('pay after agent assigned and complete delivery', () => {
  it('asks the client to pay after an agent is assigned and unpaid', () => {
    const info = resolveOrderPhase(
      {
        status: 'assigned_to_agent',
        fulfillmentMethod: 'delivery',
        payAfterAgentAssigned: true,
        paymentStatus: 'pending',
      },
      'client'
    );
    expect(info.primaryActionId).toBe('pay');
  });

  it('blocks agent pickup until the pay-after-assignment payment succeeds', () => {
    expect(
      resolveOrderPhase(
        {
          status: 'assigned_to_agent',
          fulfillmentMethod: 'delivery',
          payAfterAgentAssigned: true,
          paymentStatus: 'pending',
        },
        'agent'
      ).primaryActionId
    ).toBe('none');
    expect(
      resolveOrderPhase(
        {
          status: 'assigned_to_agent',
          fulfillmentMethod: 'delivery',
          payAfterAgentAssigned: true,
          paymentStatus: 'paid',
        },
        'agent'
      ).primaryActionId
    ).toBe('pick_up');
  });

  it('asks the agent to complete delivery once the order is out for delivery', () => {
    expect(
      resolveOrderPhase(
        { status: 'out_for_delivery', fulfillmentMethod: 'delivery' },
        'agent'
      ).primaryActionId
    ).toBe('complete_delivery');
  });
});

describe('resolveOrderPhase pickup ready', () => {
  it('asks pay-at-pickup clients to complete in the app when ready', () => {
    const info = resolveOrderPhase(
      {
        status: 'ready_for_pickup',
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_at_pickup',
      },
      'client'
    );
    expect(info.nextStepKey).toBe(
      'orders.nextStep.readyPickupPayAtPickupClient'
    );
    expect(info.primaryActionId).toBe('complete');
  });

  it('tells the store to wait for the client to complete at pickup', () => {
    const info = resolveOrderPhase(
      {
        status: 'ready_for_pickup',
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_at_pickup',
        paymentStatus: 'pending',
      },
      'business'
    );
    expect(info.nextStepKey).toBe(
      'orders.nextStep.readyPickupWaitClientPayBusiness'
    );
    expect(info.primaryActionId).toBe('none');
  });

  it('keeps the store waiting after a failed pay-at-pickup attempt', () => {
    const info = resolveOrderPhase(
      {
        status: 'ready_for_pickup',
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_at_pickup',
        paymentStatus: 'failed',
      },
      'business'
    );
    expect(info.primaryActionId).toBe('none');
  });

  it('uses generic complete copy for prepaid non-cooked pickup', () => {
    const info = resolveOrderPhase(
      {
        status: 'ready_for_pickup',
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_now',
        paymentStatus: 'authorized',
      },
      'client'
    );
    expect(info.nextStepKey).toBe(
      'orders.nextStep.readyPickupCompleteOrderClient'
    );
  });

  it('uses food complete copy for cooked-food pickup when ready', () => {
    const info = resolveOrderPhase(
      {
        status: 'ready_for_pickup',
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_now',
        paymentStatus: 'authorized',
        isCookedFoodPickup: true,
      },
      'client'
    );
    expect(info.nextStepKey).toBe('orders.nextStep.readyPickupCompleteClient');
  });

  it('uses complete (not PIN) for cooked-food pickup when ready', () => {
    const info = resolveOrderPhase(
      {
        status: 'ready_for_pickup',
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_now',
        paymentStatus: 'paid',
        isCookedFoodPickup: true,
      },
      'client'
    );
    expect(info.primaryActionId).toBe('complete');
  });

  it('hides mark ready while waiting for cooked-food payment', () => {
    const info = resolveOrderPhase(
      {
        status: 'confirmed',
        fulfillmentMethod: 'pickup',
        isCookedFoodPickup: true,
        payAfterMerchantConfirm: true,
        paymentStatus: 'pending',
      },
      'business'
    );
    expect(info.primaryActionId).toBe('none');
    expect(info.nextStepKey).toBe('orders.nextStep.cookedFoodWaitPaymentBusiness');
  });

  it('infers cooked-food pickup from line flags when the order flag is missing', () => {
    const input = orderToPhaseInput({
      fulfillment_method: 'pickup',
      fulfillment_timing: 'asap',
      current_status: 'confirmed',
      pay_after_merchant_confirm: true,
      payment_status: 'pending',
      order_items: [{ is_cooked_food: true } as never],
    });
    expect(input.isCookedFoodPickup).toBe(true);
    expect(resolveOrderPhase(input, 'client').primaryActionId).toBe('pay');
  });

  it('does not infer cooked-food pickup for delivery', () => {
    const input = orderToPhaseInput({
      fulfillment_method: 'delivery',
      fulfillment_timing: 'asap',
      current_status: 'confirmed',
      order_items: [{ is_cooked_food: true } as never],
    });
    expect(input.isCookedFoodPickup).toBe(false);
  });
});

describe('eat-in next steps', () => {
  const src = (o: Record<string, unknown>) => o as OrderPhaseSource;
  const base = {
    fulfillment_method: 'pickup',
    is_cooked_food_pickup: true,
    eat_in: true,
    payment_timing: 'pay_now',
    payment_status: 'paid',
  };

  it('tells the business to mark it ready when it is ready to serve', () => {
    const input = orderToPhaseInput(src({ ...base, current_status: 'preparing' }));
    expect(resolveOrderPhase(input, 'business').nextStepKey).toBe(
      'orders.nextStep.prepareEatInBusiness'
    );
  });

  it('uses eat-in wording for the client when the food is ready', () => {
    const input = orderToPhaseInput(src({ ...base, current_status: 'ready_for_pickup' }));
    expect(resolveOrderPhase(input, 'client').nextStepKey).toBe(
      'orders.nextStep.readyEatInCompleteClient'
    );
  });

  it('asks an unpaid pay-at-the-restaurant eat-in client to pay', () => {
    const input = orderToPhaseInput(
      src({
        ...base,
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        current_status: 'ready_for_pickup',
      })
    );
    expect(resolveOrderPhase(input, 'client').nextStepKey).toBe(
      'orders.nextStep.readyEatInPayClient'
    );
  });

  it('falls back to take-out wording when the kitchen had no table', () => {
    const input = orderToPhaseInput(
      src({ ...base, eat_in_unavailable: true, current_status: 'ready_for_pickup' })
    );
    expect(resolveOrderPhase(input, 'client').nextStepKey).toBe(
      'orders.nextStep.readyPickupCompleteClient'
    );
  });
});

describe('friendlyStatus eat-in', () => {
  const ctx = { t: (_k: string, d?: unknown) => String(d ?? _k) } as never;
  it('says Ready to serve for a ready eat-in order', async () => {
    const { friendlyStatus } = await import('../orders/model/helpers');
    const o = {
      current_status: 'ready_for_pickup',
      fulfillment_method: 'pickup',
      is_cooked_food_pickup: true,
      eat_in: true,
    } as never;
    expect(friendlyStatus(o, 'client', ctx)).toBe('Ready to serve');
    expect(friendlyStatus(o, 'business', ctx)).toBe('Ready to serve');
  });
});
