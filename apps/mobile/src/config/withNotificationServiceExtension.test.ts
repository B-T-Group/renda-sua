import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const withNotificationServiceExtension = require('../../plugins/withNotificationServiceExtension');

describe('withNotificationServiceExtension', () => {
  it('computes the iOS extension bundle identifier from ios.bundleIdentifier', () => {
    expect(
      withNotificationServiceExtension.getExtensionBundleIdentifier({
        ios: { bundleIdentifier: 'com.rendasua.agent' },
      })
    ).toBe('com.rendasua.agent.NotificationServiceExtension');
  });

  it('registers the extension in extra.eas.build.experimental.ios.appExtensions without clobbering existing extra keys', () => {
    const out = withNotificationServiceExtension.registerEasAppExtension({
      ios: { bundleIdentifier: 'com.rendasua.agent', appleTeamId: 'A289B23AXW' },
      extra: {
        eas: { projectId: 'ee97ea4d-518f-4fe5-a7e9-e6aadef4bf46' },
        apiUrl: 'https://prod.api.rendasua.com/api',
      },
    });
    expect(out.extra.eas.projectId).toBe('ee97ea4d-518f-4fe5-a7e9-e6aadef4bf46');
    expect(out.extra.apiUrl).toBe('https://prod.api.rendasua.com/api');
    expect(out.extra.eas.build.experimental.ios.appExtensions).toEqual([
      {
        targetName: 'NotificationServiceExtension',
        bundleIdentifier: 'com.rendasua.agent.NotificationServiceExtension',
      },
    ]);
  });

  it('is idempotent when registered twice', () => {
    const once = withNotificationServiceExtension.registerEasAppExtension({
      ios: { bundleIdentifier: 'com.rendasua.agent' },
      extra: {},
    });
    const twice = withNotificationServiceExtension.registerEasAppExtension(once);
    expect(twice.extra.eas.build.experimental.ios.appExtensions).toHaveLength(1);
  });

  it('enforces HTTPS-only image download and richContent/body fallback keys in Swift source', () => {
    const swift: string = withNotificationServiceExtension.NOTIFICATION_SERVICE_SWIFT;
    expect(swift).toContain('UNNotificationServiceExtension');
    expect(swift).toContain('userInfo["richContent"]');
    expect(swift).toContain('userInfo["body"]');
    expect(swift).toContain('url.scheme?.lowercased() == "https"');
    expect(swift).toContain('UNNotificationAttachment');
  });
});
