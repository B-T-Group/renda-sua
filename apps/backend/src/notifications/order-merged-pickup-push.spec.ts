const { NotificationsService } = jest.requireActual('./notifications.service');

function makeService() {
  const service = Object.create(NotificationsService.prototype) as any;
  service.configService = { get: () => ({ enabled: true }) };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.sendPushNotificationByUserId = jest.fn(async () => ({ webSent: 0, expoSent: 1 }));
  service.sendPushNotificationByEmail = jest.fn(async () => undefined);
  return service;
}

const base = {
  orderId: 'o1',
  orderNumber: '27000001',
  orderStatus: 'out_for_delivery',
  clientUserId: 'client-user',
  businessUserId: 'business-user',
  clientEmail: 'client@example.com',
  businessEmail: 'business@example.com',
  clientPreferredLanguage: 'en',
  businessPreferredLanguage: 'en',
  fulfillmentMethod: 'delivery',
} as any;

const call = (service: any, userId: string) =>
  service.sendPushNotificationByUserId.mock.calls.find((c: any[]) => c[0] === userId);

describe('merged pickup push (pickup continues to out for delivery)', () => {
  it('tells the client the order is on the way and the business it was picked up', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(base, 'agent-user', 'picked_up');
    expect(call(service, 'client-user').slice(1, 3)).toEqual([
      'Your order is on the way',
      'The courier picked up order 27000001 and is heading to you.',
    ]);
    expect(call(service, 'business-user').slice(1, 3)).toEqual([
      'Order picked up by courier',
      'The courier picked up order 27000001 and is on the way to the client.',
    ]);
  });

  it('uses French copy for French recipients', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...base, clientPreferredLanguage: 'fr', businessPreferredLanguage: 'fr' },
      'agent-user',
      'picked_up'
    );
    expect(call(service, 'client-user')[1]).toBe('Votre commande est en route');
    expect(call(service, 'business-user')[1]).toBe('Commande récupérée par le livreur');
  });

  it('keeps the shared copy when the order came from in transit (older flow)', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(base, 'agent-user', 'in_transit');
    expect(call(service, 'client-user')[1]).toBe('Order out for delivery');
  });

  it('keeps the shared copy for store pickup orders', async () => {
    const service = makeService();
    await service.sendPushForOrderStatus(
      { ...base, fulfillmentMethod: 'pickup' },
      'agent-user',
      'picked_up'
    );
    expect(call(service, 'client-user')[1]).toBe('Order out for delivery');
  });
});
