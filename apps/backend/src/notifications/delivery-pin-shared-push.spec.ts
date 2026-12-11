const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService(pushEnabled = true) {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = {
    get: (key: string) => (key === 'push' ? { enabled: pushEnabled } : undefined),
  };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.getUserRowForEmail = jest.fn(async () => ({ preferred_language: 'en' }));
  return service;
}

const delivery = {
  recipientUserId: 'agent-user',
  orderId: 'o1',
  orderNumber: '100',
  senderName: 'Ada',
  messageId: 'm1',
  fulfillmentMethod: null as string | null,
  persona: 'agent',
};

describe('sendDeliveryPinSharedPush', () => {
  it('does not push a pickup PIN, even when push is enabled', async () => {
    const service = makeService();
    await service.sendDeliveryPinSharedPush({
      ...delivery,
      recipientUserId: 'biz-user',
      fulfillmentMethod: 'pickup',
      persona: 'business',
    });
    expect(service.sendPushNotificationByUserId).not.toHaveBeenCalled();
    expect(service.getUserRowForEmail).not.toHaveBeenCalled();
  });

  it('still pushes a delivery PIN when the method is missing or delivery', async () => {
    const service = makeService();
    await service.sendDeliveryPinSharedPush(delivery);
    expect(service.sendPushNotificationByUserId).toHaveBeenCalledWith(
      'agent-user',
      'Delivery PIN shared',
      'Ada shared the delivery PIN for order 100',
      expect.objectContaining({
        url: '/orders/o1/messages?highlight=m1',
        orderId: 'o1',
        orderNumber: '100',
        messageId: 'm1',
        type: 'order_delivery_pin_shared',
        persona: 'agent',
      })
    );

    service.getUserRowForEmail.mockResolvedValue({ preferred_language: 'fr' });
    await service.sendDeliveryPinSharedPush({
      ...delivery,
      fulfillmentMethod: 'delivery',
      senderName: '  ',
    });
    const french = service.sendPushNotificationByUserId.mock.calls[1];
    expect(french[1]).toBe('Code PIN de livraison partagé');
    expect(french[2]).toBe(
      'Le client a partagé le code PIN de livraison pour la commande 100'
    );
    expect(`${french[1]} ${french[2]}`).not.toMatch(/pickup|retrait/i);
  });

  it('uses French when the recipient has no language, and English only when asked', async () => {
    const service = makeService();
    service.getUserRowForEmail.mockResolvedValue({ preferred_language: '  ' });
    await service.sendDeliveryPinSharedPush({ ...delivery, senderName: '' });
    expect(service.sendPushNotificationByUserId.mock.calls[0][1]).toBe(
      'Code PIN de livraison partagé'
    );
    expect(service.sendPushNotificationByUserId.mock.calls[0][2]).toContain('Le client');
  });

  it('skips a blank recipient and a disabled push channel', async () => {
    const enabled = makeService();
    await enabled.sendDeliveryPinSharedPush({ ...delivery, recipientUserId: '   ' });
    expect(enabled.getUserRowForEmail).not.toHaveBeenCalled();
    expect(enabled.sendPushNotificationByUserId).not.toHaveBeenCalled();

    const disabled = makeService(false);
    await disabled.sendDeliveryPinSharedPush(delivery);
    expect(disabled.getUserRowForEmail).not.toHaveBeenCalled();
    expect(disabled.sendPushNotificationByUserId).not.toHaveBeenCalled();
  });

  it('swallows a push failure so the chat message still stands', async () => {
    const service = makeService();
    service.sendPushNotificationByUserId.mockRejectedValue(new Error('expo down'));
    await expect(service.sendDeliveryPinSharedPush(delivery)).resolves.toBeUndefined();
    expect(service.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('sendDeliveryPinSharedPush failed for order 100')
    );
  });
});
