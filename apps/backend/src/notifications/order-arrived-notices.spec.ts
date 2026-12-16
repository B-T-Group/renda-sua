const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService(
  pushEnabled = true,
  delegates: Array<string | { userId: string; preferredLanguage?: string | null }> = []
) {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: pushEnabled }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.hasuraSystemService = {
    executeMutation: jest.fn(async () => ({ insert_user_messages_one: { id: 'm1' } })),
  };
  service.listOrderManagerDelegates = jest.fn(async () =>
    delegates.map((d) =>
      typeof d === 'string'
        ? { userId: d, preferredLanguage: null }
        : { userId: d.userId, preferredLanguage: d.preferredLanguage ?? null }
    )
  );
  return service;
}

const params = {
  orderId: 'o1',
  orderNumber: '70755812',
  arrivedAt: '2026-12-09T20:00:00.000Z',
  table: 'T4',
  clientFirstName: 'Jean',
  clientLastName: 'Dupont',
  businessUserId: 'biz-user',
  businessLocationId: 'loc1',
  businessPreferredLanguage: 'en',
};

describe('sendClientArrivedNotices', () => {
  it('pushes the owner with the table in the title and writes an in-app entry', async () => {
    const service = makeService();
    await service.sendClientArrivedNotices(params);
    const [userId, title, body, data] = service.sendPushNotificationByUserId.mock.calls[0];
    expect(userId).toBe('biz-user');
    expect(title).toBe('Jean Dupont has arrived');
    expect(body).toBe('Reserved for table T4 · Order #70755812');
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
        message: 'Jean Dupont has arrived. Reserved for table T4 · Order #70755812',
        notice_idempotency_key: 'order-arrived:o1:biz-user:2026-12-09T20:00:00.000Z',
      })
    );
    expect(vars.object.message_payload).toEqual(
      expect.objectContaining({ path: '/orders/o1', event: 'order_client_arrived', table: 'T4' })
    );
  });

  it('uses the owner language and leaves the table out when there is none', async () => {
    const service = makeService();
    await service.sendClientArrivedNotices({
      ...params,
      table: null,
      businessPreferredLanguage: 'fr',
    });
    const [, title, body, data] = service.sendPushNotificationByUserId.mock.calls[0];
    expect(title).toBe('Votre client Jean Dupont est là');
    expect(body).toBe('Commande sur place n° 70755812');
    expect(data).not.toHaveProperty('table');
  });

  it('renders each recipient in their own language (owner FR, delegate EN)', async () => {
    const service = makeService(true, [{ userId: 'del-1', preferredLanguage: 'en' }]);
    await service.sendClientArrivedNotices({ ...params, businessPreferredLanguage: 'fr' });
    const calls = service.sendPushNotificationByUserId.mock.calls;
    expect(calls[0][0]).toBe('biz-user');
    expect(calls[0][1]).toBe('Votre client Jean Dupont est là');
    expect(calls[0][2]).toBe('Table réservée\u00A0: T4 · Commande n° 70755812');
    expect(calls[1][0]).toBe('del-1');
    expect(calls[1][1]).toBe('Jean Dupont has arrived');
    expect(calls[1][2]).toBe('Reserved for table T4 · Order #70755812');
    // The in-app entries follow the same per-recipient language.
    const inApp = service.hasuraSystemService.executeMutation.mock.calls.map(
      (c: any[]) => [c[1].object.user_id, c[1].object.message]
    );
    expect(inApp).toEqual([
      ['biz-user', 'Votre client Jean Dupont est là. Table réservée\u00A0: T4 · Commande n° 70755812'],
      ['del-1', 'Jean Dupont has arrived. Reserved for table T4 · Order #70755812'],
    ]);
  });

  it('renders owner EN and delegate FR the other way round', async () => {
    const service = makeService(true, [{ userId: 'del-1', preferredLanguage: 'fr-CA' }]);
    await service.sendClientArrivedNotices(params);
    const titles = service.sendPushNotificationByUserId.mock.calls.map((c: any[]) => c[1]);
    expect(titles).toEqual(['Jean Dupont has arrived', 'Votre client Jean Dupont est là']);
  });

  it('falls back to the default language when a recipient has none', async () => {
    const service = makeService(true, ['del-1']);
    await service.sendClientArrivedNotices({ ...params, businessPreferredLanguage: null });
    const titles = service.sendPushNotificationByUserId.mock.calls.map((c: any[]) => c[1]);
    // normalizeLanguage's default (fr) applies to both.
    expect(titles).toEqual(['Votre client Jean Dupont est là', 'Votre client Jean Dupont est là']);
  });

  it('falls back to "Your client" when the client has no name', async () => {
    const service = makeService();
    await service.sendClientArrivedNotices({
      ...params,
      clientFirstName: null,
      clientLastName: undefined,
    });
    expect(service.sendPushNotificationByUserId.mock.calls[0][1]).toBe('Your client has arrived');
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
