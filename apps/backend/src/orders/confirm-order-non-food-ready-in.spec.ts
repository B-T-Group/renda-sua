jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { CookedFoodPickupFlowService } from './cooked-food-pickup-flow.service';
import { OrdersService } from './orders.service';

type AnyOrder = Record<string, any>;

function goodsOrder(over: AnyOrder = {}): AnyOrder {
  return {
    id: 'o1',
    order_number: 'ORD-1',
    business_id: 'b1',
    current_status: 'pending',
    fulfillment_method: 'pickup',
    fulfillment_timing: 'asap',
    payment_timing: 'pay_now',
    pay_after_merchant_confirm: false,
    is_cooked_food_pickup: false,
    delivery_time_windows: [],
    order_items: [{ id: 'l1', is_cooked_food: false }],
    ...over,
  };
}

/** Real flow service over a mocked Hasura + wait-handler. */
function confirmService(order: AnyOrder, scheduleFails = false) {
  const executeMutation = jest.fn(async () => ({}));
  const scheduleAcceptanceTimeout = jest.fn(async () => {
    if (scheduleFails) throw new Error('step functions down');
  });
  const flow = new CookedFoodPickupFlowService(
    { executeMutation, executeQuery: jest.fn() } as any,
    { get: jest.fn() } as any,
    { scheduleAcceptanceTimeout } as any,
    { updateOrderStatus: jest.fn() } as any
  );
  const service = Object.create(OrdersService.prototype) as any;
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.hasuraSystemService = { executeMutation, executeQuery: jest.fn() };
  service.requireBusinessOrderAccess = jest.fn(async () => 'biz-user');
  service.getOrderDetails = jest.fn(async () => ({ ...order }));
  service.orderAcceptanceService = {
    assertConfirmableAcceptance: jest.fn(),
    markAccepted: jest.fn(async () => undefined),
  };
  service.assertMerchantConfirmPhoneReady = jest.fn(async () => undefined);
  service.resolveOrderDeliveryTimezone = jest.fn(async () => 'Africa/Douala');
  service.cookedFoodPickupFlow = flow;
  service.confirmPendingOrderStatus = jest.fn(async () => ({
    order: { ...order, current_status: 'confirmed' },
    alreadyConfirmed: false,
  }));
  service.fulfillmentPromiseService = {
    persistForOrder: jest.fn(async () => undefined),
  };
  service.createStatusHistoryEntry = jest.fn(async () => undefined);
  service.orderMarkReadyService = {
    scheduleAfterConfirm: jest.fn(async () => undefined),
  };
  return { service, executeMutation, scheduleAcceptanceTimeout };
}

describe('confirmOrder: ready-in for non-food ASAP orders', () => {
  it('stores the minutes, arms auto-ready and skips the manual reminder', async () => {
    const { service, executeMutation, scheduleAcceptanceTimeout } =
      confirmService(goodsOrder());
    const res = await service.confirmOrder({ orderId: 'o1', ready_in_minutes: 45 });
    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('estimated_prep_minutes: $minutes'),
      { id: 'o1', minutes: 45 }
    );
    expect(scheduleAcceptanceTimeout).toHaveBeenCalledWith(
      'order.auto_mark_ready',
      { order_id: 'o1' },
      45 * 60
    );
    expect(service.orderMarkReadyService.scheduleAfterConfirm).not.toHaveBeenCalled();
    expect(res).toMatchObject({ success: true, ready_in_minutes: 45 });
    // The promise is persisted after the minutes are written.
    expect(
      executeMutation.mock.invocationCallOrder[0]
    ).toBeLessThan(
      service.fulfillmentPromiseService.persistForOrder.mock.invocationCallOrder[0]
    );
  });

  it('works for ASAP delivery paid at delivery', async () => {
    const { service, scheduleAcceptanceTimeout } = confirmService(
      goodsOrder({ fulfillment_method: 'delivery', payment_timing: 'pay_at_delivery' })
    );
    await service.confirmOrder({ orderId: 'o1', ready_in_minutes: 15 });
    expect(scheduleAcceptanceTimeout).toHaveBeenCalledWith(
      'order.auto_mark_ready',
      { order_id: 'o1' },
      15 * 60
    );
  });

  it('keeps the manual flow when no ready-in is sent (old apps, WhatsApp)', async () => {
    const { service, executeMutation, scheduleAcceptanceTimeout } =
      confirmService(goodsOrder());
    const res = await service.confirmOrder({ orderId: 'o1' });
    expect(executeMutation).not.toHaveBeenCalled();
    expect(scheduleAcceptanceTimeout).not.toHaveBeenCalled();
    expect(service.orderMarkReadyService.scheduleAfterConfirm).toHaveBeenCalled();
    expect(res.ready_in_minutes).toBeUndefined();
  });

  it('rejects an out-of-range ready-in before confirming', async () => {
    const { service } = confirmService(goodsOrder());
    await expect(
      service.confirmOrder({ orderId: 'o1', ready_in_minutes: 4 })
    ).rejects.toThrow(/ready_in_minutes/);
    expect(service.confirmPendingOrderStatus).not.toHaveBeenCalled();
  });

  it('does not use the goods timer for a cooked-food delivery', async () => {
    const { service, executeMutation, scheduleAcceptanceTimeout } = confirmService(
      goodsOrder({
        fulfillment_method: 'delivery',
        order_items: [{ id: 'l1', is_cooked_food: true }],
      })
    );
    const res = await service.confirmOrder({ orderId: 'o1', ready_in_minutes: 30 });
    expect(executeMutation).not.toHaveBeenCalled();
    expect(scheduleAcceptanceTimeout).not.toHaveBeenCalled();
    expect(service.orderMarkReadyService.scheduleAfterConfirm).toHaveBeenCalled();
    expect(res.ready_in_minutes).toBeUndefined();
  });

  it('does not arm auto-ready when confirm fails', async () => {
    const { service, scheduleAcceptanceTimeout } = confirmService(goodsOrder());
    service.confirmPendingOrderStatus.mockRejectedValue(new Error('status conflict'));
    await expect(
      service.confirmOrder({ orderId: 'o1', ready_in_minutes: 30 })
    ).rejects.toThrow('status conflict');
    expect(scheduleAcceptanceTimeout).not.toHaveBeenCalled();
    expect(service.orderMarkReadyService.scheduleAfterConfirm).not.toHaveBeenCalled();
  });

  it('does not arm auto-ready again when the order was already confirmed', async () => {
    const { service, scheduleAcceptanceTimeout } = confirmService(goodsOrder());
    service.confirmPendingOrderStatus.mockResolvedValue({
      order: { id: 'o1', current_status: 'confirmed' },
      alreadyConfirmed: true,
    });
    const res = await service.confirmOrder({ orderId: 'o1', ready_in_minutes: 45 });
    expect(res).toMatchObject({ success: true, message: 'Order already confirmed' });
    expect(res.ready_in_minutes).toBeUndefined();
    expect(scheduleAcceptanceTimeout).not.toHaveBeenCalled();
    expect(service.orderMarkReadyService.scheduleAfterConfirm).not.toHaveBeenCalled();
  });

  it('falls back to the manual reminder when the timer cannot be armed', async () => {
    const { service } = confirmService(goodsOrder(), true);
    const res = await service.confirmOrder({ orderId: 'o1', ready_in_minutes: 30 });
    expect(service.orderMarkReadyService.scheduleAfterConfirm).toHaveBeenCalled();
    expect(res.ready_in_minutes).toBeUndefined();
    expect(res.message).toBe('Order confirmed successfully');
  });

  it.each([
    ['scheduled (has a slot)', { fulfillment_timing: 'scheduled', delivery_time_windows: [{ id: 'w' }] }],
    ['carrier shipping', { fulfillment_method: 'shipping' }],
    ['store pay-after goods', { pay_after_merchant_confirm: true, fulfillment_method: 'delivery' }],
  ])('ignores ready-in for %s orders', async (_label, over) => {
    const { service, executeMutation, scheduleAcceptanceTimeout } = confirmService(
      goodsOrder(over as AnyOrder)
    );
    // A pay-after order would start MoMo; the unrelated paths are stubbed out.
    service.initiateCookedFoodFullPaymentAfterConfirm = jest.fn(async () => undefined);
    service.afterCookedFoodPayAfterConfirm = jest.fn(async () => ({
      message: 'x',
      payAfterConfirm: true,
    }));
    service.confirmExistingDeliveryWindow = jest.fn(async () => 'w');
    service.updateOrderDeliveryWindow = jest.fn(async () => undefined);
    await service
      .confirmOrder({ orderId: 'o1', ready_in_minutes: 30, delivery_time_window_id: 'w' })
      .catch(() => undefined);
    expect(
      executeMutation.mock.calls.filter(([q]) =>
        String(q).includes('estimated_prep_minutes: $minutes')
      )
    ).toHaveLength(0);
    expect(scheduleAcceptanceTimeout).not.toHaveBeenCalled();
  });
});
