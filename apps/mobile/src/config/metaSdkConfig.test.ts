import { describe, expect, it } from 'vitest';
import {
  RENDASUA_META_APP_ID,
  buildMetaSdkPluginProps,
  resolveMetaAppId,
  resolveMetaClientToken,
} from './metaSdkConfig';

describe('metaSdkConfig', () => {
  it('defaults to the public Rendasua Meta app id when no env is set', () => {
    expect(resolveMetaAppId({})).toBe('2312235419578713');
    expect(RENDASUA_META_APP_ID).toBe('2312235419578713');
  });

  it('uses a numeric env override and ignores invalid overrides', () => {
    expect(resolveMetaAppId({ FACEBOOK_APP_ID: '12345' })).toBe('12345');
    expect(resolveMetaAppId({ EXPO_PUBLIC_FACEBOOK_APP_ID: ' 67890 ' })).toBe('67890');
    expect(resolveMetaAppId({ FACEBOOK_APP_ID: 'not-a-number' })).toBe(RENDASUA_META_APP_ID);
  });

  it('returns undefined client token when unset or blank (CI / local safe)', () => {
    expect(resolveMetaClientToken({})).toBeUndefined();
    expect(resolveMetaClientToken({ FACEBOOK_CLIENT_TOKEN: '   ' })).toBeUndefined();
  });

  it('reads the client token from FACEBOOK_CLIENT_TOKEN, then EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN', () => {
    expect(resolveMetaClientToken({ FACEBOOK_CLIENT_TOKEN: 'abc' })).toBe('abc');
    expect(resolveMetaClientToken({ EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN: 'xyz' })).toBe('xyz');
    expect(
      resolveMetaClientToken({ FACEBOOK_CLIENT_TOKEN: 'abc', EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN: 'xyz' })
    ).toBe('abc');
  });

  it('builds plugin props without a clientToken key when the token is unset', () => {
    const props = buildMetaSdkPluginProps({});
    expect(props).toEqual({
      appID: '2312235419578713',
      displayName: 'Rendasua',
      scheme: 'fb2312235419578713',
      isAutoInitEnabled: true,
      autoLogAppEventsEnabled: true,
      advertiserIDCollectionEnabled: false,
      iosUserTrackingPermission: false,
    });
    expect('clientToken' in props).toBe(false);
  });

  it('includes the client token when configured and derives the fb scheme from the app id', () => {
    const props = buildMetaSdkPluginProps({ FACEBOOK_APP_ID: '111', FACEBOOK_CLIENT_TOKEN: 'tok' });
    expect(props.clientToken).toBe('tok');
    expect(props.scheme).toBe('fb111');
  });
});
