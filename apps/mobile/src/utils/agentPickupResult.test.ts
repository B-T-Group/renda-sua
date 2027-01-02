import { mergePickupResult, pickupFeedback } from './agentPickupResult';
import { resolveAgentOrderPrimaryCta } from './resolveAgentOrderPrimaryCta';
import { canReportDeliveryProblem } from './deliveryProblem';

const loaded = {
  id: 'order-1',
  current_status: 'assigned_to_agent',
  assigned_agent_id: 'agent-1',
  fulfillment_method: 'delivery',
  payment_method: 'stripe',
  payment_status: 'paid',
};

function cta(order: typeof loaded) {
  return resolveAgentOrderPrimaryCta({
    status: order.current_status,
    assignedAgentId: order.assigned_agent_id,
  });
}

describe('agent pickup response', () => {
  it('shows out for delivery and keeps the rest of the loaded order', () => {
    const response = { id: 'order-1', order_number: '1001', current_status: 'out_for_delivery' };
    const next = mergePickupResult(loaded, response);
    expect(next).toMatchObject({
      current_status: 'out_for_delivery',
      assigned_agent_id: 'agent-1',
      payment_method: 'stripe',
      payment_status: 'paid',
    });
    expect(cta(next)).toBe('markDelivered');
    expect(canReportDeliveryProblem(next)).toBe(true);
    expect(pickupFeedback(response, loaded)?.fallback).toBe(false);
  });

  it('keeps the out-for-delivery fallback when the server returns picked_up', () => {
    const response = { id: 'order-1', current_status: 'picked_up' };
    const next = mergePickupResult(loaded, response);
    expect(cta(next)).toBe('outForDelivery');
    expect(pickupFeedback(response, loaded)?.fallback).toBe(true);
  });

  it('keeps pay-on-delivery actions after pickup', () => {
    const cash = { ...loaded, payment_method: 'cash_at_delivery', payment_status: 'pending' };
    const response = { id: 'order-1', current_status: 'out_for_delivery', merchant_cash_paid_at: '2027-01-01T00:00:00Z' };
    const next = mergePickupResult(cash, response);
    expect(
      resolveAgentOrderPrimaryCta({
        status: next.current_status,
        assignedAgentId: next.assigned_agent_id,
        cashAtDelivery: next.payment_method === 'cash_at_delivery',
      })
    ).toBe('confirmCashCollected');
    expect((next as typeof next & { merchant_cash_paid_at?: string }).merchant_cash_paid_at).toBe(
      '2027-01-01T00:00:00Z'
    );
  });

  it('ignores responses for another order and does not warn for store pickup', () => {
    const other = { id: 'order-2', current_status: 'out_for_delivery' };
    expect(mergePickupResult(loaded, other)).toBe(loaded);
    expect(mergePickupResult(loaded, undefined)).toBe(loaded);
    expect(
      pickupFeedback(
        { id: 'order-1', current_status: 'picked_up' },
        { fulfillment_method: 'pickup' }
      )
    ).toBeNull();
  });
});
