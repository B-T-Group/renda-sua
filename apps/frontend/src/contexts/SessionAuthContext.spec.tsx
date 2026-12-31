import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import {
  SessionAuthProvider,
  useSessionAuth,
} from './SessionAuthContext';

import { readStoredActivePersonaSlug } from '../utils/activePersonaStorage';

jest.unmock('./SessionAuthContext');

jest.mock('../utils/logoutNavigation', () => ({
  ...jest.requireActual('../utils/logoutNavigation'),
  redirectAfterLogout: jest.fn(),
}));

const mockUseAuth0 = jest.fn();

jest.mock('@auth0/auth0-react', () => ({
  useAuth0: () => mockUseAuth0(),
}));

jest.mock('../config/environment', () => ({
  environment: { apiUrl: 'https://dev.api.rendasua.com/api' },
}));

jest.mock('../services/tokenService', () => ({
  personaAuthorizationParams: () => ({}),
}));

jest.mock('../utils/activePersonaStorage', () => ({
  readStoredActivePersonaSlug: jest.fn(),
}));

const readStoredActivePersonaSlugMock =
  readStoredActivePersonaSlug as jest.MockedFunction<
    typeof readStoredActivePersonaSlug
  >;

function encodeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.sig`;
}

describe('SessionAuthContext', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SessionAuthProvider>{children}</SessionAuthProvider>
  );

  beforeEach(() => {
    readStoredActivePersonaSlugMock.mockReturnValue(undefined);
    mockUseAuth0.mockReturnValue({
      isAuthenticated: false,
      isLoading: false,
      user: undefined,
      getAccessTokenSilently: jest.fn(),
      logout: jest.fn(),
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('isLoading is true until cookie refresh settles, then false', async () => {
    let resolveRefresh: (value: unknown) => void = () => undefined;
    (global.fetch as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveRefresh = resolve;
      })
    );

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolveRefresh({ ok: false, status: 401 });
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('exposes passwordless user with custom claims from id_token', async () => {
    const idToken = encodeJwt({
      sub: 'auth0|pwless',
      email: 'user@rendasua-test.com',
      email_verified: true,
      given_name: 'Ada',
      family_name: 'Lovelace',
      'https://groupe-bt.com/first_login': true,
    });

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'at',
        id_token: idToken,
        token_type: 'Bearer',
        expires_in: 3600,
      }),
    });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(result.current.user?.sub).toBe('auth0|pwless');
    expect(result.current.user?.email).toBe('user@rendasua-test.com');
    expect(result.current.user?.given_name).toBe('Ada');
    expect(result.current.user?.['https://groupe-bt.com/first_login']).toBe(
      true
    );
    expect(result.current.isLoading).toBe(false);
  });

  it('sends stored active_persona on cookie hydrate refresh', async () => {
    readStoredActivePersonaSlugMock.mockReturnValue('business');
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
    });

    renderHook(() => useSessionAuth(), { wrapper });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        'https://dev.api.rendasua.com/api/auth/login/refresh',
        expect.objectContaining({
          body: JSON.stringify({ active_persona: 'business' }),
        })
      );
    });
  });

  it('posts force refresh with persona for passwordless getAccessToken', async () => {
    readStoredActivePersonaSlugMock.mockReturnValue('client');
    const getAccessTokenSilently = jest.fn();
    mockUseAuth0.mockReturnValue({
      isAuthenticated: false,
      isLoading: false,
      user: undefined,
      getAccessTokenSilently,
      logout: jest.fn(),
    });

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'fresh',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isSessionReady).toBe(true);
    });

    await act(async () => {
      await result.current.getAccessToken({ force: true, persona: 'agent' });
    });

    expect(global.fetch).toHaveBeenLastCalledWith(
      'https://dev.api.rendasua.com/api/auth/login/refresh',
      expect.objectContaining({
        body: JSON.stringify({
          active_persona: 'agent',
          force: true,
        }),
      })
    );
  });

  it('retries cookie refresh after a transient failure', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'stale',
          id_token: encodeJwt({ sub: 'auth0|pwless' }),
          token_type: 'Bearer',
          expires_in: -1,
        }),
      })
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'fresh',
          id_token: encodeJwt({ sub: 'auth0|pwless' }),
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSessionReady).toBe(true);
    });

    await act(async () => {
      await expect(result.current.getAccessToken()).resolves.toBeNull();
    });
    await act(async () => {
      await expect(result.current.getAccessToken()).resolves.toBe('fresh');
    });
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('keeps a live passwordless session when a forced refresh fails', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'at',
          id_token: encodeJwt({ sub: 'auth0|pwless' }),
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      })
      .mockRejectedValueOnce(new Error('network'));

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      await expect(
        result.current.getAccessToken({ force: true })
      ).resolves.toBe('at');
    });
    expect(result.current.user?.sub).toBe('auth0|pwless');
  });

  it('keeps a live session when refresh returns no access token', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'at',
          id_token: encodeJwt({ sub: 'auth0|pwless' }),
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token_type: 'Bearer', expires_in: 3600 }),
      });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      await expect(
        result.current.getAccessToken({ force: true })
      ).resolves.toBe('at');
    });
    expect(result.current.user?.sub).toBe('auth0|pwless');
  });

  it('retries after a hydrate that returns no access token', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'fresh',
          id_token: encodeJwt({ sub: 'auth0|pwless' }),
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSessionReady).toBe(true);
    });
    expect(result.current.isAuthenticated).toBe(false);

    await act(async () => {
      await expect(result.current.getAccessToken()).resolves.toBe('fresh');
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect((global.fetch as jest.Mock).mock.calls.length).toBe(2);
  });

  it('stops cookie refresh after the session is rejected', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'stale',
          id_token: encodeJwt({ sub: 'auth0|pwless' }),
          token_type: 'Bearer',
          expires_in: -1,
        }),
      })
      .mockResolvedValue({ ok: false, status: 401 });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSessionReady).toBe(true);
    });

    await act(async () => {
      await expect(result.current.getAccessToken()).resolves.toBeNull();
    });
    const calls = (global.fetch as jest.Mock).mock.calls.length;
    await act(async () => {
      await expect(result.current.getAccessToken()).resolves.toBeNull();
    });
    expect((global.fetch as jest.Mock).mock.calls.length).toBe(calls);
  });

  it('does not re-hit cookie refresh for anonymous getAccessToken after hydrate', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
    });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isSessionReady).toBe(true);
    });
    const hydrateCalls = (global.fetch as jest.Mock).mock.calls.length;

    await act(async () => {
      await expect(result.current.getAccessToken()).resolves.toBeNull();
      await expect(result.current.getAccessToken()).resolves.toBeNull();
    });

    expect((global.fetch as jest.Mock).mock.calls.length).toBe(hydrateCalls);
  });

  it('clears active_persona on a forced Auth0 refresh in delegation mode', async () => {
    readStoredActivePersonaSlugMock.mockReturnValue(undefined);
    const getAccessTokenSilently = jest.fn().mockResolvedValue('token');
    mockUseAuth0.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { sub: 'auth0|spa' },
      getAccessTokenSilently,
      logout: jest.fn(),
    });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await act(async () => {
      await result.current.getAccessToken({ force: true });
    });

    expect(getAccessTokenSilently).toHaveBeenCalledWith({
      cacheMode: 'off',
      authorizationParams: { active_persona: undefined },
    });
  });

  it('logout clears the assistant chat keys from sessionStorage (QA N4)', async () => {
    const keys = [
      'rendasua.assistant.chat.v1',
      'rendasua.assistant.thread_id.v1',
      'rendasua.assistant.last_activity.v1',
      'rendasua.assistant.owner.v1',
      'rendasua.assistant.pending.v1',
    ];
    keys.forEach((k) => sessionStorage.setItem(k, 'x'));
    sessionStorage.setItem('unrelated', 'keep');
    const auth0Logout = jest.fn();
    mockUseAuth0.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { sub: 'auth0|alice' },
      getAccessTokenSilently: jest.fn(),
      logout: auth0Logout,
    });
    const { result } = renderHook(() => useSessionAuth(), { wrapper });
    await act(async () => {
      await result.current.logout();
    });
    keys.forEach((k) => expect(sessionStorage.getItem(k)).toBeNull());
    expect(sessionStorage.getItem('unrelated')).toBe('keep');
    expect(auth0Logout).toHaveBeenCalled();
    sessionStorage.clear();
  });

  it('prefers Auth0 SPA user when authenticated via Auth0', async () => {
    mockUseAuth0.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { sub: 'auth0|spa', email: 'spa@example.com' },
      getAccessTokenSilently: jest.fn(),
      logout: jest.fn(),
    });

    const { result } = renderHook(() => useSessionAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(result.current.user?.sub).toBe('auth0|spa');
    expect(result.current.isLoading).toBe(false);
  });
});
