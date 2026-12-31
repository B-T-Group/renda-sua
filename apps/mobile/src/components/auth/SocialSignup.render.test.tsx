import React from 'react';
import {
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
  finishSocialSignupNative: jest.fn(),
  startSocialLinkOtp: jest.fn(),
  signOutPendingSocialIdentity: jest.fn(() => Promise.resolve()),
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

import {
  finishSocialSignupNative,
  startSocialLinkOtp,
  signOutPendingSocialIdentity,
} from '@/services/socialAuthService';
const finish = finishSocialSignupNative as jest.Mock;
const startLink = startSocialLinkOtp as jest.Mock;
const signOutPending = signOutPendingSocialIdentity as jest.Mock;

const confirm = {
  status: 'confirm_required',
  provider: 'google',
  finishToken: 'pending-token',
  prefill: {
    name: 'Amina Ngo',
    firstName: 'Amina',
    lastName: 'Ngo',
    email: 'amina@example.com',
  },
};

describe('full-page social signup', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    socialSignInTransition.end();
    await i18n.changeLanguage('en');
    google.mockResolvedValue(confirm);
    runInAction(() => {
      mockStore.auth.isAuthenticated = false;
      mockStore.persona.showMainApp = false;
    });
  });
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  async function open(onCancel = jest.fn()) {
    await render(
      <I18nextProvider i18n={i18n}>
        <SafeAreaProvider initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}>
          <ThemeProvider>
            <PaperProvider>
              <MobileSocialAuthButtons surface="login" onCancel={onCancel} />
            </PaperProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </I18nextProvider>
    );
    await fireEvent.press(await screen.findByText(
      i18n.language.startsWith('fr') ? 'Continuer avec Google' : 'Continue with Google'
    ));
    await screen.findByTestId('social-signup-page');
    return onCancel;
  }

  it('shows prefilled names and a country picker without referral or role fields', async () => {
    await open();
    expect(screen.getByText('New to Rendasua?')).toBeTruthy();
    expect(screen.getByText('Create your account as amina@example.com')).toBeTruthy();
    expect(screen.getByTestId('social-signup-first-name').props.value).toBe('Amina');
    expect(screen.getByTestId('social-signup-last-name').props.value).toBe('Ngo');
    expect(screen.getByText('Cameroon')).toBeTruthy();
    expect(screen.queryByText('Referral code (optional)')).toBeNull();
    expect(screen.queryByText('Agent')).toBeNull();
    expect(screen.queryByText('Finish setting up your account')).toBeNull();
  });

  it('creates a shopper account and requests role selection afterwards', async () => {
    finish.mockResolvedValue(signedIn);
    mockApply.mockResolvedValue(true);
    await open();
    await fireEvent.press(screen.getByTestId('social-signup-create'));
    expect(finish).not.toHaveBeenCalled();
    expect(screen.getByText(/Please accept the Terms/)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('social-signup-first-name'), 'Aminata');
    await fireEvent.press(screen.getByTestId('signup-country-GA'));
    await fireEvent.press(screen.getByTestId('social-signup-terms'));
    await fireEvent.press(screen.getByTestId('social-signup-create'));
    await waitFor(() => expect(mockApply).toHaveBeenCalled());
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({
      finishToken: 'pending-token',
      firstName: 'Aminata',
      lastName: 'Ngo',
      countryCode: 'GA',
      persona: 'client',
      acceptedTerms: true,
    }));
    expect(mockApply).toHaveBeenCalledWith(expect.objectContaining({
      isNewAccount: true,
      socialOnboarding: expect.objectContaining({ country: 'GA' }),
    }));
  });

  it('opens the existing phone linking flow', async () => {
    startLink.mockResolvedValue({ success: true });
    await open();
    await fireEvent.press(screen.getByText('I already have an account with my phone'));
    expect(screen.getByText('Link to your existing account')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('Email or phone'), '+237600000000');
    await fireEvent.press(screen.getByText('Send verification code'));
    await waitFor(() => expect(startLink).toHaveBeenCalledWith({
      token: 'pending-token',
      channel: undefined,
      identifier: '+237600000000',
    }));
  });

  it('signs out of the pending identity and returns to login', async () => {
    const cancel = await open();
    await fireEvent.press(screen.getByTestId('social-signup-back'));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(signOutPending).toHaveBeenCalledWith('google');
    expect(screen.queryByTestId('social-signup-page')).toBeNull();
    expect(finish).not.toHaveBeenCalled();
  });

  it('renders in French', async () => {
    await i18n.changeLanguage('fr');
    await open();
    expect(screen.getByText('Nouveau sur Rendasua ?')).toBeTruthy();
    expect(screen.getByText('Créer mon compte')).toBeTruthy();
    expect(screen.getByText('Cameroun')).toBeTruthy();
  });
});
