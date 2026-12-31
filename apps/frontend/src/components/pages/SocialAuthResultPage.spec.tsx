import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React, { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { SocialAuthResultPage } from './SocialAuthResultPage';

const mockPost = jest.fn();
const mockGetAccessToken = jest.fn();
let mockAuthenticated = false;

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string) => fallback,
    i18n: { language: 'en' },
  }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost }),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({
  useSessionAuth: () => ({
    getAccessToken: mockGetAccessToken,
    isAuthenticated: mockAuthenticated,
    isLoading: false,
    isSessionReady: true,
  }),
}));
jest.mock('../../utils/posthog', () => ({ capturePostHogEvent: jest.fn() }));
jest.mock('../auth/SocialSignupAddPhonePrompt', () => ({
  SocialSignupAddPhonePrompt: ({
    open,
    onDone,
  }: {
    open: boolean;
    onDone: () => void;
  }) => (open ? <button onClick={onDone}>Skip phone</button> : null),
}));

let sequence = 0;

function Location() {
  const location = useLocation();
  return (
    <div data-testid="location">{location.pathname + location.search}</div>
  );
}

function App({ hidden = false }: { hidden?: boolean }) {
  return (
    <StrictMode>
      <MemoryRouter initialEntries={['/auth/social-result']}>
        <Routes>
          <Route
            path="/auth/social-result"
            element={
              hidden ? <div>Switching session</div> : <SocialAuthResultPage />
            }
          />
          <Route path="*" element={<Location />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>
  );
}

function openResult(status = 'finish_required', extra = '') {
  sequence++;
  const fragment =
    '#status=' +
    status +
    '&provider=google&intent=client&firstName=Ana&finishToken=code-' +
    sequence +
    '&linkToken=link-' +
    sequence +
    extra;
  window.history.replaceState(null, '', '/auth/social-result' + fragment);
}

function submitSignup(container: HTMLElement) {
  fireEvent.submit(container.querySelector('form') as HTMLFormElement);
}

function acceptTerms() {
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByTestId('signup-consent-notice')).toBeTruthy();
}

describe('SocialAuthResultPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockPost.mockReset();
    mockGetAccessToken.mockReset();
    mockAuthenticated = false;
    mockGetAccessToken.mockImplementation(async () =>
      mockAuthenticated ? 'session' : null
    );
  });

  it('continues to the intended destination when signing in remounts the page', async () => {
    openResult(
      'finish_required',
      '&returnTo=' + encodeURIComponent('/business/onboarding')
    );
    const holder: { view?: ReturnType<typeof render> } = {};
    mockPost.mockResolvedValue({
      data: {
        success: true,
        returnTo: '/business/onboarding',
        promptAddPhone: false,
      },
    });
    mockGetAccessToken.mockImplementation(async () => {
      mockAuthenticated = true;
      await act(async () => {
        holder.view?.rerender(<App hidden />);
      });
      return 'session';
    });

    const view = render(<App />);
    holder.view = view;
    acceptTerms();
    submitSignup(view.container);
    await screen.findByText('Switching session');
    view.rerender(<App />);

    expect((await screen.findByTestId('location')).textContent).toBe(
      '/business/onboarding'
    );
    expect(screen.queryByText('Sign-in could not be completed')).toBeNull();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('deduplicates repeated submissions and waits for an in-flight redemption after remount', async () => {
    openResult();
    let resolve!: (value: unknown) => void;
    mockPost.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        })
    );
    const view = render(<App />);
    acceptTerms();
    submitSignup(view.container);
    submitSignup(view.container);
    expect(mockPost).toHaveBeenCalledTimes(1);

    view.unmount();
    render(<App />);
    expect(screen.queryByText('Sign-in could not be completed')).toBeNull();

    mockAuthenticated = true;
    await act(async () => {
      resolve({ data: { success: true, returnTo: '/app' } });
    });
    expect((await screen.findByTestId('location')).textContent).toBe('/app');
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('reuses a completed redemption when the original fragment is reopened', async () => {
    openResult();
    const originalUrl = window.location.pathname + window.location.hash;
    mockPost.mockResolvedValue({
      data: { success: true, returnTo: '/app', promptAddPhone: true },
    });
    mockGetAccessToken.mockImplementation(async () => {
      mockAuthenticated = true;
      return 'session';
    });
    const view = render(<App />);
    acceptTerms();
    submitSignup(view.container);
    await screen.findByText('Skip phone');
    view.unmount();

    const restored = render(<App />);
    fireEvent.click(await screen.findByText('Skip phone'));
    expect((await screen.findByTestId('location')).textContent).toBe('/app');

    restored.unmount();
    window.history.replaceState(null, '', originalUrl);
    const reopened = render(<App />);
    await waitFor(() =>
      expect(reopened.getByTestId('location').textContent).toBe('/app')
    );
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('routes a signed-in user away from an interrupted result', async () => {
    openResult('error', '&returnTo=%2Fbusiness%2Fdashboard');
    mockAuthenticated = true;
    render(<App />);
    expect((await screen.findByTestId('location')).textContent).toBe('/app');
    expect(screen.queryByText('Sign-in could not be completed')).toBeNull();
  });

  it('still shows the error when the provider cancelled and the user is signed out', async () => {
    openResult('error');
    render(<App />);
    expect(
      await screen.findByText('Sign-in could not be completed')
    ).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('allows retrying after a failed signup while signed out', async () => {
    openResult();
    mockPost
      .mockRejectedValueOnce({
        response: { data: { error: 'Try again later' } },
      })
      .mockResolvedValueOnce({
        data: { success: true, returnTo: '/auth/social-result' },
      });
    const view = render(<App />);
    acceptTerms();
    submitSignup(view.container);
    expect(await screen.findByText('Try again later')).toBeTruthy();

    submitSignup(view.container);
    expect((await screen.findByTestId('location')).textContent).toBe('/app');
    expect(mockPost).toHaveBeenCalledTimes(2);
  });
  it('sends a legacy business social sign-in destination to the app', async () => {
    openResult(
      'signed_in',
      '&returnTo=' + encodeURIComponent('/business/dashboard/')
    );
    mockAuthenticated = true;
    render(<App />);
    expect((await screen.findByTestId('location')).textContent).toBe('/app');
  });

  it('keeps existing business dashboard subpages as social destinations', async () => {
    openResult('signed_in', '&returnTo=%2Fbusiness%2Fdashboard%2Ftodo');
    mockAuthenticated = true;
    render(<App />);
    expect((await screen.findByTestId('location')).textContent).toBe(
      '/business/dashboard/todo'
    );
  });
});
