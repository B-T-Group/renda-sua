const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService() {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: true }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.sendPushNotificationByEmail = jest.fn(async () => undefined);
  return service;
}

// Same user owns the business and placed the order (DEV test account).
const base = {
  orderId: 'o1',
  orderNumber: '11403387',
  orderStatus: 'ready_for_pickup',
  clientUserId: 'same-user',
  businessUserId: 'same-user',
  businessName: 'Demo CA Business',
  clientPreferredLanguage: 'en',
  fulfillmentMethod: 'pickup',
  isCookedFoodPickup: true,
  paymentTiming: 'pay_now',
  eatIn: true,
  tableLabel: '6',
} as any;

describe('client ready push', () => {
  it('still pushes the client when the same user (business) marked the order ready', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(base, 'same-user');
    const calls = service.sendPushNotificationByUserId.mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('same-user');
    expect(calls[0][1]).toBe('Your food is ready');
    expect(calls[0][2]).toBe(
      'Your order 11403387 is ready. It will be served at Table 6.'
    );
  });

  it('eat-in ready in the client language (FR), no table', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...base, clientPreferredLanguage: 'fr', tableLabel: null },
      'business-other'
    );
    const client = service.sendPushNotificationByUserId.mock.calls.find(
      (c: any[]) => c[3]?.persona === 'client'
    );
    expect(client[1]).toBe('Votre plat est prêt');
    expect(client[2]).toBe(
      'Votre commande 11403387 est prête. Elle sera servie à votre table.'
    );
  });

  it('pickup (not eat-in) says ready to collect', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...base, eatIn: false, tableLabel: null },
      'business-other'
    );
    const client = service.sendPushNotificationByUserId.mock.calls.find(
      (c: any[]) => c[3]?.persona === 'client'
    );
    expect(client[1]).toBe('Your order is ready');
    expect(client[2]).toBe('Your order 11403387 is ready to collect.');
  });

  it('keeps the old actor rule for other statuses (confirmed)', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...base, orderStatus: 'confirmed' },
      'same-user'
    );
    expect(service.sendPushNotificationByUserId).not.toHaveBeenCalled();
  });

  it('delivery ready keeps the shared copy (client still told when same account)', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...base, fulfillmentMethod: 'delivery', eatIn: false },
      'same-user'
    );
    const calls = service.sendPushNotificationByUserId.mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe('Ready for pickup');
  });
});
