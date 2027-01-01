import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import React, { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  SessionAuthProvider,
  useSessionAuth,
} from '../../contexts/SessionAuthContext';
import * as logoutNavigation from '../../utils/logoutNavigation';
import { getSiteHostRole } from '../../utils/siteHosts';
import ProtectedRoute from './ProtectedRoute';
import NoPermission from './NoPermission';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';

jest.unmock('../../contexts/SessionAuthContext');

const mockUseAuth0 = jest.fn();
jest.mock('@auth0/auth0-react', () => ({
  useAuth0: () => mockUseAuth0(),
}));
jest.mock('../../config/environment', () => ({
  environment: { apiUrl: 'https://dev.api.rendasua.com/api' },
}));
jest.mock('../../services/tokenService', () => ({
  personaAuthorizationParams: () => ({}),
}));
jest.mock('../../utils/siteHosts', () => ({
  ...jest.requireActual('../../utils/siteHosts'),
  getSiteHostRole: jest.fn(() => 'app'),
}));
jest.mock('../../hooks/useClientFlags', () => ({
  useClientFlags: () => ({ loaded: true, flags: {} }),
}));
jest.mock('../common/LoadingPage', () => ({ message }: { message: string }) => (
  <div>{message}</div>
));
jest.mock('../pages/EmailVerificationPage', () => () => (
  <div>verify email</div>
));
jest.mock('./LoginMethodDialog', () => ({
  __esModule: true,
  default: ({
    returnTo,
    onClose,
  }: {
    returnTo: string;
    onClose: () => void;
  }) => (
    <div role="dialog">
      <span>{returnTo}</span>
      <button onClick={onClose}>close dialog</button>
    </div>
  ),
}));

let mockLanguage: 'en' | 'fr' = 'en';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      const dict =
        mockLanguage === 'fr'
          ? require('../../../public/locales/fr.json')
          : require('../../../public/locales/en.json');
      let value: unknown = dict;
      for (const part of key.split('.')) {
        value =
          value && typeof value === 'object'
            ? (value as Record<string, unknown>)[part]
            : undefined;
      }
      return typeof value === 'string' ? value : fallback ?? key;
    },
  }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <SessionAuthProvider>{children}</SessionAuthProvider>
);

function auth0(
  isAuthenticated: boolean,
  logout = jest.fn().mockResolvedValue(undefined)
) {
  mockUseAuth0.mockReturnValue({
    isAuthenticated,
    isLoading: false,
    user: isAuthenticated
      ? { sub: 'auth0|alice', email: 'a@example.com', email_verified: true }
      : undefined,
    getAccessTokenSilently: jest.fn(),
    loginWithRedirect: jest.fn(),
    logout,
  });
  return logout;
}

beforeEach(() => {
  mockLanguage = 'en';
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  (getSiteHostRole as jest.Mock).mockReturnValue('app');
  auth0(false);
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: false, status: 401 }) as unknown as typeof fetch;
  jest
    .spyOn(logoutNavigation, 'redirectAfterLogout')
    .mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function signedInPasswordless() {
  const hook = renderHook(() => useSessionAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.isSessionReady).toBe(true));
  act(() => {
    hook.result.current.setPasswordlessSession({
      access_token: 'local-token',
      token_type: 'Bearer',
      expires_in: 3600,
    });
  });
  return hook;
}

describe('web logout navigation', () => {
  it('sends a passwordless session to the marketplace after clearing the cookie', async () => {
    const order: string[] = [];
    const hook = await signedInPasswordless();
    (global.fetch as jest.Mock).mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/login/logout')) order.push('cookie cleared');
      return { ok: true, status: 200 };
    });
    (logoutNavigation.redirectAfterLogout as jest.Mock).mockImplementation(
      () => {
        order.push('home');
      }
    );
    await act(async () => {
      await hook.result.current.logout();
    });
    expect(order).toEqual(['cookie cleared', 'home']);
    expect(hook.result.current.isAuthenticated).toBe(false);
    expect(hook.result.current.isLoggingOut).toBe(true);
  });

  it('still goes home when the backend logout request fails', async () => {
    const hook = await signedInPasswordless();
    (global.fetch as jest.Mock).mockRejectedValue(new Error('offline'));
    await act(async () => {
      await hook.result.current.logout();
    });
    expect(logoutNavigation.redirectAfterLogout).toHaveBeenCalledTimes(1);
  });

  it('returns Auth0 users to the app origin', async () => {
    const logout = auth0(true);
    const hook = renderHook(() => useSessionAuth(), { wrapper });
    await act(async () => {
      await hook.result.current.logout();
    });
    expect(logout).toHaveBeenCalledWith({
      logoutParams: { returnTo: window.location.origin },
    });
  });

  it('uses the app host for every host role', () => {
    expect(logoutNavigation.logoutMarketplaceUrl()).toBe(
      window.location.origin + '/'
    );
    (getSiteHostRole as jest.Mock).mockReturnValue('combined');
    expect(logoutNavigation.logoutMarketplaceUrl()).toBe(
      window.location.origin + '/items'
    );
    (getSiteHostRole as jest.Mock).mockReturnValue('marketing');
    expect(logoutNavigation.logoutAuth0ReturnTo()).toBe(
      require('../../utils/siteHosts').appOrigin()
    );
  });

  it('keeps the current page when a passwordless session expires or the user switches account', async () => {
    const hook = await signedInPasswordless();
    await act(async () => {
      await hook.result.current.logout({ reason: 'expired' });
    });
    await act(async () => {
      await hook.result.current.logout({ reason: 'switch' });
    });
    expect(logoutNavigation.redirectAfterLogout).not.toHaveBeenCalled();
    expect(hook.result.current.isLoggingOut).toBe(false);
  });

  it('restores the original route after an Auth0 account switch', async () => {
    auth0(true);
    window.history.replaceState(null, '', '/admin/orders?status=late');
    const hook = renderHook(() => useSessionAuth(), { wrapper });
    await act(async () => {
      await hook.result.current.logout({ reason: 'switch' });
    });
    window.history.replaceState(null, '', '/');
    logoutNavigation.restoreSwitchAccountRoute();
    expect(window.location.pathname + window.location.search).toBe(
      '/admin/orders?status=late'
    );
  });
});

function renderPage(path: string, content: React.ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionAuthProvider>
        <Routes>
          <Route path="*" element={content} />
        </Routes>
      </SessionAuthProvider>
    </MemoryRouter>
  );
}

describe('protected route sign-in', () => {
  it.each(['en', 'fr'] as const)(
    'opens sign-in with returnTo in %s',
    async (language) => {
      mockLanguage = language;
      const dict = language === 'fr' ? fr : en;
      renderPage(
        '/orders?tab=active#details',
        <ProtectedRoute>
          <div>private orders</div>
        </ProtectedRoute>
      );
      const dialog = await screen.findByRole('dialog');
      expect(dialog.textContent).toContain('/orders?tab=active#details');
      expect(screen.queryByText('private orders')).toBeNull();
      expect(
        screen.getByText(dict.auth.signInRequired.description)
      ).toBeTruthy();
      expect(screen.queryByText('Access Denied')).toBeNull();

      fireEvent.click(screen.getByText('close dialog'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(
        screen.getByRole('button', { name: dict.auth.signInRequired.cta })
      );
      expect(await screen.findByRole('dialog')).toBeTruthy();
    }
  );

  it.each(['en', 'fr'] as const)(
    'shows a signed-in user without permission a way out in %s',
    async (language) => {
      mockLanguage = language;
      auth0(true);
      const dict = language === 'fr' ? fr : en;
      renderPage('/admin', <NoPermission />);
      expect(screen.getByText(dict.auth.noPermission.title)).toBeTruthy();
      expect(
        screen
          .getByRole('link', { name: dict.auth.noPermission.goHome })
          .getAttribute('href')
      ).toBe('/');
      fireEvent.click(
        screen.getByRole('button', {
          name: dict.auth.noPermission.switchAccount,
        })
      );
      await waitFor(() => expect(mockUseAuth0().logout).toHaveBeenCalled());
    }
  );

  it('shows sign-in instead of no permission when signed out', async () => {
    renderPage('/admin-tools', <NoPermission />);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(en.auth.noPermission.title)).toBeNull();
  });
});
