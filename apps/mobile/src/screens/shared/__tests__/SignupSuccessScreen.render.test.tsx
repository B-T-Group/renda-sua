import React from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import SignupSuccessScreen from '../SignupSuccessScreen';

const mockDismissSignupWelcome = jest.fn();
const mockRequestOpenFinishStore = jest.fn();
let mockPersona: 'client' | 'agent' | 'business' | null = null;
let mockCreatedLocations: Array<{
  id: string;
  name: string;
  isRestaurant: boolean;
  isPrimary: boolean;
  address: { street: string; city: string; region: string } | null;
}> = [];

// Mirrors the real RootStore shape: it exposes "auth" (no "authStore"/"userStore").
jest.mock('@/stores/RootStore', () => ({
  useStore: () => ({
    auth: {
      get signupWelcomePersona() {
        return mockPersona;
      },
      get createdOnboardingLocations() {
        return mockCreatedLocations;
      },
      dismissSignupWelcome: mockDismissSignupWelcome,
      requestOpenFinishStore: mockRequestOpenFinishStore,
    },
  }),
}));

jest.mock('@/navigation/rootNavigationRef', () => ({
  openAgentDashboard: jest.fn(),
}));

async function renderScreen() {
  return renderWithProviders(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider>
        <SignupSuccessScreen />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('SignupSuccessScreen', () => {
  beforeEach(() => {
    mockDismissSignupWelcome.mockClear();
    mockRequestOpenFinishStore.mockClear();
    mockCreatedLocations = [];
  });

  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it.each([
    ['business', 'Set up my store'],
    ['agent', 'Access dashboard'],
    ['client', 'Browse items'],
  ] as const)('renders for the %s persona and continues without throwing', async (persona, cta) => {
    mockPersona = persona;
    await renderScreen();
    const button = screen.getByTestId('signup-success-continue');
    expect(screen.getByText(cta)).toBeTruthy();
    expect(() => fireEvent.press(button)).not.toThrow();
    expect(mockDismissSignupWelcome).toHaveBeenCalledTimes(1);
  });

  it('falls back to the client copy when no signup persona was stored', async () => {
    mockPersona = null;
    await renderScreen();
    expect(screen.getByText('Browse items')).toBeTruthy();
    fireEvent.press(screen.getByTestId('signup-success-continue'));
    expect(mockDismissSignupWelcome).toHaveBeenCalledTimes(1);
  });

  it('shows "Your store is ready" with Store badge and opens Finish your store for single new store', async () => {
    mockPersona = 'business';
    mockCreatedLocations = [
      {
        id: 'loc-1',
        name: 'Douala Shop',
        isRestaurant: false,
        isPrimary: true,
        address: { street: 'Rue 1', city: 'Douala', region: 'Littoral' },
      },
    ];
    await renderScreen();
    expect(screen.getByText('Your store is ready')).toBeTruthy();
    expect(screen.getByText('Douala Shop')).toBeTruthy();
    expect(screen.getByText('Store')).toBeTruthy();
    fireEvent.press(screen.getByTestId('signup-success-continue'));
    expect(mockRequestOpenFinishStore).toHaveBeenCalledTimes(1);
    expect(mockDismissSignupWelcome).toHaveBeenCalledTimes(1);
  });

  it('shows "Your stores are ready" with Store and Restaurant badges for dual activity', async () => {
    mockPersona = 'business';
    mockCreatedLocations = [
      {
        id: 'loc-s',
        name: 'Chez Maman',
        isRestaurant: false,
        isPrimary: true,
        address: { street: 'Ave Kennedy', city: 'Yaounde', region: 'Centre' },
      },
      {
        id: 'loc-r',
        name: 'Chez Maman',
        isRestaurant: true,
        isPrimary: false,
        address: { street: 'Ave Kennedy', city: 'Yaounde', region: 'Centre' },
      },
    ];
    await renderScreen();
    expect(screen.getByText('Your stores are ready')).toBeTruthy();
    expect(screen.getByText('Store')).toBeTruthy();
    expect(screen.getByText('Restaurant')).toBeTruthy();
  });
});
