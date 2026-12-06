import type { NotificationsService as RealNotificationsService } from './notifications.service';

// test-setup.ts stubs the service globally; this spec needs the real methods.
function realNotificationsService(): typeof RealNotificationsService {
  return jest.requireActual('./notifications.service').NotificationsService;
}

const NBSP = '\u00a0';

function fakeService(opts: { delegates?: string[]; alertPhone?: string | null; push?: boolean } = {}) {
  const proto = realNotificationsService().prototype as any;
  const self: any = Object.create(proto);
  self.orchestrator = { notify: jest.fn().mockResolvedValue({ attempts: [] }) };
  self.configService = {
    get: jest.fn((key: string) =>
      key === 'push' ? { enabled: opts.push ?? true } : undefined
    ),
  };
  self.deepLinkService = {
    order: (id: string) => ({
      universal: `https://rendasua.com/app/orders/${id}`,
      app: `rendasua://orders/${id}`,
      path: `/orders/${id}`,
    }),
  };
  self.listOrderManagerDelegates = jest
    .fn()
    .mockResolvedValue((opts.delegates ?? []).map((userId) => ({ userId })));
  self.getLocationOrderAlertPhone = jest.fn().mockResolvedValue(opts.alertPhone ?? null);
  self.getUserPhone = jest.fn().mockResolvedValue(null);
  self.whatsappService = { isConfigured: () => false };
  self.logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
  return self;
}

const params = {
  orderId: 'ord-1',
  orderNumber: 'ORD-1234',
  itemName: 'Jollof Rice',
  itemCount: 3,
  pickupAt: '2026-12-10T13:00:00.000Z',
  reminderKind: 30 as const,
  businessUserId: 'owner-1',
  businessLocationId: 'loc-1',
  preferredLanguage: 'en',
};

describe('NotificationsService.sendOrderReadyReminderNotifications', () => {
  const send = (self: unknown, over: Record<string, unknown> = {}) =>
    (realNotificationsService().prototype as any).sendOrderReadyReminderNotifications.call(self, {
      ...params,
      ...over,
    });

  it('notifies the owner with the reminder push and the mark-ready WhatsApp template', async () => {
    const self = fakeService();
    await send(self);
    expect(self.orchestrator.notify).toHaveBeenCalledTimes(1);
    const req = self.orchestrator.notify.mock.calls[0][0];
    expect(req).toMatchObject({
      type: 'order.ready.reminder',
      category: 'actionable',
      recipientUserId: 'owner-1',
      locale: 'en',
      preferenceCategory: 'order_updates',
      entityType: 'order',
      entityId: 'ord-1',
      dedupeKey: 'order.ready.reminder:ord-1:owner-1:30',
    });
    expect(req.channels.push).toMatchObject({
      title: 'Order ready?',
      body: 'Is order ORD-1234 of Jollof Rice +2 ready?',
      interruptible: false,
      data: {
        url: '/orders/ord-1',
        orderId: 'ord-1',
        orderNumber: 'ORD-1234',
        event: 'order_ready_reminder',
        persona: 'business',
        itemName: 'Jollof Rice',
        itemCount: '3',
        pickupAt: '2026-12-10T13:00:00.000Z',
        reminderKind: '30',
      },
    });
    expect(req.channels.whatsapp).toMatchObject({
      templateKey: 'order_mark_ready_business',
      ctaUrl: 'https://rendasua.com/app/orders/ord-1',
      variables: { orderNumber: 'ORD-1234' },
    });
  });

  it('uses French copy for a French merchant and keeps the two reminders on separate dedupe keys', async () => {
    const self = fakeService();
    await send(self, { preferredLanguage: 'fr', reminderKind: 15, itemCount: 1 });
    const req = self.orchestrator.notify.mock.calls[0][0];
    expect(req.locale).toBe('fr');
    expect(req.channels.push.title).toBe(`Commande prête${NBSP}?`);
    expect(req.channels.push.body).toBe(
      `La commande ORD-1234 de Jollof Rice est-elle prête${NBSP}?`
    );
    expect(req.channels.push.data.reminderKind).toBe('15');
    expect(req.dedupeKey).toBe('order.ready.reminder:ord-1:owner-1:15');
    expect(req.channels.whatsapp).toBeUndefined();
  });

  it('also reaches order-manager delegates by push only, once each', async () => {
    const self = fakeService({ delegates: ['del-1', 'owner-1', 'del-2'] });
    await send(self);
    const calls = self.orchestrator.notify.mock.calls.map((c: any[]) => c[0]);
    expect(calls.map((r: any) => r.recipientUserId)).toEqual(['owner-1', 'del-1', 'del-2']);
    expect(calls[0].channels.push.data.url).toBe('/orders/ord-1');
    expect(calls[0].channels.whatsapp.templateKey).toBe('order_mark_ready_business');
    expect(calls[1].channels.push.data.url).toBe('/delegate/orders/ord-1');
    expect(calls[1].channels.whatsapp).toBeUndefined();
    expect(calls[2].channels.push).toBeDefined();
    expect(calls[2].channels.whatsapp).toBeUndefined();
    expect(calls.every((r: any) => r.preferenceCategory === 'order_updates')).toBe(true);

    await send(self, { reminderKind: 15 });
    const t15 = self.orchestrator.notify.mock.calls.slice(3).map((c: any[]) => c[0]);
    expect(t15.map((r: any) => r.recipientUserId)).toEqual(['owner-1', 'del-1', 'del-2']);
    expect(t15.every((r: any) => r.channels.push.data.reminderKind === '15')).toBe(true);
    expect(t15.every((r: any) => r.channels.whatsapp === undefined)).toBe(true);
  });

  it('skips push when push is disabled but still offers WhatsApp', async () => {
    const self = fakeService({ push: false });
    await send(self);
    const req = self.orchestrator.notify.mock.calls[0][0];
    expect(req.channels.push).toBeUndefined();
    expect(req.channels.whatsapp.templateKey).toBe('order_mark_ready_business');
  });

  it('does not send WhatsApp to the location alert phone for either reminder', async () => {
    const self = fakeService({ alertPhone: '+237600000001' });
    self.whatsappService = {
      isConfigured: () => true,
      sendTemplateMessage: jest.fn().mockResolvedValue({ messages: [{ id: 'wamid.till' }] }),
    };
    self.bindWhatsAppMessageToOrder = jest.fn().mockResolvedValue(undefined);
    await send(self);
    await send(self, { reminderKind: 15 });
    expect(self.whatsappService.sendTemplateMessage).not.toHaveBeenCalled();
    expect(self.bindWhatsAppMessageToOrder).not.toHaveBeenCalled();
  });
});
