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
  withInstalledAppEntry,
} from '../../utils/marketingRoutes';
import { useMarketingCta } from '../../hooks/useMarketingCta';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockSession: any;
let mockProfile: any;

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

describe('marketing homepage for signed-in users', () => {
  it.each(['client', 'business', 'agent'])(
    'shows the homepage to a signed-in %s',
    async (role) => {
      persona(role);
      mount('/');
      expect(await screen.findByText('Marketing homepage')).toBeTruthy();
      expect(path()).toBe('/');
    }
  );

  it('shows the homepage to signed-out visitors', async () => {
    mockSession.isAuthenticated = false;
    mount('/');
    expect(await screen.findByText('Marketing homepage')).toBeTruthy();
  });

  it.each([
    ['business', '/dashboard'],
    ['agent', '/dashboard'],
    ['client', '/items?utm_source=facebook'],
  ])(
    'sends a %s to their app home after signing in',
    async (role, expected) => {
      persona(role);
      mount('/?utm_source=facebook');
      await screen.findByText('Marketing homepage');
      fireEvent.click(screen.getByText('finish login'));
      expect(path()).toBe(expected);
    }
  );

  it.each([
    [{ isProfileComplete: false }, '/complete-profile'],
    [{ needsPersonaSelection: true }, '/select-persona'],
    [{ isDelegationContext: true }, '/delegate/orders'],
  ])('preserves onboarding and delegation routing %#', (patch, expected) => {
    mockProfile = { ...mockProfile, ...patch };
    mount('/?openApp=1');
    expect(path()).toBe(expected);
  });

  it('still protects the dashboard', () => {
    mockSession.isAuthenticated = false;
    mount('/dashboard');
    expect(screen.getByText('Access Denied')).toBeTruthy();
    expect(screen.queryByText('Dashboard')).toBeNull();
  });

  it('preserves intended return pages', () => {
    expect(postLoginDestination()).toBe('/?openApp=1');
    expect(postLoginDestination('/for-business?utm_source=x')).toBe(
      '/?openApp=1'
    );
    expect(postLoginDestination('/blog/article')).toBe('/?openApp=1');
    expect(postLoginDestination('/checkout?step=2')).toBe('/checkout?step=2');
    expect(postLoginDestination('/items/123')).toBe('/items/123');
    expect(isMarketingPath('/support/tickets')).toBe(false);
    expect(isMarketingPath('/dashboard')).toBe(false);
    expect(isMarketingPath('/terms/')).toBe(true);
  });

  it('launches an installed app into the app entry', () => {
    const original = window.matchMedia;
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });
    window.history.replaceState(null, '', '/?utm_source=pwa');
    try {
      withInstalledAppEntry();
      expect(window.location.pathname + window.location.search).toBe(
        '/?utm_source=pwa&openApp=1'
      );
    } finally {
      window.matchMedia = original;
      window.history.replaceState(null, '', '/');
    }
  });
});

describe('marketing calls to action', () => {
  function Probe() {
    const cta = useMarketingCta();
    return (
      <pre data-testid="cta">
        {JSON.stringify({
          dashboard: cta.dashboard,
          business: cta.business,
          agent: cta.agent,
        })}
      </pre>
    );
  }
  const read = () => JSON.parse(screen.getByTestId('cta').textContent || '{}');

  it('leaves guest calls to action unchanged', () => {
    mockSession.isAuthenticated = false;
    render(<Probe />);
    expect(read()).toEqual({ dashboard: null, business: null, agent: null });
  });

  it('sends a client to existing business and agent onboarding', () => {
    persona('client');
    render(<Probe />);
    expect(read().dashboard.to).toBe('/items');
    expect(read().business.to).toBe('/profile?addPersona=business');
    expect(read().agent.to).toBe('/profile?addPersona=agent');
  });

  it('sends an existing business to its dashboard', () => {
    render(<Probe />);
    expect(read().business).toEqual({
      to: '/dashboard',
      label: 'Go to my dashboard',
    });
  });

  it('lets a user with both roles choose the existing business role', () => {
    persona('client');
    mockProfile.personas = ['client', 'business'];
    render(<Probe />);
    expect(read().business.to).toBe('/select-persona?choose=1');
  });
});
