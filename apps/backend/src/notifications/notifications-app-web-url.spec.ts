// test-setup.ts stubs the service globally; this spec needs the real methods.
const { NotificationsService } = jest.requireActual('./notifications.service');

describe('NotificationsService.appWebUrl', () => {
  const build = (deps: Record<string, unknown>) =>
    Object.assign(Object.create(NotificationsService.prototype), deps) as {
      appWebUrl(path: string): string;
    };

  it('delegates to the deep link service without recursing', () => {
    const webUrl = jest.fn((p: string) => 'https://app.example.com' + p);
    const svc = build({ deepLinkService: { webUrl } });
    expect(svc.appWebUrl('orders/abc')).toBe('https://app.example.com/orders/abc');
    expect(webUrl).toHaveBeenCalledWith('/orders/abc');
  });

  it('falls back to the configured public app URL', () => {
    const svc = build({
      deepLinkService: undefined,
      configService: { get: () => 'https://app.rendasua.com/' },
    });
    expect(svc.appWebUrl('/accounts')).toBe('https://app.rendasua.com/accounts');
  });
});
