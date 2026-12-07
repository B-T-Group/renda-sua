const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService() {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: true }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.sendPushNotificationByEmail = jest.fn(async () => undefined);
  return service;
}

const data = {
  orderId: 'o1',
  orderNumber: 'ORD-1',
  orderStatus: 'confirmed',
  clientUserId: 'client-user',
  businessUserId: 'biz-user',
  clientPreferredLanguage: 'fr',
  fulfillmentMethod: 'pickup',
  fulfillmentTiming: 'asap',
  isCookedFoodPickup: true,
  readyInMinutes: 30,
  paymentStatus: 'paid',
  tableLabel: 'T4',
} as any;

describe('confirm push with a table', () => {
  it('adds the table to the client confirm push only', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(data, 'delegate-user');
    const calls = service.sendPushNotificationByUserId.mock.calls;
    const client = calls.find((c: any[]) => c[0] === 'client-user');
    const business = calls.find((c: any[]) => c[0] === 'biz-user');
    expect(client[2]).toBe(
      'Commande ORD-1 confirmée. Prête dans environ 30 minutes. Votre table\u00A0: T4.'
    );
    expect(business[2]).not.toContain('table');
  });

  it('leaves the confirm push alone without a table', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus({ ...data, tableLabel: null }, 'delegate-user');
    const client = service.sendPushNotificationByUserId.mock.calls.find(
      (c: any[]) => c[0] === 'client-user'
    );
    expect(client[2]).toBe('Commande ORD-1 confirmée. Prête dans environ 30 minutes.');
  });

  it('sends the assign push with the order_updates channel', async () => {
    const service = makeService();
    await service.sendOrderTablePush({
      clientUserId: 'client-user',
      orderId: 'o1',
      orderNumber: 'ORD-1',
      table: 'T6',
      changed: true,
      preferredLanguage: 'en',
    });
    expect(service.sendPushNotificationByUserId).toHaveBeenCalledWith(
      'client-user',
      'Your table: T6',
      'Your table for order ORD-1 changed.',
      expect.objectContaining({ event: 'order_table_changed', orderId: 'o1' }),
      expect.objectContaining({ channelId: 'order_updates' })
    );
  });
});
