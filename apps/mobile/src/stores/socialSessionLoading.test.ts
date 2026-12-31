import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { reaction } from 'mobx';

const api = vi.hoisted(() => ({
  getMe: vi.fn(),
  setActiveContext: vi.fn(),
  setActivePersona: vi.fn(),
}));
vi.mock('../services/agentApi', () => ({ agentApi: { users: api } }));

vi.mock('../services/notificationRegistrationService', () => ({
  syncExpoPushTokenWithBackend: vi.fn(),
}));

vi.mock('../services/biometric/BiometricService', () => ({
  default: {
    authenticate: vi.fn(),
    isSupported: vi.fn(async () => false),
    isEnrolled: vi.fn(async () => false),
  },
}));

import { AuthStore } from './AuthStore';
import { PersonaStore, PERSONA_LOAD_TIMEOUT_MS, PERSONA_SESSION_MISSING } from './PersonaStore';
import type { RootStore } from './RootStore';
import Auth0DirectService from '../services/auth0DirectService';
import SessionService from '../services/session/SessionService';

function jwt(sub: string): string {
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  return [encode({ alg: 'RS256' }), encode({ sub, name: 'Zoé' }), 'signature'].join('.');
}

const dbUser = {
  id: 'f6278661-6e4d-4fd5-8cf6-6f33af9c8987',
  email: 'person@example.com',
  phone_number: null,
  first_name: 'Zoé',
  last_name: 'Martin',
  user_type_id: 'business',
};

let auth: AuthStore;
let persona: PersonaStore;
const disposers: (() => void)[] = [];

beforeEach(async () => {
  await AsyncStorage.clear();
  await Auth0DirectService.clearSessionTokens();
  await Auth0DirectService.setActiveRefreshTokenKey(null);
  vi.clearAllMocks();
  const root: any = {
    assistant: { rotateThread: vi.fn() },
    reset: vi.fn(),
  };
  auth = new AuthStore(root as RootStore);
  root.auth = auth;
  persona = new PersonaStore(root as RootStore);
  root.persona = persona;
  SessionService.bind(root as RootStore);
  vi.spyOn(auth as any, 'schedulePushTokenRegistration').mockImplementation(() => undefined);
  vi.spyOn(auth as any, 'queuePendingBusinessDraft').mockResolvedValue(undefined);
  api.getMe.mockResolvedValue({
    success: true,
    user: { id: dbUser.id, business: { id: 'business-1' } },
  });
  api.setActiveContext.mockResolvedValue({ success: true });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: jwt('google-oauth2|123'),
        expires_in: 3600,
      }),
    })
  );
});

afterEach(() => {
  disposers.splice(0).forEach((d) => d());
  persona.reset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('native social session', () => {
  it('stores the Auth0 identity and tokens before the persona loader starts', async () => {
    const token = jwt('google-oauth2|123');
    let loading: Promise<void> | undefined;
    let tokenAtStart: string | null = null;
    api.getMe.mockImplementation(async () => {
      tokenAtStart = await Auth0DirectService.getAccessToken();
      return { success: true, user: { id: dbUser.id, business: { id: 'business-1' } } };
    });
    disposers.push(
      reaction(
        () => auth.isAuthenticated,
        (signedIn) => {
          if (signedIn) loading = persona.ensureSession();
        }
      )
    );

    await auth.applySocialSessionTokens({
      accessToken: token,
      refreshToken: 'refresh-social',
      expiresIn: 3600,
      user: dbUser,
    });
    await (loading ?? persona.ensureSession());

    expect(auth.user).toMatchObject({
      id: 'google-oauth2|123',
      firstName: 'Zoé',
      lastName: 'Martin',
    });
    expect(tokenAtStart).toBe(token);
    expect(persona.showMainApp).toBe(true);
    expect(persona.activePersona).toBe('business');
    const fetchMock = vi.mocked(fetch);
    const refresh = fetchMock.mock.calls.find(([url]) => String(url).includes('/oauth/token'));
    expect(refresh).toBeDefined();
    const { getEnv } = await import('../config/auth0');
    expect(JSON.parse(String(refresh![1]!.body)).client_id).toBe(getEnv().auth0Config.nativeClientId);
  });

  it('uses the ID token when the access token is opaque', async () => {
    await auth.applySocialSessionTokens({
      accessToken: 'opaque-token',
      idToken: jwt('apple|456'),
      refreshToken: 'refresh-social',
      expiresIn: 3600,
      user: dbUser,
    });
    expect(auth.user?.id).toBe('apple|456');
    expect(await Auth0DirectService.getAccessToken()).toBe('opaque-token');
  });

  it('does not authenticate when no identity can be resolved', async () => {
    vi.spyOn(Auth0DirectService, 'getUserInfo').mockRejectedValue(new Error('unavailable'));
    await expect(
      auth.applySocialSessionTokens({
        accessToken: 'opaque-token',
        expiresIn: 3600,
        user: dbUser,
      })
    ).rejects.toThrow();
    expect(auth.isAuthenticated).toBe(false);
  });
});

describe('persona loading recovery', () => {
  beforeEach(() => {
    auth.isAuthenticated = true;
    auth.user = { id: 'google-oauth2|123', email: 'person@example.com' };
  });

  it('shows an error immediately when the signed-in user has no id', async () => {
    auth.user = { id: '', email: '' };
    await persona.ensureSession();
    expect(persona.showPersonaError).toBe(true);
    expect(persona.loadError).toBe(PERSONA_SESSION_MISSING);
    expect(api.getMe).not.toHaveBeenCalled();
  });

  it('times out, allows retry, and ignores the late response from the first request', async () => {
    vi.useFakeTimers();
    let resolveFirst!: (value: unknown) => void;
    api.getMe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );
    const first = persona.ensureSession();
    await vi.advanceTimersByTimeAsync(PERSONA_LOAD_TIMEOUT_MS);
    await first;
    expect(persona.showPersonaError).toBe(true);

    await persona.retryAfterError();
    expect(persona.showMainApp).toBe(true);
    expect(persona.hasuraUserId).toBe(dbUser.id);

    resolveFirst({ success: true, user: { id: 'stale-user', agent: { id: 'old' } } });
    await vi.advanceTimersByTimeAsync(0);
    expect(persona.hasuraUserId).toBe(dbUser.id);
    expect(persona.activePersona).toBe('business');
  });

  it('clears the timeout when the session is reset', async () => {
    vi.useFakeTimers();
    api.getMe.mockImplementationOnce(() => new Promise(() => undefined));
    const first = persona.ensureSession();
    persona.reset();
    await first;
    await vi.advanceTimersByTimeAsync(PERSONA_LOAD_TIMEOUT_MS);
    expect(persona.loadState).toBe('idle');
    expect(persona.loadError).toBeNull();
  });
});
