// test-setup.ts stubs the service globally; this spec needs the real methods.
const { NotificationsService } = jest.requireActual('./notifications.service');
const proto = NotificationsService.prototype as any;

type Delegate = { userId: string; preferredLanguage: string | null };

function fakeService(delegates: Delegate[]) {
  const self: any = Object.create(proto);
  self.orchestrator = { notify: jest.fn().mockResolvedValue({ attempts: [] }) };
  self.configService = {
    get: jest.fn((key: string) => (key === 'push' ? { enabled: true } : undefined)),
  };
  self.deepLinkService = {
    order: (id: string) => ({
      universal: `https://rendasua.com/app/orders/${id}`,
      app: `rendasua://orders/${id}`,
      path: `/orders/${id}`,
    }),
  };
  self.listOrderManagerDelegates = jest.fn().mockResolvedValue(delegates);
  self.getLocationOrderAlertPhone = jest.fn().mockResolvedValue(null);
  self.getUserPhone = jest.fn().mockResolvedValue(null);
  self.whatsappService = { isConfigured: () => false };
  self.notifyMerchantWithWaFallback = jest.fn().mockResolvedValue(true);
  self.hasRecentOrderCreatedWhatsApp = jest.fn().mockResolvedValue(false);
  self.sendPushNotificationByUserId = jest
    .fn()
    .mockResolvedValue({ webSent: 0, expoSent: 1 });
  self.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
  return self;
}

const OWNER_FR_DELEGATE_EN: Delegate[] = [{ userId: 'del-en', preferredLanguage: 'en' }];

describe('delegate notices use each recipient\'s own language', () => {
  it('ready reminder / mark-ready fan-out: owner FR, delegate EN', async () => {
    const self = fakeService(OWNER_FR_DELEGATE_EN);
    await proto.sendOrderReadyReminderNotifications.call(self, {
      orderId: 'o1',
      orderNumber: '1234',
      itemName: 'Jollof',
      itemCount: 1,
      pickupAt: '2026-12-10T13:00:00.000Z',
      reminderKind: 30,
      businessUserId: 'owner',
      businessLocationId: 'loc',
      preferredLanguage: 'fr',
    });
    const calls = self.orchestrator.notify.mock.calls.map((c: any[]) => c[0]);
    const owner = calls.find((c: any) => c.recipientUserId === 'owner');
    const delegate = calls.find((c: any) => c.recipientUserId === 'del-en');
    expect(owner.locale).toBe('fr');
    expect(delegate.locale).toBe('en');
    expect(owner.channels.push.body).toMatch(/commande/i);
    expect(delegate.channels.push.body).toMatch(/order/i);
    expect(delegate.channels.push.body).not.toMatch(/commande/i);
  });

  it('acceptance reminder: owner FR, delegate EN', async () => {
    const self = fakeService(OWNER_FR_DELEGATE_EN);
    await proto.sendOrderAcceptanceReminderPush.call(self, {
      businessUserId: 'owner',
      orderId: 'o1',
      orderNumber: '1234',
      preferredLanguage: 'fr',
      remainingSeconds: 120,
      businessLocationId: 'loc',
    });
    const calls = self.notifyMerchantWithWaFallback.mock.calls.map((c: any[]) => c[0]);
    const owner = calls.find((c: any) => c.userId === 'owner');
    const delegate = calls.find((c: any) => c.userId === 'del-en');
    expect(owner.locale).toBe('fr');
    expect(delegate.locale).toBe('en');
    expect(owner.push.title).not.toBe(delegate.push.title);
    expect(owner.smsBody).not.toBe(delegate.smsBody);
  });

  it('new order (immediate): the delegate copy follows the delegate language', async () => {
    const self = fakeService(OWNER_FR_DELEGATE_EN);
    const data = {
      orderId: 'o1',
      orderNumber: '1234',
      clientName: 'Jean',
      businessUserId: 'owner',
      businessLocationId: 'loc',
      businessPreferredLanguage: 'fr',
    };
    await proto.notifyMerchantOrderCreatedUser.call(self, data, 'owner', false);
    await proto.notifyMerchantOrderCreatedUser.call(self, data, 'del-en', true, 'en');
    const [owner, delegate] = self.notifyMerchantWithWaFallback.mock.calls.map((c: any[]) => c[0]);
    expect(owner.locale).toBe('fr');
    expect(delegate.locale).toBe('en');
    expect(owner.push.title).not.toBe(delegate.push.title);
  });

  it('central order-manager push: copyFor renders per delegate', async () => {
    const self = fakeService([
      { userId: 'del-en', preferredLanguage: 'en' },
      { userId: 'del-fr', preferredLanguage: 'fr' },
      { userId: 'del-none', preferredLanguage: null },
    ]);
    await proto.fanOutPushToOrderManagers.call(self, 'loc', {
      title: 'owner title',
      body: 'owner body',
      copyFor: (locale: string) => ({ title: `t-${locale}`, body: `b-${locale}` }),
      data: { orderId: 'o1', url: '/orders/o1' },
    });
    const sent = self.sendPushNotificationByUserId.mock.calls.map((c: any[]) => [c[0], c[1], c[2]]);
    expect(sent).toEqual([
      ['del-en', 't-en', 'b-en'],
      ['del-fr', 't-fr', 'b-fr'],
      // Unknown language falls back to the app default (fr), like every other notice.
      ['del-none', 't-fr', 'b-fr'],
    ]);
  });

  it('central order-manager push: without copyFor every delegate gets the given copy', async () => {
    const self = fakeService(OWNER_FR_DELEGATE_EN);
    await proto.fanOutPushToOrderManagers.call(self, 'loc', {
      title: 'same',
      body: 'same body',
      data: { orderId: 'o1' },
    });
    expect(self.sendPushNotificationByUserId.mock.calls[0].slice(1, 3)).toEqual([
      'same',
      'same body',
    ]);
  });

  it('delegate order-status push is localized', async () => {
    const self = fakeService([
      { userId: 'del-en', preferredLanguage: 'en' },
      { userId: 'del-fr', preferredLanguage: 'fr' },
    ]);
    await proto.fanOutOrderStatusToDelegates.call(self, {
      orderId: 'o1',
      orderNumber: '1234',
      orderStatus: 'ready_for_pickup',
      businessUserId: 'owner',
      businessLocationId: 'loc',
    });
    const sent = self.sendPushNotificationByUserId.mock.calls.map((c: any[]) => [c[0], c[1], c[2]]);
    expect(sent).toEqual([
      ['del-en', 'Order 1234', 'Status: ready for pickup'],
      ['del-fr', 'Commande 1234', 'Statut\u00A0: prête pour retrait'],
    ]);
  });

  it('scheduled new order to delegates is localized', async () => {
    const self = fakeService([
      { userId: 'del-en', preferredLanguage: 'en' },
      { userId: 'del-fr', preferredLanguage: 'fr' },
    ]);
    await proto.fanOutOrderCreatedToDelegates.call(self, {
      orderId: 'o1',
      orderNumber: '1234',
      clientName: 'Jean',
      businessUserId: 'owner',
      businessLocationId: 'loc',
      acceptanceMode: 'scheduled',
    });
    const sent = self.sendPushNotificationByUserId.mock.calls.map((c: any[]) => [c[0], c[1], c[2]]);
    expect(sent).toEqual([
      ['del-en', 'New order 1234', 'From Jean'],
      ['del-fr', 'Nouvelle commande 1234', 'De la part de Jean'],
    ]);
  });
});
