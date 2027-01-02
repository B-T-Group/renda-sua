import {
  clientJourneyActiveIndex,
  clientJourneyMessage,
  clientJourneySteps,
  isClientJourneyPickup,
  orderToPhaseInput,
  resolveOrderPhase,
} from './orderPhase';

describe('clientJourneySteps', () => {
  it('uses picked up instead of delivered for pickup orders', () => {
    expect(
      isClientJourneyPickup({
        fulfillmentMethod: 'pickup',
        paymentTiming: 'pay_now',
      })
    ).toBe(true);
    expect(clientJourneySteps(true)).toEqual([
      'placed',
      'confirmed',
      'preparing',
      'picked_up',
    ]);
    expect(clientJourneyActiveIndex('done', 4)).toBe(3);
    expect(clientJourneyMessage('done', true).fallback).toBe(
      'Your order was picked up.'
    );
  });

  it('keeps on the way for delivery orders', () => {
    expect(isClientJourneyPickup({ fulfillmentMethod: 'delivery' })).toBe(false);
    expect(clientJourneySteps(false)).toContain('on_the_way');
    expect(clientJourneyMessage('done', false).key).toBe(
      'client.journey.messageDelivered'
    );
  });
});

describe('orderToPhaseInput cooked-food pickup', () => {
  it('infers cooked-food pickup from line flags when the order flag is missing', () => {
    const input = orderToPhaseInput({
      fulfillment_method: 'pickup',
      fulfillment_timing: 'asap',
      current_status: 'confirmed',
      pay_after_merchant_confirm: true,
      payment_status: 'pending',
      order_items: [{ is_cooked_food: true }],
    });
    expect(input.isCookedFoodPickup).toBe(true);
    const info = resolveOrderPhase(input, 'business');
    expect(info.primaryActionId).toBe('none');
    expect(info.hubGroup).toBe('waiting');
    expect(info.nextStepKey).toBe(
      'orders.nextStep.cookedFoodWaitPaymentBusiness'
    );
  });

  it('does not infer cooked-food pickup for delivery', () => {
    const input = orderToPhaseInput({
      fulfillment_method: 'delivery',
      fulfillment_timing: 'asap',
      current_status: 'confirmed',
      order_items: [{ item: { is_cooked_food: true } }],
    });
    expect(input.isCookedFoodPickup).toBe(false);
    expect(resolveOrderPhase(input, 'business').primaryActionId).toBe(
      'mark_ready'
    );
  });

  it('asks the client to pay while the kitchen waits', () => {
    const info = resolveOrderPhase(
      {
        status: 'confirmed',
        fulfillmentMethod: 'pickup',
        isCookedFoodPickup: true,
        payAfterMerchantConfirm: true,
        paymentStatus: 'pending',
      },
      'client'
    );
    expect(info.primaryActionId).toBe('pay');
    expect(info.nextStepKey).toBe('orders.nextStep.cookedFoodWaitPaymentClient');
    expect(info.hubGroup).toBe('waiting');
  });
});

describe('flagged location pay-after (non-cooked goods)', () => {
  it('asks client to pay for confirmed flagged location pickup order', () => {
    const info = resolveOrderPhase(
      {
        status: 'confirmed',
        fulfillmentMethod: 'pickup',
        isCookedFoodPickup: false,
        payAfterMerchantConfirm: true,
        paymentStatus: 'pending',
      },
      'client'
    );
    expect(info.primaryActionId).toBe('pay');
    expect(info.hubGroup).toBe('waiting');
  });

  it('asks client to pay for confirmed flagged location delivery order', () => {
    const info = resolveOrderPhase(
      {
        status: 'confirmed',
        fulfillmentMethod: 'delivery',
        isCookedFoodPickup: false,
        payAfterMerchantConfirm: true,
        paymentStatus: 'pending',
      },
      'client'
    );
    expect(info.primaryActionId).toBe('pay');
    expect(info.hubGroup).toBe('waiting');
  });

  it('business waits for payment on flagged location order before marking ready', () => {
    const info = resolveOrderPhase(
      {
        status: 'confirmed',
        fulfillmentMethod: 'pickup',
        isCookedFoodPickup: false,
        payAfterMerchantConfirm: true,
        paymentStatus: 'pending',
      },
      'business'
    );
    expect(info.primaryActionId).toBe('none');
    expect(info.hubGroup).toBe('waiting');
  });
});

describe('resolveOrderPhase client confirm delivery', () => {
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

  it('keeps send PIN only for mid-flight PIN orders', () => {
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
    ).toBe('send_pin');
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

describe('pay-after ready', () => {
  it('business can mark ready after payment on flagged location order', () => {
    const info = resolveOrderPhase(
      {
        status: 'confirmed',
        fulfillmentMethod: 'pickup',
        isCookedFoodPickup: false,
        payAfterMerchantConfirm: true,
        paymentStatus: 'paid',
      },
      'business'
    );
    expect(info.primaryActionId).toBe('mark_ready');
    expect(info.hubGroup).toBe('action_needed');
  });
});

describe('client hub groups', () => {
  it('keeps delivered in Action for complete follow-up, complete in Past', () => {
    expect(
      resolveOrderPhase(
        { status: 'delivered', fulfillmentMethod: 'delivery' },
        'client'
      ).hubGroup
    ).toBe('action_needed');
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
        {
          status: 'awaiting_client_confirmation',
          fulfillmentMethod: 'delivery',
        },
        'client'
      ).hubGroup
    ).toBe('action_needed');
  });
});

describe('eat-in next steps', () => {
  const base = {
    fulfillment_method: 'pickup',
    is_cooked_food_pickup: true,
    eat_in: true,
    payment_timing: 'pay_now',
    payment_status: 'paid',
  };

  it('tells the business to mark it ready when it is ready to serve', () => {
    const input = orderToPhaseInput({ ...base, current_status: 'preparing' });
    expect(input.eatIn).toBe(true);
    expect(resolveOrderPhase(input, 'business').nextStepKey).toBe(
      'orders.nextStep.prepareEatInBusiness'
    );
  });

  it('uses eat-in wording for the client when the food is ready', () => {
    const input = orderToPhaseInput({ ...base, current_status: 'ready_for_pickup' });
    expect(resolveOrderPhase(input, 'client').nextStepKey).toBe(
      'orders.nextStep.readyEatInCompleteClient'
    );
  });

  it('asks an unpaid pay-at-the-restaurant eat-in client to pay', () => {
    const input = orderToPhaseInput({
      ...base,
      payment_timing: 'pay_at_pickup',
      payment_status: 'pending',
      current_status: 'ready_for_pickup',
    });
    expect(resolveOrderPhase(input, 'client').nextStepKey).toBe(
      'orders.nextStep.readyEatInPayClient'
    );
  });

  it('falls back to take-out wording when the kitchen had no table', () => {
    const input = orderToPhaseInput({
      ...base,
      eat_in_unavailable: true,
      current_status: 'ready_for_pickup',
    });
    expect(input.eatIn).toBe(false);
    expect(resolveOrderPhase(input, 'client').nextStepKey).toBe(
      'orders.nextStep.readyPickupCompleteClient'
    );
  });
});
