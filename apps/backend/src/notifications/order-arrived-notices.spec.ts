const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService(pushEnabled = true, delegates: string[] = []) {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: pushEnabled }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.hasuraSystemService = {
    executeMutation: jest.fn(async () => ({ insert_user_messages_one: { id: 'm1' } })),
  };
  service.listOrderManagerDelegates = jest.fn(async () =>
    delegates.map((userId) => ({ userId }))
  );
  return service;
}

const params = {
  orderId: 'o1',
  orderNumber: 'ORD-1',
  arrivedAt: '2026-12-09T20:00:00.000Z',
  table: 'T4',
  businessUserId: 'biz-user',
  businessLocationId: 'loc1',
  preferredLanguage: 'en',
};

describe('sendClientArrivedNotices', () => {
  it('pushes the owner with the table in the title and writes an in-app entry', async () => {
    const service = makeService();
    await service.sendClientArrivedNotices(params);
    const [userId, title, body, data] = service.sendPushNotificationByUserId.mock.calls[0];
    expect(userId).toBe('biz-user');
    expect(title).toBe('Client has arrived · Table T4');
    expect(body).toBe('Order ORD-1: the client is at their table.');
    expect(data).toEqual(
      expect.objectContaining({
        url: '/orders/o1',
        event: 'order_client_arrived',
        persona: 'business',
        table: 'T4',
      })
    );
    const [, vars] = service.hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.object).toEqual(
      expect.objectContaining({
        user_id: 'biz-user',
        entity_type: 'order',
        entity_id: 'o1',
        message_type: 'ORDER_CLIENT_ARRIVED',
        message: 'Client has arrived · Table T4. Order ORD-1: the client is at their table.',
        notice_idempotency_key: 'order-arrived:o1:biz-user:2026-12-09T20:00:00.000Z',
      })
    );
    expect(vars.object.message_payload).toEqual(
      expect.objectContaining({ path: '/orders/o1', event: 'order_client_arrived', table: 'T4' })
    );
  });

  it('uses the business language and leaves the table out when there is none', async () => {
    const service = makeService();
    await service.sendClientArrivedNotices({ ...params, table: null, preferredLanguage: 'fr' });
    const [, title, body, data] = service.sendPushNotificationByUserId.mock.calls[0];
    expect(title).toBe('Le client est arrivé');
    expect(body).toBe('Commande ORD-1\u00A0: le client est sur place.');
    expect(data).not.toHaveProperty('table');
  });

  it('also notifies order-manager delegates, with their own link, once each', async () => {
    const service = makeService(true, ['biz-user', 'del-1']);
    await service.sendClientArrivedNotices(params);
    const pushed = service.sendPushNotificationByUserId.mock.calls.map((c: any[]) => [c[0], c[3].url, c[3].persona]);
    expect(pushed).toEqual([
      ['biz-user', '/orders/o1', 'business'],
      ['del-1', '/delegate/orders/o1', 'delegate'],
    ]);
    expect(service.hasuraSystemService.executeMutation).toHaveBeenCalledTimes(2);
  });

  it('gives only delegates the location so the app can switch into the right delegation', async () => {
    const service = makeService(true, ['biz-user', 'del-1']);
    await service.sendClientArrivedNotices({ ...params, businessLocationId: 'loc-1' });
    const data = service.sendPushNotificationByUserId.mock.calls.map((c: any[]) => c[3]);
    expect(data[0]).not.toHaveProperty('locationId');
    expect(data[1]).toEqual(expect.objectContaining({ locationId: 'loc-1' }));
  });

  it('still writes the in-app entry when push is off', async () => {
    const service = makeService(false);
    await service.sendClientArrivedNotices(params);
    expect(service.sendPushNotificationByUserId).not.toHaveBeenCalled();
    expect(service.hasuraSystemService.executeMutation).toHaveBeenCalledTimes(1);
  });

  it('never throws, even when the push and the in-app write fail', async () => {
    const service = makeService();
    service.sendPushNotificationByUserId = jest.fn(async () => {
      throw new Error('push down');
    });
    service.hasuraSystemService.executeMutation = jest.fn(async () => {
      throw new Error('db down');
    });
    await expect(service.sendClientArrivedNotices(params)).resolves.toBeUndefined();
  });
});
