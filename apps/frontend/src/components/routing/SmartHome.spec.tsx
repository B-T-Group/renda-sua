import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import SmartHome from './SmartHome';
import ProtectedRoute from '../auth/ProtectedRoute';
import {
  isMarketingPath,
  postLoginDestination,
} from '../../utils/marketingRoutes';
import { crossHostRedirectUrl, getSiteHostRole } from '../../utils/siteHosts';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockSession: any;
let mockProfile: any;
let mockRole: 'marketing' | 'app' | 'combined' = 'combined';

jest.mock('../../utils/siteHosts', () => ({
  ...jest.requireActual('../../utils/siteHosts'),
  getSiteHostRole: (hostname?: string) =>
    hostname === undefined
      ? mockRole
      : jest.requireActual('../../utils/siteHosts').getSiteHostRole(hostname),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => mockSession,
  useOptionalSessionAuth: () => mockSession,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfile,
  useOptionalUserProfileContext: () => mockProfile,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));
jest.mock('../pages/HomePage', () => () => <div>Marketing homepage</div>);
jest.mock('../auth/LoginMethodDialog', () => () => <div>Sign in dialog</div>);
jest.mock('../../hooks/useClientFlags', () => ({
  ...jest.requireActual('../../hooks/useClientFlags'),
  useClientFlags: () => ({ loaded: true, flags: {} }),
}));
jest.mock('../common/LoadingPage', () => () => <div>Loading</div>);
jest.mock('@auth0/auth0-react', () => ({
  useAuth0: () => ({ loginWithRedirect: jest.fn() }),
}));

function Where() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="path">{location.pathname + location.search}</div>
      <button
        onClick={() =>
          navigate(postLoginDestination(location.pathname + location.search))
        }
      >
        finish login
      </button>
    </>
  );
}
const mount = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/" element={<SmartHome />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <div>Dashboard</div>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<div>Other page</div>} />
      </Routes>
      <Where />
    </MemoryRouter>
  );
const path = () => screen.getByTestId('path').textContent;
function persona(userType: string) {
  mockProfile = { ...mockProfile, userType, personas: [userType] };
}

beforeEach(() => {
  localStorage.clear();
  mockRole = 'combined';
  mockSession = {
    isAuthenticated: true,
    isSessionReady: true,
    isLoading: false,
    user: null,
  };
  mockProfile = {
    loading: false,
    userType: 'business',
    personas: ['business'],
    delegations: [],
    needsPersonaSelection: false,
    needsContextSelection: false,
    isProfileComplete: true,
    isDelegationContext: false,
    profile: { id: 'u1' },
  };
});

describe('root path on the marketing host', () => {
  beforeEach(() => {
    mockRole = 'marketing';
  });

  it.each(['client', 'business', 'agent'])(
    'shows the marketing homepage to a signed-in %s without reading the session',
    async (role) => {
      persona(role);
      mount('/');
      expect(await screen.findByText('Marketing homepage')).toBeTruthy();
      expect(path()).toBe('/');
    }
  );
});

describe('root path on the app host', () => {
  beforeEach(() => {
    mockRole = 'app';
  });

  it.each([
    ['business', '/dashboard'],
    ['agent', '/dashboard'],
    ['client', '/items'],
  ])('sends a signed-in %s to their persona home', (role, expected) => {
    persona(role);
    mount('/');
    expect(path()).toBe(expected);
  });

  it('sends visitors to the marketplace and keeps attribution parameters', () => {
    mockSession.isAuthenticated = false;
    mount('/?utm_source=facebook&openApp=1');
    expect(path()).toBe('/items?utm_source=facebook');
  });

  it.each([
    [{ isProfileComplete: false }, '/complete-profile'],
    [{ needsPersonaSelection: true }, '/select-persona'],
    [{ isDelegationContext: true }, '/delegate/orders'],
  ])('preserves onboarding and delegation routing %#', (patch, expected) => {
    mockProfile = { ...mockProfile, ...patch };
    mount('/');
    expect(path()).toBe(expected);
  });
});

describe('root path on localhost (one host)', () => {
  it('shows the homepage to signed-out visitors', async () => {
    mockSession.isAuthenticated = false;
    mount('/');
    expect(await screen.findByText('Marketing homepage')).toBeTruthy();
  });

  it('sends a signed-in business to its dashboard', () => {
    mount('/');
    expect(path()).toBe('/dashboard');
  });

  it.each([
    ['business', '/dashboard'],
    ['agent', '/dashboard'],
    ['client', '/items?utm_source=facebook'],
  ])('sends a %s to their app home after signing in', async (role, expected) => {
    persona(role);
    mockSession.isAuthenticated = false;
    mount('/?utm_source=facebook');
    await screen.findByText('Marketing homepage');
    mockSession.isAuthenticated = true;
    fireEvent.click(screen.getByText('finish login'));
    expect(path()).toBe(expected);
  });

  it('still protects the dashboard', () => {
    mockSession.isAuthenticated = false;
    mount('/dashboard');
    expect(screen.getByText('Sign in required')).toBeTruthy();
    expect(screen.queryByText('Dashboard')).toBeNull();
  });
});

describe('post-login destination', () => {
  it('returns to the app home or the intended page', () => {
    expect(postLoginDestination()).toBe('/');
    expect(postLoginDestination('/for-business?utm_source=x')).toBe('/');
    expect(postLoginDestination('/checkout?step=2')).toBe('/checkout?step=2');
    expect(postLoginDestination('/items/123')).toBe('/items/123');
    expect(isMarketingPath('/support/tickets')).toBe(false);
    expect(isMarketingPath('/terms/')).toBe(true);
  });
});

describe('host split redirects', () => {
  const at = (hostname: string, pathname: string, search = '', hash = '') =>
    crossHostRedirectUrl({ hostname, pathname, search, hash });

  it('maps hosts to roles', () => {
    expect(getSiteHostRole('rendasua.com')).toBe('marketing');
    expect(getSiteHostRole('www.rendasua.com')).toBe('marketing');
    expect(getSiteHostRole('dev.rendasua.com')).toBe('marketing');
    expect(getSiteHostRole('app.rendasua.com')).toBe('app');
    expect(getSiteHostRole('dev-app.rendasua.com')).toBe('app');
    expect(getSiteHostRole('localhost')).toBe('combined');
    expect(getSiteHostRole('main.d123.amplifyapp.com')).toBe('combined');
  });

  it('sends app routes on the marketing host to the app host, keeping query and hash', () => {
    expect(at('rendasua.com', '/items/abc', '?utm_source=qr', '#photos')).toBe(
      'https://app.rendasua.com/items/abc?utm_source=qr#photos'
    );
    expect(at('www.rendasua.com', '/store/loc-1')).toBe(
      'https://app.rendasua.com/store/loc-1'
    );
    expect(at('dev.rendasua.com', '/items/abc')).toBe(
      'https://dev-app.rendasua.com/items/abc'
    );
    expect(at('dev.rendasua.com', '/auth/social-result', '', '#status=ok')).toBe(
      'https://dev-app.rendasua.com/auth/social-result#status=ok'
    );
  });

  it('keeps marketing pages on the marketing host', () => {
    for (const p of ['/', '/for-business', '/blog/post', '/privacy', '/support']) {
      expect(at('rendasua.com', p)).toBeNull();
    }
    expect(at('rendasua.com', '/support/tickets')).toBe(
      'https://app.rendasua.com/support/tickets'
    );
  });

  it('moves the legacy ?openApp=1 entry from the marketing host to the app host', () => {
    expect(at('rendasua.com', '/', '?openApp=1&utm_source=pwa')).toBe(
      'https://app.rendasua.com/?utm_source=pwa'
    );
  });

  it('sends marketing pages on the app host to the marketing host', () => {
    expect(at('app.rendasua.com', '/for-business', '?a=1')).toBe(
      'https://rendasua.com/for-business?a=1'
    );
    expect(at('dev-app.rendasua.com', '/blog/x')).toBe(
      'https://dev.rendasua.com/blog/x'
    );
    expect(at('app.rendasua.com', '/')).toBeNull();
    expect(at('app.rendasua.com', '/items/1')).toBeNull();
  });

  it('never redirects on localhost or unknown hosts', () => {
    expect(at('localhost', '/items/1')).toBeNull();
    expect(at('localhost', '/for-business')).toBeNull();
  });
});
