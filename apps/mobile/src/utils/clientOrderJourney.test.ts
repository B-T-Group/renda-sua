import { describe, expect, it } from 'vitest';
import { getClientOrderJourney } from './clientOrderJourney';
import type { Order } from '../types/agent';

function order(overrides: Record<string, unknown>): Order {
  return {
    id: 'o1',
    order_number: '1',
    current_status: 'confirmed',
    fulfillment_method: 'delivery',
    ...overrides,
  } as unknown as Order;
}

const flaggedGoods = {
  pay_after_merchant_confirm: true,
  is_cooked_food_pickup: false,
  payment_timing: 'pay_at_delivery',
  payment_method: 'mobile_money',
  fulfillment_timing: 'asap',
  order_items: [{ is_cooked_food: false }],
};

describe('getClientOrderJourney doorstep next copy', () => {
  it('asks for payment then confirm receipt on unpaid pay-at-delivery', () => {
    const journey = getClientOrderJourney(
      order({
        payment_timing: 'pay_at_delivery',
        payment_status: 'pending',
        current_status: 'out_for_delivery',
      })
    );
    expect(journey.nextKey).toBe(
      'client.orderJourney.outForDelivery.nextPayAtDelivery'
    );
    expect(journey.nextDefault).toMatch(/confirm receipt/i);
  });

  it('asks only for confirm receipt once the agent marked delivered', () => {
    const journey = getClientOrderJourney(
      order({
        payment_timing: 'pay_at_delivery',
        payment_status: 'paid',
        current_status: 'awaiting_client_confirmation',
      })
    );
    expect(journey.nextKey).toBe(
      'client.orderJourney.outForDelivery.nextConfirmReceipt'
    );
  });

  it('asks prepaid deliveries to confirm receipt, not pay again', () => {
    const journey = getClientOrderJourney(
      order({
        payment_timing: 'pay_now',
        payment_status: 'paid',
        current_status: 'out_for_delivery',
      })
    );
    expect(journey.nextKey).toBe(
      'client.orderJourney.outForDelivery.nextConfirmReceipt'
    );
  });
});

describe('getClientOrderJourney flagged-location goods (pay-after)', () => {
  it('does not show a doorstep PIN for flagged delivery orders', () => {
    const journey = getClientOrderJourney(
      order({ ...flaggedGoods, current_status: 'out_for_delivery' })
    );
    expect(journey.showPinHint).toBe(false);
  });

  it('does not use the classic pay-at-delivery (no PIN) path', () => {
    const classic = getClientOrderJourney(
      order({
        pay_after_merchant_confirm: false,
        payment_timing: 'pay_at_delivery',
        current_status: 'out_for_delivery',
      })
    );
    expect(classic.showPinHint).toBe(false);
  });

  it('shows a confirmed stage for a confirmed flagged order (payment prompt is on the summary card)', () => {
    const journey = getClientOrderJourney(
      order({ ...flaggedGoods, current_status: 'confirmed', payment_status: 'pending' })
    );
    expect(journey.stageId).toBe('confirmed');
  });

  it('shows the pickup-ready journey for flagged pickup orders', () => {
    const journey = getClientOrderJourney(
      order({
        ...flaggedGoods,
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_status: 'paid',
      })
    );
    expect(journey.illustrationId).toBe('pickupReady');
  });
});

describe('getClientOrderJourney eat-in copy', () => {
  const eatIn = {
    fulfillment_method: 'pickup',
    is_cooked_food_pickup: true,
    eat_in: true,
    payment_status: 'paid',
  };

  it('says the restaurant will give a table while the order is pending', () => {
    expect(
      getClientOrderJourney(order({ ...eatIn, current_status: 'pending' })).nextKey
    ).toBe('client.orderJourney.pendingPickup.nextEatIn');
  });

  it('talks about the kitchen, not collecting, while preparing', () => {
    const journey = getClientOrderJourney(order({ ...eatIn, current_status: 'preparing' }));
    expect(journey.nowKey).toBe('client.orderJourney.preparing.nowEatIn');
    expect(journey.nextKey).toBe('client.orderJourney.preparing.nextEatIn');
    expect(`${journey.nowDefault} ${journey.nextDefault}`).not.toMatch(/collect|pick/i);
  });

  it('says the food is ready and never mentions the merchant being paid', () => {
    const journey = getClientOrderJourney(
      order({ ...eatIn, current_status: 'ready_for_pickup' })
    );
    expect(journey.titleKey).toBe('client.orderJourney.readyEatIn.title');
    expect(journey.nextDefault).not.toMatch(/merchant|paid|held|protected/i);
  });

  it('names the table it will be served at, or says your table', () => {
    const withTable = getClientOrderJourney(
      order({ ...eatIn, table_label: 'Table 5', current_status: 'ready_for_pickup' })
    );
    expect(withTable.nowKey).toBe('client.orderJourney.readyEatIn.now');
    expect(withTable.interpolation).toEqual({ table: '5' });
    expect(withTable.nextKey).toBe('client.orderJourney.readyEatIn.next');
    const noTable = getClientOrderJourney(
      order({ ...eatIn, current_status: 'ready_for_pickup' })
    );
    expect(noTable.nowKey).toBe('client.orderJourney.readyEatIn.nowNoTable');
  });

  it('keeps take-out and no-table-free orders on the pickup copy', () => {
    expect(
      getClientOrderJourney(order({ ...eatIn, eat_in: false, current_status: 'preparing' })).nextKey
    ).toBe('client.orderJourney.preparing.nextPickup');
    expect(
      getClientOrderJourney(
        order({ ...eatIn, eat_in_unavailable: true, current_status: 'ready_for_pickup' })
      ).titleKey
    ).toBe('client.orderJourney.readyPickup.title');
  });
});

describe('getClientOrderJourney Cash at Pickup', () => {
  it('does not tell the client to tap Pay now on a ready cash order', () => {
    const journey = getClientOrderJourney(
      order({
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        payment_method: 'cash_at_pickup',
      })
    );
    const text = `${journey.nextDefault ?? ''} ${journey.nowDefault ?? ''}`;
    expect(text).not.toMatch(/pay now/i);
    expect(text).not.toMatch(/slide to complete/i);
    expect(text).toMatch(/cash/i);
  });
});
