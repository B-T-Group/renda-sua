const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService() {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: true }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.sendPushNotificationByEmail = jest.fn(async () => undefined);
  service.hasuraSystemService = {
    executeMutation: jest.fn(async () => ({ insert_user_messages_one: { id: 'm1' } })),
  };
  return service;
}

function makeStatusChangeService() {
  const service = makeService();
  service.orchestrateOrderStatusWhatsApp = jest.fn(async () => new Set<string>());
  service.notifyClientOrderStatusEmailOrSms = jest.fn(async () => undefined);
  service.shouldUsePushOnlyForUser = jest.fn(async () => true);
  service.fanOutOrderStatusToDelegates = jest.fn(async () => undefined);
  return service;
}

// Same user owns the business and placed the order (DEV test account).
const sameAccount = {
  orderId: 'o1',
  orderNumber: '11403387',
  orderStatus: 'confirmed',
  clientUserId: 'same-user',
  businessUserId: 'same-user',
  clientEmail: 'same@example.com',
  businessEmail: 'same@example.com',
  businessName: 'Demo CA Business',
  clientPreferredLanguage: 'en',
  fulfillmentMethod: 'pickup',
  isCookedFoodPickup: true,
  readyInMinutes: 30,
  eatIn: true,
  tableLabel: 'T4',
} as any;

describe('client confirmed push when the client is the business actor', () => {
  it('still pushes the client once, with the existing confirm copy and table title', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(sameAccount, 'same-user');
    const calls = service.sendPushNotificationByUserId.mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('same-user');
    expect(calls[0][3]).toEqual(expect.objectContaining({ persona: 'client' }));
    expect(calls[0][1]).toBe('Table T4 is reserved for you at Demo CA Business');
    expect(calls[0][2]).toBe(
      'Order 11403387 confirmed. Ready in about 30 minutes.'
    );
  });

  it('uses the client preferred language (FR)', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...sameAccount, clientPreferredLanguage: 'fr' },
      'same-user'
    );
    const calls = service.sendPushNotificationByUserId.mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe('La table T4 vous est réservée chez Demo CA Business');
    expect(calls[0][2]).toBe(
      'Commande 11403387 confirmée. Prête dans environ 30 minutes.'
    );
  });

  it('still drops the business entry when the business user confirmed', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...sameAccount, businessUserId: 'biz-user', businessEmail: 'biz@example.com' },
      'biz-user'
    );
    const users = service.sendPushNotificationByUserId.mock.calls.map(
      (c: any[]) => c[0]
    );
    expect(users).toEqual(['same-user']);
  });

  it('pushes client and business when a third user (delegate) confirmed', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...sameAccount, businessUserId: 'biz-user', businessEmail: 'biz@example.com' },
      'delegate-user'
    );
    const personas = service.sendPushNotificationByUserId.mock.calls
      .map((c: any[]) => c[3]?.persona)
      .sort();
    expect(personas).toEqual(['business', 'client']);
  });
});

describe('client confirmed email fallback and in-app table notice', () => {
  it('emails the same-account client when the confirm push did not deliver', async () => {
    const service = makeStatusChangeService();
    service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 0 }));
    await service.sendOrderStatusChangeNotifications(sameAccount, 'pending', {
      actorUserId: 'same-user',
    });
    expect(service.notifyClientOrderStatusEmailOrSms).toHaveBeenCalledTimes(1);
    expect(service.notifyClientOrderStatusEmailOrSms.mock.calls[0][1]).toBe(
      'order_confirmed'
    );
  });

  it('writes the in-app confirm table notice for the same-account client', async () => {
    const service = makeStatusChangeService();
    await service.sendOrderStatusChangeNotifications(sameAccount, 'pending', {
      actorUserId: 'same-user',
    });
    const inApp = service.hasuraSystemService.executeMutation.mock.calls.filter(
      (c: any[]) => c[1]?.object?.notice_idempotency_key === 'order-table:o1:confirm'
    );
    expect(inApp).toHaveLength(1);
    expect(inApp[0][1].object.user_id).toBe('same-user');
  });

  it('does not email the same-account client for a status that keeps the old actor rule', async () => {
    const service = makeStatusChangeService();
    service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 0 }));
    await service.sendOrderStatusChangeNotifications(
      { ...sameAccount, orderStatus: 'preparing' },
      'confirmed',
      { actorUserId: 'same-user' }
    );
    expect(service.notifyClientOrderStatusEmailOrSms).not.toHaveBeenCalled();
  });
});
