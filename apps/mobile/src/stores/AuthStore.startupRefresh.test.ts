import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';

vi.mock('../services/agentApi', () => ({
  agentApi: { users: { getMe: vi.fn(), setActiveContext: vi.fn(), setActivePersona: vi.fn() } },
}));
vi.mock('../services/notificationRegistrationService', () => ({
  syncExpoPushTokenWithBackend: vi.fn(),
}));
vi.mock('../services/biometric/BiometricService', () => ({
  default: { authenticate: vi.fn(), isSupported: vi.fn(async () => false) },
}));

import { AuthStore } from './AuthStore';
import type { RootStore } from './RootStore';
import Auth0DirectService from '../services/auth0DirectService';
import SecureStorageService from '../services/storage/SecureStorageService';
import SessionService from '../services/session/SessionService';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const success = (refreshToken?: string) => ({
  access_token: 'new-access',
  expires_in: 3600,
  ...(refreshToken ? { refresh_token: refreshToken } : {}),
});

let auth: AuthStore;

beforeEach(async () => {
  await AsyncStorage.clear();
  await Auth0DirectService.clearSessionTokens();
  await Auth0DirectService.setActiveRefreshTokenKey(null);
  const root: any = { assistant: { rotateThread: vi.fn() }, reset: vi.fn() };
  auth = new AuthStore(root as RootStore);
  root.auth = auth;
  SessionService.bind(root as RootStore);
  vi.spyOn(auth as any, 'schedulePushTokenRegistration').mockImplementation(() => undefined);
  vi.spyOn(auth as any, 'flushPendingLike').mockImplementation(() => undefined);
  vi.spyOn(auth as any, 'flushPendingFollow').mockImplementation(() => undefined);
  vi.spyOn(SessionService, 'migrateExistingSessionOnHydrate').mockResolvedValue(undefined);
});

afterEach(async () => {
  if (vi.isFakeTimers()) {
    await vi.advanceTimersByTimeAsync(60000);
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await Auth0DirectService.setActiveRefreshTokenKey(null);
  await SecureStorageService.deleteRefreshToken('startup-account');
  await SecureStorageService.deleteRefreshToken('other-account');
  await AsyncStorage.clear();
});

async function seed(refreshToken: string) {
  await Auth0DirectService.setActiveRefreshTokenKey('startup-account');
  await SecureStorageService.setRefreshToken('startup-account', refreshToken);
  await AsyncStorage.multiSet([
    ['@RendasuaAgent:user', JSON.stringify({ id: 'user-1' })],
    ['@RendasuaAgent:tokens', JSON.stringify({ accessToken: 'old-access', expiresAt: Date.now() - 1000 })],
    ['@RendasuaAgent:accessToken', 'old-access'],
    ['@RendasuaAgent:expiresAt', String(Date.now() - 1000)],
    ['@RendasuaAgent:isAuthenticated', 'true'],
  ]);
}

describe.each([
  ['Auth0', 'old-refresh', 'rotated-refresh'],
  ['backend social login', 'rs_mobile_browser_refresh_old', 'rs_mobile_browser_refresh_rotated'],
])('%s startup refresh', (_name, oldRefresh, newRefresh) => {
  it.each(['request', 'response body'] as const)(
    'continues after 5 seconds when the %s hangs and saves a late rotation',
    async (stage) => {
      await seed(oldRefresh);
      vi.useFakeTimers();
      const late = deferred<unknown>();
      let signal: AbortSignal | undefined;
      const fetchMock = vi.fn((_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        if (stage === 'request') {
          return late.promise.then((body) => ({ ok: true, json: async () => body }));
        }
        return Promise.resolve({ ok: true, json: () => late.promise });
      });
      vi.stubGlobal('fetch', fetchMock);
      const logout = vi.spyOn(auth, 'logout');

      let finished = false;
      const hydration = auth.hydrate().then(() => {
        finished = true;
      });

      await vi.advanceTimersByTimeAsync(4999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(finished).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      await hydration;
      expect(finished).toBe(true);
      expect(auth.isAuthenticated).toBe(true);
      expect(auth.user?.id).toBe('user-1');
      expect(auth.tokens?.accessToken).toBe('old-access');
      expect(logout).not.toHaveBeenCalled();
      expect(await SecureStorageService.getRefreshToken('startup-account')).toBe(oldRefresh);
      expect(await AsyncStorage.getItem('@RendasuaAgent:isAuthenticated')).toBe('true');
      expect(signal).toBeDefined();
      expect(signal?.aborted).toBe(false);

      // A later caller joins the same rotation instead of sending the old token again.
      const joined = Auth0DirectService.refreshAccessTokenDetailed();
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      late.resolve(success(newRefresh));
      await expect(joined).resolves.toMatchObject({ ok: true });
      expect(await SecureStorageService.getRefreshToken('startup-account')).toBe(newRefresh);
      expect(await Auth0DirectService.getAccessToken()).toBe('new-access');
      expect(auth.tokens?.accessToken).toBe('new-access');
    }
  );

  it('aborts a stalled response body at 60 seconds and keeps saved credentials', async () => {
    await seed(oldRefresh);
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        return { ok: true, json: () => new Promise(() => undefined) };
      })
    );

    const hydration = auth.hydrate();
    await vi.advanceTimersByTimeAsync(5000);
    await hydration;
    const joined = Auth0DirectService.refreshAccessTokenDetailed();
    await vi.advanceTimersByTimeAsync(54999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    await expect(joined).resolves.toEqual({ ok: false, reason: 'network' });
    expect(auth.isAuthenticated).toBe(true);
    expect(await SecureStorageService.getRefreshToken('startup-account')).toBe(oldRefresh);
    expect(await AsyncStorage.getItem('@RendasuaAgent:accessToken')).toBe('old-access');
  });

  it('uses a refresh that succeeds before the timeout', async () => {
    await seed(oldRefresh);
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => success(newRefresh) }))
    );
    await auth.hydrate();
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.tokens?.accessToken).toBe('new-access');
    expect(await SecureStorageService.getRefreshToken('startup-account')).toBe(newRefresh);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not restore a session when a late response arrives after sign-out', async () => {
    await seed(oldRefresh);
    vi.useFakeTimers();
    const late = deferred<unknown>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/oauth/revoke')) return { ok: true, json: async () => ({}) };
        return { ok: true, json: () => late.promise };
      })
    );
    const hydration = auth.hydrate();
    await vi.advanceTimersByTimeAsync(5000);
    await hydration;

    const joined = Auth0DirectService.refreshAccessTokenDetailed();
    await Auth0DirectService.logout();
    await Auth0DirectService.setActiveRefreshTokenKey('other-account');
    await SecureStorageService.setRefreshToken('other-account', 'other-refresh');

    late.resolve(success(newRefresh));
    await expect(joined).resolves.toEqual({ ok: false, reason: 'network' });
    expect(await SecureStorageService.getRefreshToken('startup-account')).toBeNull();
    expect(await SecureStorageService.getRefreshToken('other-account')).toBe('other-refresh');
    expect(await AsyncStorage.getItem('@RendasuaAgent:accessToken')).toBeNull();
  });
});

it('still rejects an expired session when the server reports invalid_grant', async () => {
  await seed('old-refresh');
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, json: async () => ({ error: 'invalid_grant' }) }))
  );
  await expect(Auth0DirectService.refreshAccessTokenOnStartup()).resolves.toEqual({
    ok: false,
    reason: 'invalid_grant',
  });
});
