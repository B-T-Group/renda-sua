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

jest.mock('@/hooks/useProfileMe', () => ({
  useProfileMe: () => ({ me: { country: 'CM' } }),
}));
jest.mock('@/services/signupDraftService', () => ({
  fetchMobileBusinessOnboardingStatus: () =>
    Promise.resolve({
      hasBusiness: true,
      businessId: 'b1',
      businessName: '',
      activities: [],
      hasLocations: false,
      locations: [],
      country: 'CM',
      nextStep: 'activities',
    }),
  saveMobileBusinessOnboardingActivities: jest.fn(() =>
    Promise.resolve({ success: true })
  ),
  saveMobileBusinessOnboardingName: jest.fn(),
  saveMobileBusinessOnboardingAddress: jest.fn(),
}));
jest.mock('@/services/supportedCountriesApi', () => ({
  getSupportedCountries: () => Promise.resolve([]),
}));
jest.mock('@/hooks/useAddressFromCurrentLocation', () => ({
  useAddressFromCurrentLocation: () => ({ detect: jest.fn() }),
}));
jest.mock('@/components/forms/AddressAutocompleteInput', () => ({
  AddressAutocompleteInput: () => null,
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

import BusinessOnboardingScreen from '../../screens/shared/onboarding/BusinessOnboardingScreen';
import { PhoneNumberRequiredModal } from './PhoneNumberRequiredModal';
import { consumeSocialAddPhonePrompt } from '../../utils/phoneNumberRequiredEvents';

const Inner = observer(() => (
  <>
    {mockStore.auth.isAuthenticated ? (
      <BusinessOnboardingScreen />
    ) : (
      <MobileSocialAuthButtons
        surface="signup"
        presignup={{
          role: 'business',
          activities: [],
          businessName: '',
          referralCode: '',
        }}
      />
    )}
    <PhoneNumberRequiredModal />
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

describe('optional phone prompt after French business SSO signup', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    socialSignInTransition.end();
    consumeSocialAddPhonePrompt();
    await i18n.changeLanguage('fr');
    runInAction(() => {
      mockStore.auth.isAuthenticated = false;
      mockStore.auth.businessOnboardingPending = false;
      mockStore.persona.showMainApp = false;
    });
  });
  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it.each(['skip', 'backdrop'])(
    'waits for the session transition and allows activity selection after %s',
    async (path) => {
      const session = deferred<boolean>();
      google.mockImplementation(
        async (opts: { onProviderSuccess: () => void }) => {
          opts.onProviderSuccess();
          return {
            ...signedIn,
            isNewAccount: true,
            needsBusinessOnboarding: true,
            promptAddPhone: true,
          };
        }
      );
      mockApply.mockImplementation(async () => {
        await session.promise;
        runInAction(() => {
          mockStore.auth.businessOnboardingPending = true;
          mockStore.auth.isAuthenticated = true;
        });
        return true;
      });

      await renderApp();
      await fireEvent.press(await screen.findByText('Continuer avec Google'));
      await waitFor(() => expect(mockApply).toHaveBeenCalled());

      // The previous signup screen is still mounted while the session is applied.
      expect(
        screen.queryByText('Ajoutez votre numéro de téléphone')
      ).toBeNull();

      await act(async () => session.resolve(true));
      await screen.findByTestId('business-onboarding-step-activities');
      expect(screen.queryByTestId('social-signing-in-overlay')).toBeNull();
      await screen.findByText('Ajoutez votre numéro de téléphone');

      if (path === 'skip') {
        await fireEvent.press(screen.getByText('Passer'));
      } else {
        await fireEvent.press(screen.getByTestId('social-phone-backdrop', { includeHiddenElements: true }));
      }
      await waitFor(() =>
        expect(
          screen.queryByText('Ajoutez votre numéro de téléphone')
        ).toBeNull()
      );
      expect(screen.queryByTestId('social-phone-prompt')).toBeNull();

      await fireEvent.press(screen.getByTestId('onboarding-activity-store'));
      await fireEvent.press(
        screen.getByTestId('onboarding-activity-restaurant')
      );
      await waitFor(() =>
        expect(
          screen.getByTestId('business-onboarding-activities-next').props
            .accessibilityState?.disabled
        ).toBe(false)
      );
      await fireEvent.press(
        screen.getByTestId('business-onboarding-activities-next')
      );
      await screen.findByTestId('business-onboarding-step-name');
    }
  );
});
