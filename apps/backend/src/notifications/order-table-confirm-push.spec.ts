const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService(pushEnabled = true) {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: pushEnabled }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.sendPushNotificationByEmail = jest.fn(async () => undefined);
  service.hasuraSystemService = {
    executeMutation: jest.fn(async () => ({ insert_user_messages_one: { id: 'm1' } })),
  };
  return service;
}

const data = {
  orderId: 'o1',
  orderNumber: 'ORD-1',
  orderStatus: 'confirmed',
  clientUserId: 'client-user',
  businessUserId: 'biz-user',
  businessName: 'Chez Mama Ngo',
  clientPreferredLanguage: 'fr',
  fulfillmentMethod: 'pickup',
  fulfillmentTiming: 'asap',
  isCookedFoodPickup: true,
  readyInMinutes: 30,
  paymentStatus: 'paid',
  tableLabel: 'T4',
} as any;

describe('confirm push with a table', () => {
  it('leads the client confirm title with the table and business', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(data, 'delegate-user');
    const calls = service.sendPushNotificationByUserId.mock.calls;
    const client = calls.find((c: any[]) => c[0] === 'client-user');
    const business = calls.find((c: any[]) => c[0] === 'biz-user');
    expect(client[1]).toBe('La table T4 vous est réservée chez Chez Mama Ngo');
    expect(client[2]).toBe('Commande ORD-1 confirmée. Prête dans environ 30 minutes.');
    expect(client[3]).toEqual(expect.objectContaining({ table: 'T4' }));
    expect(business[1]).not.toContain('table');
    expect(business[2]).not.toContain('table');
  });

  it('leaves the confirm push alone without a table', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus({ ...data, tableLabel: null }, 'delegate-user');
    const client = service.sendPushNotificationByUserId.mock.calls.find(
      (c: any[]) => c[0] === 'client-user'
    );
    expect(client[1]).toBe('Commande confirmée');
    expect(client[2]).toBe('Commande ORD-1 confirmée. Prête dans environ 30 minutes.');
  });

  it('writes one in-app confirm notice per order (idempotency key)', async () => {
    const service = makeService();
    await service.writeConfirmTableInApp({ ...data, clientPreferredLanguage: 'en' });
    const [, vars] = service.hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.object).toEqual(
      expect.objectContaining({
        user_id: 'client-user',
        entity_type: 'order',
        entity_id: 'o1',
        message_type: 'ORDER_TABLE_ASSIGNED',
        message:
          'Table T4 is reserved for you at Chez Mama Ngo. Order ORD-1 confirmed. Ready in about 30 minutes.',
        notice_idempotency_key: 'order-table:o1:confirm',
      })
    );
  });

  it('skips the in-app confirm notice without a table', async () => {
    const service = makeService();
    await service.writeConfirmTableInApp({ ...data, tableLabel: '  ' });
    expect(service.hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('sends the changed push and writes the in-app notice', async () => {
    const service = makeService();
    await service.sendOrderTablePush({
      clientUserId: 'client-user',
      orderId: 'o1',
      orderNumber: 'ORD-1',
      table: 'T6',
      previousTable: 'T4',
      businessName: 'Chez Mama Ngo',
      changed: true,
      preferredLanguage: 'en',
    });
    expect(service.sendPushNotificationByUserId).toHaveBeenCalledWith(
      'client-user',
      'Your table changed: Table T6 at Chez Mama Ngo',
      'Order ORD-1 is now at Table T6 instead of Table T4.',
      expect.objectContaining({ event: 'order_table_changed', orderId: 'o1', table: 'T6' }),
      expect.objectContaining({ channelId: 'order_updates' })
    );
    const [, vars] = service.hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.object.message_type).toBe('ORDER_TABLE_CHANGED');
    expect(vars.object.notice_idempotency_key).toBeUndefined();
  });

  it('still writes the in-app notice when push is off', async () => {
    const service = makeService(false);
    await service.sendOrderTablePush({
      clientUserId: 'client-user',
      orderId: 'o1',
      orderNumber: 'ORD-1',
      table: '5',
      changed: false,
      preferredLanguage: 'fr',
    });
    expect(service.sendPushNotificationByUserId).not.toHaveBeenCalled();
    const [, vars] = service.hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.object.message).toBe(
      'La table 5 vous est réservée. Pour la commande ORD-1. Installez-vous à cette table à votre arrivée.'
    );
  });

  it('never throws when the in-app write fails', async () => {
    const service = makeService();
    service.hasuraSystemService.executeMutation = jest.fn(async () => {
      throw new Error('boom');
    });
    await expect(
      service.sendOrderTablePush({
        clientUserId: 'client-user',
        orderId: 'o1',
        orderNumber: 'ORD-1',
        table: '5',
        changed: false,
      })
    ).resolves.toBeUndefined();
    expect(service.sendPushNotificationByUserId).toHaveBeenCalled();
  });
});
