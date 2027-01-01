import { afterEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth0Direct from './auth0DirectService';
import { getEnv } from '../config/auth0';

const REFRESH_KEY = '@RendasuaAgent:refreshToken';

describe('social session refresh client', () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await AsyncStorage.clear();
    await auth0Direct.setActiveRefreshTokenKey(null);
  });

  it('refreshes a social session with the native client for the active account', async () => {
    await AsyncStorage.setItem(REFRESH_KEY, 'social-refresh');
    await auth0Direct.setActiveRefreshTokenKey('account-social');
    await auth0Direct.markSocialIssuingClient();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'invalid_grant' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await auth0Direct.refreshAccessTokenDetailed({ active_persona: 'business' });

    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.client_id).toBe(getEnv().auth0Config.nativeClientId);
    expect(body.active_persona).toBe('business');
  });

  it('refreshes a browser social session through the Rendasua backend', async () => {
    await AsyncStorage.setItem(REFRESH_KEY, 'rs_mobile_browser_refresh_browser');
    await auth0Direct.setActiveRefreshTokenKey('account-social');
    await auth0Direct.markSocialIssuingClient();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'invalid_grant' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      auth0Direct.refreshAccessTokenDetailed({ active_persona: 'business' })
    ).resolves.toEqual({ ok: false, reason: 'invalid_grant' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(getEnv().apiUrl + '/auth/social/mobile/refresh');
    expect(JSON.parse(String(init.body))).toEqual({
      refreshToken: 'rs_mobile_browser_refresh_browser',
      activePersona: 'business',
    });
  });

  it('keeps the password client for a saved account that did not use social sign-in', async () => {
    await AsyncStorage.setItem(REFRESH_KEY, 'password-refresh');
    await auth0Direct.setActiveRefreshTokenKey('account-social');
    await auth0Direct.markSocialIssuingClient();
    await auth0Direct.setActiveRefreshTokenKey('account-password');
    await auth0Direct.markPasswordIssuingClient();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'invalid_grant' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await auth0Direct.refreshAccessTokenDetailed();
    let body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.client_id).toBe(getEnv().auth0Config.clientId);

    await auth0Direct.setActiveRefreshTokenKey('account-social');
    fetchMock.mockClear();
    await auth0Direct.refreshAccessTokenDetailed();
    body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.client_id).toBe(getEnv().auth0Config.nativeClientId);
  });

  it('hydrates the saved-account key before choosing the social refresh client', async () => {
    await AsyncStorage.setItem(REFRESH_KEY, 'social-refresh');
    await auth0Direct.setActiveRefreshTokenKey('account-social');
    await auth0Direct.markSocialIssuingClient();
    (auth0Direct as unknown as { activeRefreshTokenKey: string | null }).activeRefreshTokenKey =
      null;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'invalid_grant' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await auth0Direct.refreshAccessTokenDetailed();

    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.client_id).toBe(getEnv().auth0Config.nativeClientId);
  });
});
