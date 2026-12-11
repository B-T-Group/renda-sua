import { MessageCreatedListener } from './message-created.listener';
import type { MessageCreatedEvent } from './messaging.types';

function pinEvent(fulfillmentMethod: string | null): MessageCreatedEvent {
  return {
    messageId: 'm1',
    orderId: 'o1',
    orderNumber: '100',
    senderUserId: 'client-user',
    senderPersona: 'client',
    senderName: 'Ada',
    mentionedUserId: 'agent-user',
    recipients: [],
    messageType: 'DELIVERY_PIN',
    fulfillmentMethod,
  };
}

function harness(
  recipients: Array<{ id: string; recipient_user_id: string; recipient_type: string }> | null
) {
  const notifications = {
    sendDeliveryPinSharedPush: jest.fn(async () => undefined),
    sendQuickMessagePush: jest.fn(),
    sendMentionPush: jest.fn(),
    sendNewOrderMessagePush: jest.fn(),
  };
  const hasura = {
    executeQuery: jest.fn(async () => ({ message_recipients: recipients })),
    executeMutation: jest.fn(async () => ({
      update_message_recipients_by_pk: { id: 'r1' },
    })),
  };
  const listener = new MessageCreatedListener(notifications as any, hasura as any);
  return { listener, notifications, hasura };
}

describe('MessageCreatedListener delivery PIN', () => {
  it('routes a pickup PIN event through the pin push and still marks it notified', async () => {
    const { listener, notifications, hasura } = harness([
      { id: 'r1', recipient_user_id: 'biz-user', recipient_type: 'business' },
    ]);
    await listener.handleMessageCreated(pinEvent('pickup'));
    expect(notifications.sendDeliveryPinSharedPush).toHaveBeenCalledWith({
      recipientUserId: 'biz-user',
      orderId: 'o1',
      orderNumber: '100',
      senderName: 'Ada',
      messageId: 'm1',
      fulfillmentMethod: 'pickup',
      persona: 'business',
    });
    expect(notifications.sendNewOrderMessagePush).not.toHaveBeenCalled();
    expect(notifications.sendMentionPush).not.toHaveBeenCalled();
    expect(notifications.sendQuickMessagePush).not.toHaveBeenCalled();
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('notified_at'),
      expect.objectContaining({ id: 'r1' })
    );
  });

  it('pushes a delivery PIN to the agent', async () => {
    const { listener, notifications } = harness([
      { id: 'r1', recipient_user_id: 'agent-user', recipient_type: 'agent' },
    ]);
    await listener.handleMessageCreated(pinEvent('delivery'));
    expect(notifications.sendDeliveryPinSharedPush).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'agent-user',
        fulfillmentMethod: 'delivery',
        persona: 'agent',
      })
    );
    expect(notifications.sendNewOrderMessagePush).not.toHaveBeenCalled();
  });

  it('does not mark a recipient notified when the pin push throws', async () => {
    const { listener, notifications, hasura } = harness([
      { id: 'r1', recipient_user_id: 'agent-user', recipient_type: 'agent' },
    ]);
    notifications.sendDeliveryPinSharedPush.mockRejectedValue(new Error('push down'));
    await expect(listener.handleMessageCreated(pinEvent('delivery'))).resolves.toBeUndefined();
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('does nothing when the recipient query fails or returns null', async () => {
    const failed = harness([]);
    failed.hasura.executeQuery.mockRejectedValue(new Error('hasura down'));
    await expect(failed.listener.handleMessageCreated(pinEvent('delivery'))).resolves.toBeUndefined();
    expect(failed.notifications.sendDeliveryPinSharedPush).not.toHaveBeenCalled();

    const empty = harness(null);
    await expect(empty.listener.handleMessageCreated(pinEvent(null))).resolves.toBeUndefined();
    expect(empty.notifications.sendDeliveryPinSharedPush).not.toHaveBeenCalled();
    expect(empty.hasura.executeMutation).not.toHaveBeenCalled();
  });
});
