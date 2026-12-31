import { useAuth0 } from '@auth0/auth0-react';
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { environment } from '../config/environment';
import { resetPostHogUser } from '../utils/posthog';
import { resetHeyCatchUser } from '../utils/heycatch';
import { personaAuthorizationParams } from '../services/tokenService';
import { readStoredActivePersonaSlug } from '../utils/activePersonaStorage';
import { clearAssistantChatStorage } from './assistantChatStorage';
import { clearAiImageCleanupPreferenceCache } from '../utils/aiImageCleanupPreferenceCache';
import { clearDashboardDataCache } from '../utils/dashboardDataCache';
import {
  clearSwitchAccountRoute,
  logoutAuth0ReturnTo,
  redirectAfterLogout,
  rememberSwitchAccountRoute,
} from '../utils/logoutNavigation';

type JwtPayload = Record<string, any>;

export interface SessionAuthUser {
  sub: string;
  email?: string;
  email_verified?: boolean;
  given_name?: string;
  family_name?: string;
  first_name?: string;
  last_name?: string;
  picture?: string;
  phone_number?: string;
  [key: string]: unknown;
}

export interface LogoutOptions {
  /**
   * expired: the session ended on its own; keep the page so the user can sign in again.
   * switch: sign out and prompt for another account on the same page.
   * Omitted: the user chose to log out; go to the marketplace.
   */
  reason?: 'expired' | 'switch';
}

interface SessionAuthContextType {
  isAuthenticated: boolean;
  isSessionReady: boolean;
  isLoading: boolean;
  user: SessionAuthUser | undefined;
  getAccessToken: (options?: {
    refresh?: boolean;
    force?: boolean;
    persona?: string | null;
  }) => Promise<string | null>;
  logout: (options?: LogoutOptions) => Promise<void>;
  isLoggingOut?: boolean;
  setPasswordlessSession: (data: {
    access_token: string;
    id_token?: string;
    token_type: string;
    expires_in: number;
  }) => void;
  clearPasswordlessSession: () => void;
}

const SessionAuthContext = createContext<SessionAuthContextType | null>(null);

function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const [, payloadB64] = token.split('.');
    if (!payloadB64) return null;
    const json = atob(payloadB64.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

type RefreshBackendOpts = { force?: boolean; persona?: string | null };

type PasswordlessTokens = {
  access_token: string;
  id_token?: string;
  token_type: string;
  expires_in: number;
};

type RefreshOutcome =
  | { status: 'ok'; tokens: PasswordlessTokens }
  | { status: 'unauthorized' }
  | { status: 'failed' };

function buildRefreshBodyJson(opts?: RefreshBackendOpts): string | undefined {
  const stored = readStoredActivePersonaSlug();
  const persona =
    opts?.persona !== undefined ? opts.persona ?? stored : stored;
  const payload: Record<string, unknown> = {};
  if (persona) payload.active_persona = persona;
  if (opts?.force || opts?.persona !== undefined) payload.force = true;
  if (!Object.keys(payload).length) return undefined;
  return JSON.stringify(payload);
}

function refreshInflightKey(opts?: RefreshBackendOpts): string {
  const stored = readStoredActivePersonaSlug() ?? '';
  const persona =
    opts?.persona !== undefined ? opts.persona ?? stored : stored;
  const force = opts?.force || opts?.persona !== undefined ? '1' : '0';
  return `${persona}:${force}`;
}

async function fetchRefresh(
  retried: boolean,
  bodyJson?: string
): Promise<Response | null> {
  const res = await fetch(`${environment.apiUrl}/auth/login/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'web',
      'X-Requested-With': 'XMLHttpRequest',
    },
    ...(bodyJson ? { body: bodyJson } : {}),
  });
  if (res.ok) return res;
  if ((res.status === 429 || res.status === 503) && !retried) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return fetchRefresh(true, bodyJson);
  }
  if (res.status === 401) return null;
  throw new Error('Failed to refresh token');
}

const inflightRefreshes = new Map<string, Promise<RefreshOutcome>>();

async function refreshWithBackend(
  opts?: RefreshBackendOpts
): Promise<RefreshOutcome> {
  const bodyJson = buildRefreshBodyJson(opts);
  try {
    const res = await fetchRefresh(false, bodyJson);
    if (!res) return { status: 'unauthorized' };
    const tokens = (await res.json()) as PasswordlessTokens;
    if (!tokens?.access_token) return { status: 'failed' };
    return { status: 'ok', tokens };
  } catch {
    return { status: 'failed' };
  }
}

function refreshSessionOnce(
  opts?: RefreshBackendOpts
): Promise<RefreshOutcome> {
  const key = refreshInflightKey(opts);
  let inflight = inflightRefreshes.get(key);
  if (!inflight) {
    inflight = refreshWithBackend(opts).finally(() => {
      inflightRefreshes.delete(key);
    });
    inflightRefreshes.set(key, inflight);
  }
  return inflight;
}

function tokenStillUsable(
  token: string | null,
  expiresAtMs: number
): string | null {
  if (token && expiresAtMs > Date.now()) return token;
  return null;
}

function skipAnonymousRefresh(
  noSession: boolean,
  token: string | null,
  forced: boolean,
  refresh: boolean | undefined
): boolean {
  return noSession && !token && !forced && refresh !== true;
}

async function settlePasswordlessRefresh(
  token: string | null,
  expiresAtMs: number,
  noSession: { current: boolean },
  options: { force?: boolean; persona?: string | null } | undefined,
  apply: (tokens: PasswordlessTokens) => void,
  clear: () => void
): Promise<string | null> {
  const outcome = await refreshSessionOnce({
    force: options?.force,
    persona: options?.persona,
  });
  if (outcome.status === 'unauthorized') {
    clear();
    noSession.current = true;
    return null;
  }
  if (outcome.status === 'failed') {
    return tokenStillUsable(token, expiresAtMs);
  }
  apply(outcome.tokens);
  return outcome.tokens.access_token;
}

export const SessionAuthProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const auth0 = useAuth0();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const leavingAfterLogoutRef = useRef(false);

  // Memory-only passwordless session (no localStorage)
  const [passwordlessAccessToken, setPasswordlessAccessToken] = useState<string | null>(null);
  const [passwordlessIdToken, setPasswordlessIdToken] = useState<string | null>(null);
  const [passwordlessExpiresAtMs, setPasswordlessExpiresAtMs] = useState<number>(0);
  const [isSessionReady, setIsSessionReady] = useState(false);
  const passwordlessAccessTokenRef = useRef<string | null>(null);
  const passwordlessExpiresAtMsRef = useRef(0);
  /**
   * Set only after the cookie session is rejected (401).
   * A network failure must not latch this, or the tab cannot recover.
   */
  const noSessionRef = useRef(false);

  const applyPasswordlessTokens = useCallback((data: PasswordlessTokens) => {
    const expiresAtMs = Date.now() + (data.expires_in || 0) * 1000;
    noSessionRef.current = false;
    passwordlessAccessTokenRef.current = data.access_token;
    passwordlessExpiresAtMsRef.current = expiresAtMs;
    setPasswordlessAccessToken(data.access_token);
    setPasswordlessIdToken(data.id_token || null);
    setPasswordlessExpiresAtMs(expiresAtMs);
  }, []);

  // Hydrate session from cookie on mount
  useEffect(() => {
    let isMounted = true;

    const hydrateSession = async () => {
      const outcome = await refreshSessionOnce();
      if (!isMounted) return;
      if (outcome.status === 'ok') applyPasswordlessTokens(outcome.tokens);
      else if (outcome.status === 'unauthorized') noSessionRef.current = true;
      setIsSessionReady(true);
    };

    void hydrateSession();

    return () => {
      isMounted = false;
    };
  }, [applyPasswordlessTokens]);

  const passwordlessUser = useMemo((): SessionAuthUser | undefined => {
    if (!passwordlessIdToken) return undefined;
    const payload = decodeJwtPayload(passwordlessIdToken);
    if (!payload?.sub || typeof payload.sub !== 'string') return undefined;
    return {
      ...payload,
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      email_verified:
        typeof payload.email_verified === 'boolean'
          ? payload.email_verified
          : undefined,
    };
  }, [passwordlessIdToken]);

  const isPasswordlessAuthenticated = useMemo(() => {
    if (!passwordlessAccessToken) return false;
    return passwordlessExpiresAtMs > Date.now() + 30_000;
  }, [passwordlessAccessToken, passwordlessExpiresAtMs]);

  const isLoading = useMemo(
    () =>
      auth0.isLoading || (!auth0.isAuthenticated && !isSessionReady),
    [auth0.isLoading, auth0.isAuthenticated, isSessionReady]
  );

  const clearPasswordlessSession = useCallback(() => {
    passwordlessAccessTokenRef.current = null;
    passwordlessExpiresAtMsRef.current = 0;
    setPasswordlessAccessToken(null);
    setPasswordlessIdToken(null);
    setPasswordlessExpiresAtMs(0);
  }, []);

  const setPasswordlessSession = useCallback(
    (data: {
      access_token: string;
      id_token?: string;
      token_type: string;
      expires_in: number;
    }) => {
      applyPasswordlessTokens(data);
    },
    [applyPasswordlessTokens]
  );

  const getAccessToken = useCallback(
    async (options?: {
      refresh?: boolean;
      force?: boolean;
      persona?: string | null;
    }) => {
      if (auth0.isAuthenticated && auth0.getAccessTokenSilently) {
        const storedPersona = readStoredActivePersonaSlug();
        const persona =
          options?.persona !== undefined
            ? options.persona ?? storedPersona
            : storedPersona;
        if (options?.force || options?.persona !== undefined) {
          return await auth0.getAccessTokenSilently({
            cacheMode: 'off',
            authorizationParams: { active_persona: persona },
          });
        }
        return await auth0.getAccessTokenSilently(personaAuthorizationParams());
      }

      const token = passwordlessAccessTokenRef.current;
      const expiresAtMs = passwordlessExpiresAtMsRef.current;
      const needsForcedRefresh =
        options?.force === true || options?.persona !== undefined;
      if (
        token &&
        expiresAtMs > Date.now() + 30_000 &&
        !needsForcedRefresh
      ) {
        return token;
      }
      if (options?.refresh === false) return null;
      // A 401 means there is no cookie. A network/5xx failure must not latch.
      if (
        skipAnonymousRefresh(
          noSessionRef.current,
          token,
          needsForcedRefresh,
          options?.refresh
        )
      ) {
        return null;
      }
      return settlePasswordlessRefresh(
        token,
        expiresAtMs,
        noSessionRef,
        options,
        applyPasswordlessTokens,
        clearPasswordlessSession
      );
    },
    [
      auth0.isAuthenticated,
      auth0.getAccessTokenSilently,
      applyPasswordlessTokens,
      clearPasswordlessSession,
    ]
  );

  useEffect(() => {
    // A page restored from the back/forward cache must not keep showing the old session.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && leavingAfterLogoutRef.current) {
        window.location.reload();
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const logout = useCallback(
    async (options?: LogoutOptions) => {
      const reason = options?.reason;
      // A request failing while the user is logging out must not undo that navigation.
      if (reason === 'expired' && leavingAfterLogoutRef.current) return;

      const goHome = reason !== 'expired' && reason !== 'switch';
      clearSwitchAccountRoute();
      if (goHome || reason === 'switch') {
        leavingAfterLogoutRef.current = goHome;
        setIsLoggingOut(true);
      }
      resetPostHogUser();
      resetHeyCatchUser();
      clearDashboardDataCache();
      clearAiImageCleanupPreferenceCache();
      // Chat history must not outlive the session in this tab (it can hold order/address data).
      clearAssistantChatStorage();
      clearPasswordlessSession();
      noSessionRef.current = true;
      // Call backend logout to clear session cookie
      try {
        await fetch(environment.apiUrl + '/auth/login/logout', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'X-Client-Platform': 'web',
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
      } catch {
        // Ignore logout errors
      }
      try {
        if (auth0.isAuthenticated && auth0.logout) {
          if (reason === 'switch') rememberSwitchAccountRoute();
          await auth0.logout({
            logoutParams: { returnTo: logoutAuth0ReturnTo() },
          } as any);
        } else if (goHome) {
          redirectAfterLogout();
        } else {
          setIsLoggingOut(false);
        }
      } catch (error) {
        leavingAfterLogoutRef.current = false;
        setIsLoggingOut(false);
        throw error;
      }
    },
    [auth0.isAuthenticated, auth0.logout, clearPasswordlessSession]
  );

  const value: SessionAuthContextType = {
    isAuthenticated: auth0.isAuthenticated || isPasswordlessAuthenticated,
    isSessionReady: auth0.isAuthenticated || isSessionReady,
    isLoading,
    user: (auth0.user as SessionAuthUser | undefined) || passwordlessUser,
    getAccessToken,
    logout,
    isLoggingOut,
    setPasswordlessSession,
    clearPasswordlessSession,
  };

  return (
    <SessionAuthContext.Provider value={value}>
      {children}
    </SessionAuthContext.Provider>
  );
};

export const useOptionalSessionAuth = (): SessionAuthContextType | null =>
  useContext(SessionAuthContext) ?? null;

export const useSessionAuth = (): SessionAuthContextType => {
  const ctx = useContext(SessionAuthContext);
  if (!ctx) {
    throw new Error('useSessionAuth must be used within SessionAuthProvider');
  }
  return ctx;
};
