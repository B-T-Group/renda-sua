import React from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import SignupSuccessScreen from '../SignupSuccessScreen';

const mockDismissSignupWelcome = jest.fn();
let mockPersona: 'client' | 'agent' | 'business' | null = null;

// Mirrors the real RootStore shape: it exposes "auth" (no "authStore"/"userStore").
jest.mock('@/stores/RootStore', () => ({
  useStore: () => ({
    auth: {
      get signupWelcomePersona() {
        return mockPersona;
      },
      dismissSignupWelcome: mockDismissSignupWelcome,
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
});
