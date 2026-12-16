import { HttpException, HttpStatus } from '@nestjs/common';
import { DeliveryPinShareService } from './delivery-pin-share.service';
import type { OrderMessage } from '../messaging.types';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('DeliveryPinShareService', () => {
  it('authorizes each caller before coalescing PIN share requests', async () => {
    const legitimateClient = {
      id: 'client-user-1',
      user_type_id: 'client', active_persona: 'client',
      client: { id: 'client-1' },
    };
    const otherClient = {
      id: 'client-user-2',
      user_type_id: 'client', active_persona: 'client',
      client: { id: 'client-2' },
    };
    const hasuraUserService = {
      getUser: jest
        .fn()
        .mockResolvedValueOnce(legitimateClient)
        .mockResolvedValueOnce(otherClient),
    };
    const order = {
      id: 'order-1',
      order_number: 'ORD-1',
      business_id: 'business-1',
      client_id: 'client-1',
      assigned_agent_id: 'agent-1',
      client: { user_id: legitimateClient.id },
    };
    const messagingService = {
      loadOrderForMessagingPublic: jest.fn().mockResolvedValue(order),
      assertMessagingAccess: jest.fn().mockResolvedValue(undefined),
    };
    const service = new DeliveryPinShareService(
      hasuraUserService as any,
      {} as any,
      messagingService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    const started = deferred<void>();
    const result = deferred<OrderMessage>();
    const sharedMessage = {
      id: 'message-1',
      user_id: legitimateClient.id,
      entity_type: 'order',
      entity_id: order.id,
      message: 'PIN shared',
      created_at: '2026-07-19T00:00:00.000Z',
      updated_at: '2026-07-19T00:00:00.000Z',
      structured_content: { pin: '1234' },
    };
    const shareOnce = jest
      .spyOn(service as any, 'shareDeliveryPinOnce')
      .mockImplementation(() => {
        started.resolve(undefined);
        return result.promise;
      });

    const legitimateRequest = service.shareDeliveryPin(order.id);
    await started.promise;

    let attackerError: unknown;
    try {
      await service.shareDeliveryPin(order.id);
    } catch (error: any) {
      attackerError = error;
    }

    expect(attackerError).toBeInstanceOf(HttpException);
    expect((attackerError as HttpException).getStatus()).toBe(
      HttpStatus.FORBIDDEN
    );
    expect(shareOnce).toHaveBeenCalledTimes(1);

    result.resolve(sharedMessage);
    await expect(legitimateRequest).resolves.toBe(sharedMessage);
  });

  it('refuses a pickup PIN share before reading the PIN or using the rate limit', async () => {
    const previous = process.env.DELIVERY_PIN_MESSAGING_ENABLED;
    process.env.DELIVERY_PIN_MESSAGING_ENABLED = 'true';
    try {
      const { service, deliveryPin, hasura, loadOrder } = pinShareHarness();
      const pickup = pinOrder('pickup');
      const delivery = { ...pinOrder('delivery'), delivery_pin_hash: null };
      const refusePickup = () =>
        expect(service.shareDeliveryPin('order-1')).rejects.toMatchObject({
          status: HttpStatus.BAD_REQUEST,
          response:
            'Pickup PIN sharing is no longer available. Complete the pickup in the app.',
        });
      loadOrder
        .mockResolvedValueOnce(pickup)
        .mockResolvedValueOnce(pickup)
        .mockResolvedValueOnce(pickup)
        .mockResolvedValueOnce(delivery);

      await refusePickup();
      await refusePickup();
      await refusePickup();

      await expect(service.shareDeliveryPin('order-1')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
        response: 'Delivery PIN is not used for this order. Confirm receipt in the app.',
      });
      expect(deliveryPin.getPinForClient).not.toHaveBeenCalled();
      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(hasura.executeQuery).not.toHaveBeenCalled();
    } finally {
      restorePinMessagingFlag(previous);
    }
  });

  it('still reads the delivery PIN for a delivery order', async () => {
    const previous = process.env.DELIVERY_PIN_MESSAGING_ENABLED;
    process.env.DELIVERY_PIN_MESSAGING_ENABLED = 'true';
    try {
      const { service, deliveryPin, hasura, loadOrder } = pinShareHarness();
      loadOrder.mockResolvedValue(pinOrder('delivery'));
      deliveryPin.getPinForClient.mockResolvedValue(null);

      await expect(service.shareDeliveryPin('order-1')).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
        response: 'Delivery PIN is not available for this order',
      });
      expect(deliveryPin.getPinForClient).toHaveBeenCalledWith('order-1');
      expect(hasura.executeMutation).not.toHaveBeenCalled();
    } finally {
      restorePinMessagingFlag(previous);
    }
  });
});

function restorePinMessagingFlag(previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env.DELIVERY_PIN_MESSAGING_ENABLED;
    return;
  }
  process.env.DELIVERY_PIN_MESSAGING_ENABLED = previous;
}

function pinOrder(method: 'pickup' | 'delivery') {
  return {
    id: 'order-1',
    order_number: 'ORD-1',
    current_status: 'ready_for_pickup',
    fulfillment_method: method,
    delivery_pin_hash: 'hash',
    business_id: 'business-1',
    client_id: 'client-1',
    assigned_agent_id: 'agent-1',
    assigned_agent: { user_id: 'agent-user' },
    client: { user_id: 'client-user-1' },
  };
}

function pinShareHarness() {
  const client = {
    id: 'client-user-1',
    user_type_id: 'client',
    active_persona: 'client',
    client: { id: 'client-1' },
  };
  const deliveryPin = { getPinForClient: jest.fn() };
  const hasura = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const loadOrder = jest.fn();
  const service = new DeliveryPinShareService(
    { getUser: jest.fn().mockResolvedValue(client) } as any,
    hasura as any,
    {
      loadOrderForMessagingPublic: loadOrder,
      assertMessagingAccess: jest.fn().mockResolvedValue(undefined),
    } as any,
    deliveryPin as any,
    {} as any,
    {} as any,
    { emit: jest.fn() } as any,
    {} as any
  );
  return { service, deliveryPin, hasura, loadOrder };
}
