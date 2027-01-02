import {
  canReportDeliveryProblem,
  deliveryProblemReasons,
  isDeliveryProblemValid,
} from './deliveryProblem';

describe('delivery problem reporting', () => {
  const order = {
    id: '1',
    order_number: '1',
    current_status: 'out_for_delivery',
    assigned_agent_id: 'agent',
    payment_method: 'mobile_money',
    payment_status: 'paid',
  };

  it('is available for prepaid and unpaid pay-on-delivery orders only while out for delivery', () => {
    expect(canReportDeliveryProblem(order)).toBe(true);
    expect(
      canReportDeliveryProblem({
        ...order,
        payment_method: 'cash_at_delivery',
        payment_status: 'pending',
      })
    ).toBe(true);
    expect(
      canReportDeliveryProblem({ ...order, payment_method: 'cash_at_delivery' })
    ).toBe(false);
    for (const status of [
      'picked_up',
      'in_transit',
      'assigned_to_agent',
      'awaiting_client_confirmation',
      'complete',
      'failed',
      'cancelled',
    ]) {
      expect(
        canReportDeliveryProblem({ ...order, current_status: status })
      ).toBe(false);
    }
    expect(
      canReportDeliveryProblem({ ...order, assigned_agent_id: null })
    ).toBe(false);
  });

  it('keeps refused-to-pay only for unpaid pay-on-delivery and requires a note for Other', () => {
    const reasons = [
      'other',
      'accident',
      'client_refused_to_pay',
      'client_unreachable',
    ].map((key) => ({
      id: key,
      reason_key: key,
      is_active: true,
    }));
    expect(deliveryProblemReasons(reasons, order).map((r) => r.id)).toEqual([
      'client_unreachable',
      'accident',
      'other',
    ]);
    expect(
      deliveryProblemReasons(reasons, {
        ...order,
        payment_method: 'cash_at_delivery',
        payment_status: 'pending',
      }).map((r) => r.id)
    ).toEqual([
      'client_unreachable',
      'client_refused_to_pay',
      'accident',
      'other',
    ]);
    expect(isDeliveryProblemValid(reasons[0], ' ')).toBe(false);
    expect(isDeliveryProblemValid(reasons[0], 'Gate locked')).toBe(true);
  });
});
