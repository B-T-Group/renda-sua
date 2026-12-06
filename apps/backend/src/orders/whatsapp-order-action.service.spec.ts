import { HttpException, HttpStatus } from '@nestjs/common';
import { WhatsAppOrderActionService } from './whatsapp-order-action.service';

describe('WhatsAppOrderActionService', () => {
  const hasura = { executeQuery: jest.fn() };
  const orders = {
    confirmOrder: jest.fn(),
    cancelOrder: jest.fn(),
    completePreparation: jest.fn(),
  };
  const acceptance = { markBusy: jest.fn() };
  const notifications = { notifyClientOrderNotReady: jest.fn() };
  const service = new WhatsAppOrderActionService(
    hasura as any,
    orders as any,
    acceptance as any,
    notifications as any
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns unknown when phone is not linked', async () => {
    hasura.executeQuery.mockResolvedValueOnce({ users: [] });
    hasura.executeQuery.mockResolvedValueOnce({ business_locations: [] });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.handled).toBe(false);
    expect(result.message).toMatch(/not linked/i);
  });

  it('confirms ASAP pending order for business owner', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'ORD-1',
            business_id: 'b1',
            business_location_id: 'loc1',
            fulfillment_timing: 'asap',
            fulfillment_method: 'pickup',
            acceptance_state: 'awaiting_acceptance',
            delivery_time_windows: [],
          },
        ],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
    });
    expect(orders.confirmOrder).toHaveBeenCalled();
    expect(result.handled).toBe(true);
    expect(result.message).toBe(
      'Order ORD-1 confirmed. When it is ready, open the Rendasua app and mark it as ready so the customer is notified.'
    );
  });

  it('prompts delivery merchants to mark ready for pickup after confirm', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          ownerOrder({
            fulfillment_method: 'delivery',
            fulfillment_timing: 'asap',
          }),
        ],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toMatch(/ready for pickup/i);
    expect(result.message).toMatch(/courier/i);
  });

  it('localizes the confirm ack from the merchant preferred language', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [
          {
            id: 'u1',
            preferred_language: 'fr',
            business: { id: 'b1' },
            location_delegations: [],
          },
        ],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [ownerOrder({ fulfillment_method: 'pickup' })],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toMatch(/Commande ORD-1 confirmée/i);
    expect(result.message).toMatch(/informer le client/i);
  });

  it('asks to open app for slotted orders', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'ORD-2',
            business_id: 'b1',
            business_location_id: 'loc1',
            fulfillment_timing: 'scheduled',
            fulfillment_method: 'delivery',
            acceptance_state: 'awaiting_acceptance',
            delivery_time_windows: [{ id: 'w1' }],
          },
        ],
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(result.message).toMatch(/time slot/i);
  });

  it('marks confirmed order ready from WhatsApp', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'ORD-READY',
            business_id: 'b1',
            business_location_id: 'loc1',
            current_status: 'confirmed',
            fulfillment_timing: 'asap',
            fulfillment_method: 'pickup',
          },
        ],
      });
    orders.completePreparation.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'MARK_AS_READY',
    });
    expect(orders.completePreparation).toHaveBeenCalled();
    expect(result.message).toMatch(/ready/i);
  });

  it('remaps Yes/No on mark-ready templates and leaves other templates alone', () => {
    expect(
      service.resolveActionForBoundTemplate('CONFIRM', 'order.ready.nudge')
    ).toBe('MARK_AS_READY');
    expect(
      service.resolveActionForBoundTemplate('DECLINE', 'order.ready.nudge')
    ).toBe('NOT_READY');
    expect(
      service.resolveActionForBoundTemplate('CONFIRM', 'order.mark_ready.prompt')
    ).toBe('MARK_AS_READY');
    expect(
      service.resolveActionForBoundTemplate('DECLINE', 'order.mark_ready.prompt')
    ).toBe('NOT_READY');
    expect(
      service.resolveActionForBoundTemplate('CONFIRM', 'order.ready.reminder')
    ).toBe('MARK_AS_READY');
    expect(
      service.resolveActionForBoundTemplate('DECLINE', 'order.ready.reminder')
    ).toBe('NOT_READY');
    expect(
      service.resolveActionForBoundTemplate('CONFIRM', 'order.created')
    ).toBe('CONFIRM');
    expect(
      service.resolveActionForBoundTemplate('DECLINE', 'order.created')
    ).toBe('DECLINE');
  });

  it('notifies client when merchant says not ready on nudge', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'o1',
            notification_type: 'order.ready.nudge',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'ORD-N',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'confirmed',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({
        orders_by_pk: { client: { user_id: 'client-1' } },
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
      contextMessageId: 'wamid.nudge',
    });
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(notifications.notifyClientOrderNotReady).toHaveBeenCalledWith(
      expect.objectContaining({ clientUserId: 'client-1', orderId: 'o1' })
    );
    expect(result.message).toMatch(/not ready/i);
  });

  it('does not cancel or notify when No is tapped on the delayed mark-ready prompt', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'o1',
            notification_type: 'order.mark_ready.prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'ORD-P',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'confirmed',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
      contextMessageId: 'wamid.prompt',
    });
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(notifications.notifyClientOrderNotReady).not.toHaveBeenCalled();
    expect(result.handled).toBe(true);
    expect(result.message).toMatch(/not ready/i);
  });

  it('does not mark ready when the bound order is already ready or unconfirmed', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [
          { entity_id: 'o1', notification_type: 'order.mark_ready.prompt' },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o1',
          order_number: 'ORD-READY',
          business_id: 'b1',
          current_status: 'ready_for_pickup',
        },
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      });
    await expect(
      service.handleAction({
        fromPhone: '237600000000',
        action: 'CONFIRM',
        contextMessageId: 'wamid.ready',
      })
    ).resolves.toMatchObject({ handled: true, message: expect.stringMatching(/already ready/i) });
    expect(orders.completePreparation).not.toHaveBeenCalled();

    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [
          { entity_id: 'o2', notification_type: 'order.mark_ready.prompt' },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o2',
          order_number: 'ORD-PEND',
          business_id: 'b1',
          current_status: 'pending',
        },
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      });
    await expect(
      service.handleAction({
        fromPhone: '237600000000',
        action: 'CONFIRM',
        contextMessageId: 'wamid.pending',
      })
    ).resolves.toMatchObject({
      handled: true,
      message: expect.stringMatching(/must be confirmed/i),
    });
    expect(orders.completePreparation).not.toHaveBeenCalled();
  });

  it('matches location alert phone ignoring formatting', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({
        business_locations: [
          {
            id: 'loc1',
            business_id: 'b1',
            order_alert_phone: '+237 650 00 00 00',
            business: { user_id: 'owner-1' },
          },
        ],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          {
            id: 'o1',
            order_number: 'ORD-3',
            business_id: 'b1',
            business_location_id: 'loc1',
            fulfillment_timing: 'asap',
            fulfillment_method: 'pickup',
            acceptance_state: 'awaiting_acceptance',
            delivery_time_windows: [],
          },
        ],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237650000000',
      action: 'CONFIRM',
    });
    expect(result.handled).toBe(true);
    expect(orders.confirmOrder).toHaveBeenCalled();
  });

  it('marks owner order busy from WhatsApp', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({
        orders: [
          ownerOrder({ fulfillment_timing: 'asap', fulfillment_method: 'pickup' }),
        ],
      });
    acceptance.markBusy.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'BUSY',
    });
    expect(acceptance.markBusy).toHaveBeenCalledWith('o1', { userId: 'u1' });
    expect(result.message).toMatch(/extra prep time/i);
  });

  it('declines the oldest pending order for the owner', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [ownerOrder({ fulfillment_timing: 'asap' })],
      });
    orders.cancelOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
    });
    expect(orders.cancelOrder).toHaveBeenCalledWith(
      {
        orderId: 'o1',
        notes: 'Declined from WhatsApp',
        cancellationReasonId: 13,
      },
      { userId: 'u1', businessId: 'b1', locationId: 'loc1' }
    );
    expect(result.message).toMatch(/declined/i);
  });

  it('tells the merchant there is nothing waiting', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [] })
      .mockResolvedValueOnce({ orders: [] });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.handled).toBe(true);
    expect(result.message).toMatch(/no order waiting/i);
    expect(orders.confirmOrder).not.toHaveBeenCalled();
  });

  it('maps a confirm conflict to already-processed copy', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [ownerOrder({ fulfillment_timing: 'asap' })],
      });
    orders.confirmOrder.mockRejectedValue({
      status: 409,
      message: 'Order is no longer awaiting merchant acceptance',
    });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toMatch(/no longer awaiting confirmation/i);
  });

  it('tells the merchant to confirm the payout number before accepting', async () => {
    queueOwnerConfirm();
    orders.confirmOrder.mockRejectedValue(phoneUnconfirmedException());
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toBe(
      'Confirm your Mobile Money number in Rendasua before accepting order ORD-1.'
    );
  });

  it('uses the merchant language when the payout number is unconfirmed', async () => {
    queueOwnerConfirm('fr');
    orders.confirmOrder.mockRejectedValue(phoneUnconfirmedException());
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toBe(
      "Confirmez votre numéro Mobile Money dans Rendasua avant d'accepter la commande ORD-1."
    );
  });

  it('reads the phone-gate code from getResponse when response is absent', async () => {
    queueOwnerConfirm();
    orders.confirmOrder.mockRejectedValue({
      getStatus: () => HttpStatus.BAD_REQUEST,
      getResponse: () => ({ error: 'MOBILE_MONEY_PHONE_UNCONFIRMED' }),
      message: 'Confirm that your mobile money number can receive payments',
    });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toBe(
      'Confirm your Mobile Money number in Rendasua before accepting order ORD-1.'
    );
  });

  it('keeps a taken order ahead of the payout-phone message', async () => {
    queueOwnerConfirm();
    orders.confirmOrder.mockRejectedValue(
      new HttpException(
        {
          error: 'MOBILE_MONEY_PHONE_UNCONFIRMED',
          message: 'Order is no longer awaiting merchant acceptance',
        },
        HttpStatus.CONFLICT
      )
    );
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toBe(
      'Order ORD-1 is no longer awaiting confirmation.'
    );
  });

  it('keeps an unrelated confirm failure on the generic message', async () => {
    queueOwnerConfirm();
    orders.confirmOrder.mockRejectedValue({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'db down',
    });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.message).toBe(
      'Could not update order ORD-1. Open Rendasua.'
    );
  });

  it('does not confirm shipping without a time slot from WhatsApp', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          ownerOrder({
            fulfillment_timing: 'scheduled',
            fulfillment_method: 'shipping',
            delivery_time_windows: [],
          }),
        ],
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(result.message).toMatch(/time slot/i);
  });

  it('confirms oldest pending across every location sharing the till phone', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({
        business_locations: [
          {
            id: 'loc-first',
            business_id: 'b1',
            order_alert_phone: '+237650000000',
            business: { user_id: 'owner-1' },
          },
          {
            id: 'loc-second',
            business_id: 'b1',
            order_alert_phone: '237 650 00 00 00',
            business: { user_id: 'owner-1' },
          },
        ],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-second' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          {
            id: 'o-second',
            order_number: 'ORD-B',
            business_id: 'b1',
            business_location_id: 'loc-second',
            fulfillment_timing: 'asap',
            fulfillment_method: 'pickup',
            acceptance_state: 'awaiting_acceptance',
            delivery_time_windows: [],
          },
        ],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });

    const result = await service.handleAction({
      fromPhone: '237650000000',
      action: 'CONFIRM',
    });

    expect(result.handled).toBe(true);
    expect(result.message).toMatch(/ORD-B/);
    const pendingCall = hasura.executeQuery.mock.calls[4];
    expect(String(pendingCall[0])).toContain('business_location_id: { _in: $lids }');
    expect(pendingCall[1].lids).toEqual(
      expect.arrayContaining(['loc-first', 'loc-second'])
    );
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      { orderId: 'o-second', notes: 'Confirmed from WhatsApp' },
      expect.objectContaining({
        businessId: 'b1',
        locationId: 'loc-second',
        userId: 'owner-1',
      })
    );
  });

  it('refuses when the till phone matches two different businesses', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({
        business_locations: [
          {
            id: 'loc-a',
            business_id: 'biz-a',
            order_alert_phone: '237650000000',
            business: { user_id: 'owner-a' },
          },
          {
            id: 'loc-b',
            business_id: 'biz-b',
            order_alert_phone: '+237650000000',
            business: { user_id: 'owner-b' },
          },
        ],
      });

    const result = await service.handleAction({
      fromPhone: '237650000000',
      action: 'DECLINE',
    });

    expect(result.handled).toBe(true);
    expect(result.message).toMatch(/more than one business/i);
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(hasura.executeQuery).toHaveBeenCalledTimes(2);
  });

  it('loads pending orders for every location a delegate can manage', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [
          {
            id: 'delegate-1',
            business: null,
            location_delegations: [
              {
                business_location_id: 'loc-a',
                business_location: { business_id: 'b1' },
                role: {
                  role_permissions: [{ permission: { key: 'delegation.orders.manage' } }],
                },
              },
              {
                business_location_id: 'loc-b',
                business_location: { business_id: 'b1' },
                role: {
                  role_permissions: [{ permission: { key: 'delegation.orders.manage' } }],
                },
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-b' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          {
            id: 'o-b',
            order_number: 'ORD-DEL',
            business_id: 'b1',
            business_location_id: 'loc-b',
            fulfillment_timing: 'asap',
            fulfillment_method: 'pickup',
            acceptance_state: 'awaiting_acceptance',
            delivery_time_windows: [],
          },
        ],
      });
    orders.cancelOrder.mockResolvedValue({ success: true });

    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
    });

    expect(result.handled).toBe(true);
    const pendingCall = hasura.executeQuery.mock.calls[3];
    expect(pendingCall[1].lids).toEqual(expect.arrayContaining(['loc-a', 'loc-b']));
    expect(orders.cancelOrder).toHaveBeenCalledWith(
      {
        orderId: 'o-b',
        notes: 'Declined from WhatsApp',
        cancellationReasonId: 13,
      },
      expect.objectContaining({
        userId: 'delegate-1',
        businessId: 'b1',
        locationId: 'loc-b',
      })
    );
  });

  it('ignores a user with no business and no manage permission', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [
          {
            id: 'd1',
            business: null,
            location_delegations: [
              {
                business_location_id: 'loc1',
                business_location: { business_id: 'b1' },
                role: {
                  role_permissions: [{ permission: { key: 'delegation.orders.read' } }],
                },
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({ business_locations: [] });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(result.handled).toBe(false);
    expect(result.message).toMatch(/not linked/i);
  });

  it('authorizes Busy from a till alert phone as the owner', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({
        business_locations: [
          {
            id: 'loc1',
            business_id: 'b1',
            order_alert_phone: '237650000000',
            business: { user_id: 'owner-1' },
          },
        ],
      })
      .mockResolvedValueOnce({
        orders: [ownerOrder({ fulfillment_timing: 'asap' })],
      });
    acceptance.markBusy.mockResolvedValue({ success: true });
    await service.handleAction({
      fromPhone: '237650000000',
      action: 'BUSY',
    });
    expect(acceptance.markBusy).toHaveBeenCalledWith('o1', {
      userId: 'owner-1',
      locationAlertAuthorized: true,
      asDelegateLocationId: 'loc1',
    });
  });

  it('confirms the order bound to the WhatsApp context wamid', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [
          { entity_id: 'o-new' },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o-new',
          order_number: 'ORD-NEW',
          current_status: 'pending',
          acceptance_state: 'awaiting_acceptance',
          business_id: 'b1',
          business_location_id: 'loc1',
          fulfillment_timing: 'asap',
          fulfillment_method: 'pickup',
          delivery_time_windows: [],
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            order_alert_phone: null,
            business: { user_id: 'u1' },
          },
        },
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.out.newer',
    });
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-new' }),
      expect.objectContaining({ businessId: 'b1', locationId: 'loc1' })
    );
    expect(result.message).toMatch(/ORD-NEW/);
    expect(result.message).toMatch(/mark it as ready/i);
  });

  describe.each(['confirmed', 'preparing'])(
    'ready reminder on a scheduled order in %s',
    (status) => {
      const scheduledOrder = {
        id: 'o-sched',
        order_number: 'ORD-SCHED',
        current_status: status,
        business_id: 'b1',
        business_location_id: 'loc1',
        fulfillment_timing: 'scheduled',
        fulfillment_method: 'pickup',
        delivery_time_windows: [{ id: 'w1' }],
        business_location: {
          id: 'loc1',
          business_id: 'b1',
          order_alert_phone: null,
          business: { user_id: 'u1' },
        },
      };
      const bound = () =>
        hasura.executeQuery
          .mockResolvedValueOnce({
            notification_events: [
              { entity_id: 'o-sched', notification_type: 'order.ready.reminder' },
            ],
          })
          .mockResolvedValueOnce({ orders_by_pk: scheduledOrder })
          .mockResolvedValueOnce({
            users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
          });

      it.each(['CONFIRM', 'MARK_AS_READY'] as const)(
        'marks it ready when the bound reminder gets Yes (%s)',
        async (action) => {
          bound();
          orders.completePreparation.mockResolvedValue({ success: true });
          const result = await service.handleAction({
            fromPhone: '+237600000000',
            action,
            contextMessageId: 'wamid.out.reminder',
          });
          expect(orders.completePreparation).toHaveBeenCalledWith(
            expect.objectContaining({ orderId: 'o-sched' }),
            expect.objectContaining({ businessId: 'b1', locationId: 'loc1' })
          );
          expect(orders.confirmOrder).not.toHaveBeenCalled();
          expect(result.message).toMatch(/ORD-SCHED/);
        }
      );

      it.each(['DECLINE', 'NOT_READY'] as const)(
        'only acknowledges the bound reminder on No (%s)',
        async (action) => {
          bound();
          const result = await service.handleAction({
            fromPhone: '+237600000000',
            action,
            contextMessageId: 'wamid.out.reminder',
          });
          expect(orders.completePreparation).not.toHaveBeenCalled();
          expect(orders.cancelOrder).not.toHaveBeenCalled();
          expect(notifications.notifyClientOrderNotReady).not.toHaveBeenCalled();
          expect(result.handled).toBe(true);
          expect(result.message).toMatch(/ORD-SCHED/);
        }
      );

      it('marks it ready when an unbound Yes follows the reminder', async () => {
        hasura.executeQuery
          .mockResolvedValueOnce({
            users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
          })
          .mockResolvedValueOnce({ orders: [{ id: 'o-sched' }] })
          .mockResolvedValueOnce({
            notification_events: [
              { entity_id: 'o-sched', notification_type: 'order.ready.reminder' },
            ],
          })
          .mockResolvedValueOnce({ orders_by_pk: scheduledOrder });
        orders.completePreparation.mockResolvedValue({ success: true });
        await service.handleAction({ fromPhone: '237600000000', action: 'CONFIRM' });
        expect(orders.confirmOrder).not.toHaveBeenCalled();
        expect(orders.completePreparation).toHaveBeenCalledWith(
          expect.objectContaining({ orderId: 'o-sched' }),
          expect.objectContaining({ businessId: 'b1' })
        );
      });
    }
  );

  it('does not fall back to an older order when the bound order is no longer pending', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [{ entity_id: 'o-new' }],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o-new',
          order_number: 'ORD-NEW',
          current_status: 'confirmed',
          acceptance_state: 'accepted',
          business_id: 'b1',
          business_location_id: 'loc1',
          fulfillment_timing: 'asap',
          fulfillment_method: 'pickup',
          delivery_time_windows: [],
        },
      });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'DECLINE',
      contextMessageId: 'wamid.out.newer',
    });
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(result.message).toMatch(/ORD-NEW/);
    expect(result.message).toMatch(/no longer awaiting/i);
  });

  it('binds via inbox payload when the outbound wamid is not in events', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        whatsapp_messages: [
          {
            raw_payload: {
              orderId: '11111111-1111-4111-8111-111111111111',
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: boundPendingOrder('o-inbox', 'ORD-INBOX'),
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.out.inbox',
    });
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-inbox' }),
      expect.objectContaining({ businessId: 'b1' })
    );
    expect(result.message).toMatch(/ORD-INBOX/);
  });

  it('resolves inbox orderNumber when orderId is not a uuid', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        whatsapp_messages: [
          {
            raw_payload: {
              orderId: 'not-a-uuid',
              variables: { orderNumber: 'ORD-NUM' },
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        orders: [{ id: 'o-num' }],
      })
      .mockResolvedValueOnce({
        orders_by_pk: boundPendingOrder('o-num', 'ORD-NUM'),
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.out.num',
    });
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-num' }),
      expect.any(Object)
    );
    expect(result.message).toMatch(/ORD-NUM/);
  });

  it('falls through to the oldest pending order when the wamid is unknown', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({ whatsapp_messages: [] })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-old' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [boundPendingOrder('o-old', 'ORD-OLD')],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.unknown',
    });
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-old' }),
      expect.any(Object)
    );
    expect(result.message).toMatch(/ORD-OLD/);
  });

  it('treats whitespace-only context as unbound', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-old' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [boundPendingOrder('o-old', 'ORD-OLD')],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: '   ',
    });
    expect(hasura.executeQuery.mock.calls[0][0]).toMatch(/WaActor/);
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-old' }),
      expect.any(Object)
    );
  });

  it('does not confirm a bound order for a merchant from another store', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [{ entity_id: 'o-new' }],
      })
      .mockResolvedValueOnce({
        orders_by_pk: boundPendingOrder('o-new', 'ORD-NEW'),
      })
      .mockResolvedValueOnce({
        users: [{ id: 'u2', business: { id: 'b2' }, location_delegations: [] }],
      });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.out.newer',
    });
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(result.handled).toBe(false);
    expect(result.message).toMatch(/not linked/i);
  });

  it('confirms the bound order when a multi-location delegate matches that store', async () => {
    const manage = (locationId: string) => ({
      business_location_id: locationId,
      business_location: { business_id: 'b1' },
      role: {
        role_permissions: [{ permission: { key: 'delegation.orders.manage' } }],
      },
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [{ entity_id: 'o-store-b' }],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o-store-b',
          order_number: 'ORD-B',
          current_status: 'pending',
          acceptance_state: 'awaiting_acceptance',
          business_id: 'b1',
          business_location_id: 'loc-b',
          fulfillment_timing: 'asap',
          fulfillment_method: 'pickup',
          delivery_time_windows: [],
          business_location: {
            id: 'loc-b',
            business_id: 'b1',
            order_alert_phone: null,
            business: { user_id: 'owner-1' },
          },
        },
      })
      .mockResolvedValueOnce({
        users: [
          {
            id: 'delegate-1',
            business: null,
            location_delegations: [manage('loc-a'), manage('loc-b')],
          },
        ],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.out.store-b',
    });
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-store-b' }),
      expect.objectContaining({
        userId: 'delegate-1',
        businessId: 'b1',
        locationId: 'loc-b',
      })
    );
    expect(result.message).toMatch(/ORD-B/);
  });

  it('confirms as a delegate when the same phone also owns a different business', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        notification_events: [{ entity_id: 'o-other' }],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'o-other',
          order_number: 'ORD-OTHER',
          current_status: 'pending',
          acceptance_state: 'awaiting_acceptance',
          business_id: 'b-other',
          business_location_id: 'loc-other',
          fulfillment_timing: 'asap',
          fulfillment_method: 'pickup',
          delivery_time_windows: [],
          business_location: {
            id: 'loc-other',
            business_id: 'b-other',
            order_alert_phone: null,
            business: { user_id: 'owner-other' },
          },
        },
      })
      .mockResolvedValueOnce({
        users: [
          {
            id: 'u-both',
            business: { id: 'b-own' },
            location_delegations: [
              {
                business_location_id: 'loc-other',
                business_location: { business_id: 'b-other' },
                role: {
                  role_permissions: [
                    { permission: { key: 'delegation.orders.manage' } },
                  ],
                },
              },
            ],
          },
        ],
      });
    orders.confirmOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'CONFIRM',
      contextMessageId: 'wamid.out.other',
    });
    expect(orders.confirmOrder).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o-other' }),
      expect.objectContaining({
        userId: 'u-both',
        businessId: 'b-other',
        locationId: 'loc-other',
      })
    );
    expect(result.message).toMatch(/ORD-OTHER/);
  });

  it('does not cancel a pending order when unbound No follows a ready-nudge', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'pending-1' }, { id: 'ready-1' }] })
      .mockResolvedValueOnce({
        notification_events: [
          { entity_id: 'ready-1', notification_type: 'order.ready.nudge' },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'ready-1',
          order_number: 'ORD-READY',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'confirmed',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      })
      .mockResolvedValueOnce({
        orders_by_pk: { client: { user_id: 'client-1' } },
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
    });
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(notifications.notifyClientOrderNotReady).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'ready-1', clientUserId: 'client-1' })
    );
    expect(result.message).toMatch(/ORD-READY/);
    expect(result.message).toMatch(/not ready/i);
  });

  it('does not cancel a pending order when unbound No follows a stale mark-ready prompt', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'pending-1' }, { id: 'ready-1' }] })
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'ready-1',
            notification_type: 'order.mark_ready.prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'ready-1',
          order_number: 'ORD-READY',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'ready_for_pickup',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
    });
    expect(hasura.executeQuery.mock.calls[1][0]).toMatch(/WaRecentOrdersBiz/);
    expect(hasura.executeQuery.mock.calls[1][0]).not.toMatch(/current_status/);
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(notifications.notifyClientOrderNotReady).not.toHaveBeenCalled();
    expect(result.message).toMatch(/ORD-READY/);
    expect(result.message).toMatch(/already ready/i);
  });

  it('does not cancel a pending order when unbound No follows a cancelled mark-ready order', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({
        orders: [{ id: 'pending-1' }, { id: 'cancelled-1' }],
      })
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'cancelled-1',
            notification_type: 'order.mark_ready.prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'cancelled-1',
          order_number: 'ORD-GONE',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'cancelled',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
    });
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(result.message).toMatch(/ORD-GONE/);
    expect(result.message).toMatch(/no longer needs a ready reply/i);
  });

  it('does not confirm a pending order when unbound Yes follows a stale mark-ready prompt', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'pending-1' }, { id: 'ready-1' }] })
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'ready-1',
            notification_type: 'order.mark_ready.prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'ready-1',
          order_number: 'ORD-READY',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'ready_for_pickup',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(orders.completePreparation).not.toHaveBeenCalled();
    expect(result.message).toMatch(/already ready/i);
  });

  it('marks the nudged order ready when unbound Yes follows a mark-ready prompt', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'pending-1' }, { id: 'ready-1' }] })
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'ready-1',
            notification_type: 'order.mark_ready.prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'ready-1',
          order_number: 'ORD-READY',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'confirmed',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      });
    orders.completePreparation.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(orders.completePreparation).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'ready-1' }),
      expect.objectContaining({ businessId: 'b1', locationId: 'loc1' })
    );
    expect(result.message).toMatch(/ORD-READY/);
  });

  it('refuses unbound READY when two confirmed orders exist and nothing is bound', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-old' }, { id: 'o-new' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          ownerOrder({
            id: 'o-old',
            order_number: 'ORD-OLD',
            current_status: 'confirmed',
          }),
          ownerOrder({
            id: 'o-new',
            order_number: 'ORD-NEW',
            current_status: 'confirmed',
          }),
        ],
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'MARK_AS_READY',
    });
    expect(orders.completePreparation).not.toHaveBeenCalled();
    expect(result.message).toMatch(/open rendasua/i);
  });

  it('does not mark the oldest confirmed order when a mark-ready wamid is unknown', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({ whatsapp_messages: [] })
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-old' }, { id: 'o-new' }] })
      .mockResolvedValueOnce({ notification_events: [] });
    const result = await service.handleAction({
      fromPhone: '+237600000000',
      action: 'MARK_AS_READY',
      contextMessageId: 'wamid.unknown',
    });
    expect(orders.completePreparation).not.toHaveBeenCalled();
    expect(result.message).toMatch(/open rendasua/i);
  });

  it('marks a preparing order ready when unbound Yes follows a mark-ready prompt', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'pending-1' }, { id: 'prep-1' }] })
      .mockResolvedValueOnce({
        notification_events: [
          {
            entity_id: 'prep-1',
            notification_type: 'order.mark_ready.prompt',
          },
        ],
      })
      .mockResolvedValueOnce({
        orders_by_pk: {
          id: 'prep-1',
          order_number: 'ORD-PREP',
          business_id: 'b1',
          business_location_id: 'loc1',
          current_status: 'preparing',
          business_location: {
            id: 'loc1',
            business_id: 'b1',
            business: { user_id: 'u1' },
          },
        },
      });
    orders.completePreparation.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'CONFIRM',
    });
    expect(orders.confirmOrder).not.toHaveBeenCalled();
    expect(orders.cancelOrder).not.toHaveBeenCalled();
    expect(orders.completePreparation).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'prep-1' }),
      expect.objectContaining({ businessId: 'b1', locationId: 'loc1' })
    );
    expect(result.message).toMatch(/ORD-PREP/);
  });

  it('marks the only preparing order ready when unbound READY has no prompt', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'prep-1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          ownerOrder({
            id: 'prep-1',
            order_number: 'ORD-PREP',
            current_status: 'preparing',
          }),
        ],
      });
    orders.completePreparation.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'MARK_AS_READY',
    });
    expect(orders.completePreparation).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'prep-1' }),
      expect.objectContaining({ businessId: 'b1' })
    );
    expect(result.message).toMatch(/ORD-PREP/);
  });

  it('refuses unbound READY when one confirmed and one preparing order exist', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o-conf' }, { id: 'o-prep' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({
        orders: [
          ownerOrder({
            id: 'o-conf',
            order_number: 'ORD-CONF',
            current_status: 'confirmed',
          }),
          ownerOrder({
            id: 'o-prep',
            order_number: 'ORD-PREP',
            current_status: 'preparing',
          }),
        ],
      });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'MARK_AS_READY',
    });
    expect(orders.completePreparation).not.toHaveBeenCalled();
    expect(result.message).toMatch(/open rendasua/i);
  });

  it('still declines the pending order when the latest prompt is a new order', async () => {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [{ id: 'u1', business: { id: 'b1' }, location_delegations: [] }],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({
        notification_events: [
          { entity_id: 'o1', notification_type: 'order.created' },
        ],
      })
      .mockResolvedValueOnce({
        orders: [ownerOrder({ fulfillment_timing: 'asap' })],
      });
    orders.cancelOrder.mockResolvedValue({ success: true });
    const result = await service.handleAction({
      fromPhone: '237600000000',
      action: 'DECLINE',
    });
    expect(orders.cancelOrder).toHaveBeenCalled();
    expect(notifications.notifyClientOrderNotReady).not.toHaveBeenCalled();
    expect(result.message).toMatch(/declined/i);
  });

  function queueOwnerConfirm(preferredLanguage?: string | null) {
    hasura.executeQuery
      .mockResolvedValueOnce({
        users: [
          {
            id: 'u1',
            preferred_language: preferredLanguage ?? null,
            business: { id: 'b1' },
            location_delegations: [],
          },
        ],
      })
      .mockResolvedValueOnce({ orders: [{ id: 'o1' }] })
      .mockResolvedValueOnce({ notification_events: [] })
      .mockResolvedValueOnce({ orders: [ownerOrder()] });
  }
});

function phoneUnconfirmedException(): HttpException {
  return new HttpException(
    {
      success: false,
      error: 'MOBILE_MONEY_PHONE_UNCONFIRMED',
      message:
        'Confirm that your mobile money number can receive payments before accepting this order.',
    },
    HttpStatus.BAD_REQUEST
  );
}

function ownerOrder(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    id: 'o1',
    order_number: 'ORD-1',
    business_id: 'b1',
    business_location_id: 'loc1',
    fulfillment_timing: 'asap',
    fulfillment_method: 'pickup',
    acceptance_state: 'awaiting_acceptance',
    delivery_time_windows: [],
    ...overrides,
  };
}

function boundPendingOrder(id: string, orderNumber: string) {
  return {
    id,
    order_number: orderNumber,
    current_status: 'pending',
    acceptance_state: 'awaiting_acceptance',
    business_id: 'b1',
    business_location_id: 'loc1',
    fulfillment_timing: 'asap',
    fulfillment_method: 'pickup',
    delivery_time_windows: [],
    business_location: {
      id: 'loc1',
      business_id: 'b1',
      order_alert_phone: null,
      business: { user_id: 'u1' },
    },
  };
}
