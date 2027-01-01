import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Text } from 'react-native';
import { observable, runInAction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { render } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { MobileSocialAuthButtons } from './MobileSocialAuthButtons';
import { SocialSigningInOverlay } from './SocialSigningInOverlay';
import { socialSignInTransition } from '../../utils/socialSignInTransition';

jest.mock('expo-crypto', () => ({
  digestStringAsync: jest.fn(),
  CryptoDigestAlgorithm: {},
}));
jest.mock('@/stores/RootStore', () => ({
  useStore: () => mockStore,
}));
jest.mock('@/services/socialAuthService', () => ({
  ...jest.requireActual('@/services/socialAuthService'),
  getAvailableNativeSocialProviders: jest.fn(() =>
    Promise.resolve({ google: true, apple: false })
  ),
  signInWithGoogleNative: jest.fn(),
  signInWithAppleNative: jest.fn(),
}));
jest.mock('../PhoneNumberInput', () => ({
  __esModule: true,
  default: () => null,
}));

const mockApply = jest.fn();
const mockLogout = jest.fn();
const mockAuth = observable(
  {
    isAuthenticated: false,
    signupWelcomePending: false,
    signupCreditsPending: false,
    applySocialSessionTokens: mockApply,
    logout: mockLogout,
  },
  { applySocialSessionTokens: false, logout: false }
);
const mockPersona = observable(
  {
    showMainApp: false,
    showPersonaError: false,
    showPersonaPicker: false,
    showNoAgent: false,
    loadError: null,
    retryAfterError: jest.fn(),
    reset: jest.fn(),
  },
  { retryAfterError: false, reset: false }
);
const mockStore = { auth: mockAuth, persona: mockPersona };

import { signInWithGoogleNative } from '@/services/socialAuthService';

const google = signInWithGoogleNative as jest.Mock;
const signedIn = {
  status: 'signed_in',
  accessToken: 'access',
  expiresIn: 3600,
  user: {},
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const Inner = observer(() => (
  <>
    {mockStore.auth.isAuthenticated ? (
      <Text>{mockStore.persona.showMainApp ? 'Home' : 'Account gate'}</Text>
    ) : (
      <MobileSocialAuthButtons surface="login" />
    )}
    <SocialSigningInOverlay root />
  </>
));

const App = () => <Inner />;

function renderApp() {
  // Theme and store providers must be above Paper's portal host, as in App.tsx.
  return render(
    <I18nextProvider i18n={i18n}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <PaperProvider>
            <App />
          </PaperProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </I18nextProvider>
  );
}

async function start() {
  await renderApp();
  await fireEvent.press(await screen.findByText('Continue with Google'));
}

describe('social signing-in screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    socialSignInTransition.end();
    runInAction(() => {
      mockStore.auth.isAuthenticated = false;
      mockStore.persona.showMainApp = false;
    });
  });
  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  it('covers the app from provider success until the account is ready', async () => {
    const provider = deferred<unknown>();
    const tokens = deferred<boolean>();
    let providerSuccess: (() => void) | undefined;
    google.mockImplementation((opts: { onProviderSuccess: () => void }) => {
      providerSuccess = opts.onProviderSuccess;
      return provider.promise;
    });
    mockStore.auth.applySocialSessionTokens.mockImplementation(async () => {
      await tokens.promise;
      runInAction(() => {
        mockStore.auth.isAuthenticated = true;
      });
      return true;
    });

    await start();
    expect(screen.queryByText('Signing you in…')).toBeNull();

    await act(async () => providerSuccess?.());
    expect(screen.getByText('Signing you in…')).toBeTruthy();

    await act(async () => provider.resolve(signedIn));
    expect(screen.getByText('Signing you in…')).toBeTruthy();

    await act(async () => tokens.resolve(true));
    expect(screen.getByText('Account gate')).toBeTruthy();
    expect(screen.getByTestId('social-signing-in-overlay')).toBeTruthy();

    await act(async () => {
      runInAction(() => {
        mockStore.persona.showMainApp = true;
      });
    });
    await waitFor(() =>
      expect(screen.queryByTestId('social-signing-in-overlay')).toBeNull()
    );
    expect(screen.getByText('Home')).toBeTruthy();
  });

  it.each(['Network failed', 'Google sign-in was cancelled'])(
    'returns to login without exposing the raw error: %s',
    async (message) => {
      const provider = deferred<unknown>();
      google.mockImplementation((opts: { onProviderSuccess: () => void }) => {
        if (message === 'Network failed') opts.onProviderSuccess();
        return provider.promise;
      });
      await start();
      await act(async () => provider.reject(new Error(message)));
      expect(screen.queryByText(message)).toBeNull();
      const friendly =
        'Connection problem. Check your network and try again.';
      if (message === 'Network failed') {
        expect(await screen.findByText(friendly)).toBeTruthy();
      } else {
        expect(screen.queryByText(/Sign-in failed/)).toBeNull();
      }
      expect(screen.queryByTestId('social-signing-in-overlay')).toBeNull();
      expect(screen.getByText('Continue with Google')).toBeTruthy();
    }
  );

  it('removes the loading screen when linking needs user input', async () => {
    google.mockImplementation(
      async (opts: { onProviderSuccess: () => void }) => {
        opts.onProviderSuccess();
        return { status: 'email_mismatch', provider: 'google' };
      }
    );
    await start();
    await waitFor(() =>
      expect(screen.queryByTestId('social-signing-in-overlay')).toBeNull()
    );
  });

  it('offers retry and sign out after 15 seconds and ignores the old response', async () => {
    const provider = deferred<unknown>();
    google.mockImplementation((opts: { onProviderSuccess: () => void }) => {
      opts.onProviderSuccess();
      return provider.promise;
    });
    await renderApp();
    const button = await screen.findByText('Continue with Google');
    jest.useFakeTimers();
    await fireEvent.press(button);
    await act(async () => {
      jest.advanceTimersByTime(15000);
    });
    expect(screen.getByText('Retry')).toBeTruthy();
    await fireEvent.press(screen.getByText('Sign out'));
    expect(mockStore.auth.logout).toHaveBeenCalledTimes(1);
    await act(async () => provider.resolve(signedIn));
    expect(mockStore.auth.applySocialSessionTokens).not.toHaveBeenCalled();
    expect(screen.queryByTestId('social-signing-in-overlay')).toBeNull();
  });
});
