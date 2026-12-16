import type { NotificationsService as RealNotificationsService } from './notifications.service';

// test-setup.ts stubs the service globally; this spec needs the real method.
function realNotificationsService(): typeof RealNotificationsService {
  return jest.requireActual('./notifications.service').NotificationsService;
}

describe('NotificationsService.notifyAdminsExportOrderSubmitted', () => {
  const params = {
    orderId: 'ord-1',
    bcNumber: 'BC-1',
    itemName: 'Widget',
    quantity: 2,
    buyerCountryCode: 'CM',
    sellerBusinessName: 'Blue',
  };

  function fakeThis(staff: unknown[]) {
    return {
      rbacService: { listUsersWithRoles: jest.fn().mockResolvedValue(staff) },
      deepLinkService: {
        adminExportOrder: () => ({
          app: 'rendasua://admin/export-orders/ord-1',
          universal: 'https://rendasua.com/app/admin/export-orders/ord-1',
          path: '/admin/export-orders/ord-1',
        }),
        webUrl: (p: string) => `https://rendasua.com${p}`,
      },
      sendSimpleLifecycleEmail: jest.fn().mockResolvedValue(undefined),
      sendPushNotificationByUserId: jest.fn().mockResolvedValue(undefined),
      logger: { warn: jest.fn(), error: jest.fn() },
    };
  }

  const call = (self: unknown) =>
    (
      realNotificationsService().prototype as any
    ).notifyAdminsExportOrderSubmitted.call(self, params);

  it('emails and pushes superusers and order managers, not other staff', async () => {
    const self = fakeThis([
      { userId: 'su', email: 'su@x.com', roles: ['superuser'] },
      { userId: 'om', email: null, roles: ['order_manager'] },
      { userId: 'fin', email: 'fin@x.com', roles: ['finance'] },
    ]);
    await expect(call(self)).resolves.toEqual({ recipients: 2 });
    expect(self.sendSimpleLifecycleEmail).toHaveBeenCalledTimes(1);
    expect(self.sendSimpleLifecycleEmail.mock.calls[0][0]).toMatchObject({
      to: 'su@x.com',
      subject: 'New export order BC-1 — Widget ×2',
    });
    expect(self.sendSimpleLifecycleEmail.mock.calls[0][0].html).toContain(
      'https://rendasua.com/admin/export-orders/ord-1'
    );
    expect(
      self.sendPushNotificationByUserId.mock.calls.map((c: unknown[]) => c[0])
    ).toEqual(['su', 'om']);
    expect(self.sendPushNotificationByUserId.mock.calls[0][3]).toMatchObject({
      type: 'admin_export_order_submitted',
      exportOrderId: 'ord-1',
      url: '/admin/export-orders/ord-1',
    });
  });

  it('keeps going past one failed recipient and never throws', async () => {
    const self = fakeThis([
      { userId: 'a', email: 'a@x.com', roles: ['superuser'] },
      { userId: 'b', email: 'b@x.com', roles: ['superuser'] },
    ]);
    self.sendSimpleLifecycleEmail.mockRejectedValueOnce(new Error('resend'));
    await expect(call(self)).resolves.toEqual({ recipients: 2 });
    expect(self.sendPushNotificationByUserId).toHaveBeenCalledTimes(1);

    self.rbacService.listUsersWithRoles.mockRejectedValue(new Error('db'));
    await expect(call(self)).resolves.toEqual({ recipients: 0 });
  });
});
