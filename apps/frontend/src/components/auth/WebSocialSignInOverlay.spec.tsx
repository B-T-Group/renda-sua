import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import WebSocialSignInOverlay from './WebSocialSignInOverlay';
import WebSocialSignInError from './WebSocialSignInError';
import { webSocialSignIn } from '../../utils/webSocialSignIn';

let mockAuth = {
  isAuthenticated: true,
  isLoading: false,
  logout: jest.fn(() => Promise.resolve()),
};
let mockProfile: { loading: boolean; error: string | null } = {
  loading: false,
  error: null,
};

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (_k: string, f: string) => f,
  }),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => mockAuth,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfile,
}));
jest.mock('./LoginMethodDialog', () => ({
  __esModule: true,
  default: () => {
    const ErrorAlert = jest.requireActual('./WebSocialSignInError').default;
    return (
      <div data-testid="login-dialog">
        Login
        <ErrorAlert />
      </div>
    );
  },
}));

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function show(url: string, route: string) {
  window.history.replaceState({}, '', url);
  webSocialSignIn.resetForTests();
  const tree = (path: string) => (
    <MemoryRouter key={path} initialEntries={[path]}>
      <Where />
      <WebSocialSignInOverlay />
    </MemoryRouter>
  );
  const view = render(tree(route));
  return { ...view, go: (path: string) => view.rerender(tree(path)) };
}

describe('web social sign-in overlay', () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockAuth = {
      isAuthenticated: true,
      isLoading: false,
      logout: jest.fn(() => Promise.resolve()),
    };
    mockProfile = { loading: false, error: null };
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('stays visible through the result page until the account has loaded', async () => {
    mockProfile.loading = true;
    const view = show(
      '/auth/social-result#status=signed_in',
      '/auth/social-result'
    );
    expect(screen.getByText('Signing you in…')).toBeTruthy();
    view.go('/items');
    expect(screen.getByText('Signing you in…')).toBeTruthy();
    mockProfile.loading = false;
    view.go('/business');
    await waitFor(() =>
      expect(screen.queryByText('Signing you in…')).toBeNull()
    );
  });

  it('covers an Auth0 callback', () => {
    mockAuth.isLoading = true;
    show('/app?code=abc&state=xyz', '/app');
    expect(screen.getByText('Signing you in…')).toBeTruthy();
  });

  it.each([
    'link_required',
    'finish_required',
    'confirm_required',
    'add_business',
  ])('does not cover the %s step', (status) => {
    show('/auth/social-result#status=' + status, '/auth/social-result');
    expect(screen.queryByText('Signing you in…')).toBeNull();
  });

  it('opens login with an error when social sign-in is cancelled', async () => {
    mockAuth.isAuthenticated = false;
    show('/auth/social-result#status=error', '/auth/social-result');
    expect(await screen.findByTestId('web-social-login-error')).toBeTruthy();
    expect(screen.getByTestId('where').textContent).toBe('/items');
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(webSocialSignIn.getSnapshot().error).toBe(false);
  });

  it('offers retry and sign out after 15 seconds', async () => {
    jest.useFakeTimers();
    mockProfile.loading = true;
    show('/auth/social-result#status=signed_in', '/auth/social-result');
    act(() => {
      jest.advanceTimersByTime(15000);
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    });
    expect(mockAuth.logout).toHaveBeenCalled();
  });

  it('renders no error when there was none', () => {
    show('/items', '/items');
    const view = render(<WebSocialSignInError />);
    expect(view.container.textContent).toBe('');
  });
});
