import { describe, expect, it } from 'vitest';
import type { Order } from '../types/agent';
import { buildClientHomeOrderCardModel } from './buildClientHomeOrderCardModel';

function order(partial: Partial<Order>): Order {
  return {
    id: '1',
    order_number: 'ORD-1',
    client_id: 'c',
    business_id: 'b',
    business_location_id: 'l',
    delivery_address_id: 'a',
    tax_amount: 0,
    currency: 'XAF',
    current_status: 'pending',
    requires_fast_delivery: false,
    ...partial,
  } as Order;
}

describe('buildClientHomeOrderCardModel', () => {
  it('uses pay CTA for pending payment', () => {
    const model = buildClientHomeOrderCardModel(
      order({ current_status: 'pending_payment' })
    );
    expect(model.primaryActionId).toBe('pay');
    expect(model.ctaDefault).toMatch(/payment/i);
    expect(model.urgency).toBe('warning');
  });

  it('uses Complete for ready store pickup when authorized', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_timing: 'pay_now',
        payment_status: 'authorized',
      })
    );
    expect(model.primaryActionId).toBe('complete');
    expect(model.ctaDefault).toMatch(/Complete/i);
  });

  it('explains Pay now for pay-at-pickup when ready', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
      })
    );
    expect(model.subtitleKey).toBe(
      'client.orderJourney.readyPickup.nextPayAtPickup'
    );
    expect(model.subtitleDefault).toMatch(/Pay now/i);
    expect(model.ctaDefault).toBe('Pay now');
    expect(model.primaryActionId).toBe('complete');
  });

  it('explains Complete for already-paid cooked food when ready', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'paid',
        pay_after_merchant_confirm: true,
        is_cooked_food_pickup: true,
      })
    );
    expect(model.subtitleKey).toBe(
      'client.orderJourney.readyPickup.nextCompletePaid'
    );
    expect(model.subtitleDefault).toMatch(/slide to complete once you have it/);
    expect(model.subtitleDefault).not.toMatch(/merchant/i);
    expect(model.primaryActionId).toBe('complete');
  });

  it('uses track CTA for in-transit delivery', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        current_status: 'in_transit',
        assigned_agent_id: 'ag',
        payment_timing: 'pay_now',
      })
    );
    expect(model.primaryActionId).toBe('none');
    expect(model.ctaKey).toBe('client.home.liveOrders.ctaTrack');
    expect(model.ctaDefault).toBe('Track order');
  });

  it('includes store, photo, and item identity', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        business: { name: 'Studio' } as never,
        order_items: [
          {
            id: '1',
            quantity: 1,
            item: {
              name: 'Camera',
              item_images: [{ image_type: 'main', image_url: 'https://img/c.jpg' }],
            },
          },
          { id: '2', quantity: 1, item: { name: 'Bag' } },
        ] as never,
      })
    );
    expect(model.businessName).toBe('Studio');
    expect(model.itemLabel).toBe('Camera');
    expect(model.extraItemCount).toBe(1);
    expect(model.heroImageUrl).toBe('https://img/c.jpg');
  });
});

describe('buildClientHomeOrderCardModel Cash at Pickup', () => {
  it('does not offer Pay now or Complete for a ready cash order', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        payment_method: 'cash_at_pickup',
      })
    );
    expect(model.ctaDefault).not.toMatch(/pay now/i);
    expect(model.ctaDefault).not.toMatch(/complete/i);
  });

  it('still offers Pay now for a ready unpaid pay-at-pickup order', () => {
    const model = buildClientHomeOrderCardModel(
      order({
        fulfillment_method: 'pickup',
        current_status: 'ready_for_pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        payment_method: 'pay_at_pickup',
      })
    );
    expect(model.ctaDefault).toMatch(/pay now/i);
  });
});
