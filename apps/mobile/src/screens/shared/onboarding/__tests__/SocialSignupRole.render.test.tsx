jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied' },
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  const id = (x: unknown) => x;
  const ease = Object.assign(() => id, { linear: id, quad: id, cubic: id });
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c: unknown) => c },
    View,
    useSharedValue: (value: unknown) => ({ value }),
    useAnimatedStyle: () => ({}),
    withTiming: id,
    withSpring: id,
    withRepeat: id,
    withSequence: (...a: unknown[]) => a[a.length - 1],
    withDelay: (_d: number, v: unknown) => v,
    cancelAnimation: () => undefined,
    runOnJS: (fn: unknown) => fn,
    interpolate: () => 0,
    Extrapolation: { CLAMP: 'clamp' },
    Easing: { bezier: () => id, linear: id, quad: id, out: ease, inOut: ease },
  };
});
jest.mock('../../../../components/ftue/FtuePager', () => ({
  ParallaxLayer: ({ children }: { children: unknown }) => children,
}));
jest.mock('../../../../components/common/LanguageFlagToggle', () => ({
  LanguageFlagToggle: () => null,
}));
jest.mock('expo-crypto', () => ({
  digestStringAsync: jest.fn(),
  CryptoDigestAlgorithm: {},
}));
import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';

jest.mock('../../../../theme/motionHooks', () => ({
  useReducedMotion: () => true,
  usePressScale: () => ({
    animatedStyle: {},
    onPressIn: jest.fn(),
    onPressOut: jest.fn(),
  }),
}));
jest.mock('../../../../components/auth/MobileSocialAuthButtons', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    MobileSocialAuthButtons: () =>
      React.createElement(Text, null, 'Social signup'),
  };
});
jest.mock('../../../../services/signupDraftService', () => ({
  saveMobilePresignupDraft: jest.fn(() => Promise.resolve()),
  trackMobilePresignupSync: (p: unknown) => p,
  applyServerSignupDraftMobile: jest.fn(() => Promise.resolve({ success: true })),
  saveServerSignupDraftMobile: jest.fn(() =>
    Promise.resolve({ draftId: 'draft-test' })
  ),
}));
jest.mock('../../../../components/ftue/moments/primitives', () => ({
  useSettleIn: () => ({}),
}));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

import { cleanup, waitFor } from '@testing-library/react-native';
import { observable, runInAction } from 'mobx';
import SocialSignupRoleScreen from '../SocialSignupRoleScreen';
import {
  applyServerSignupDraftMobile,
  saveMobilePresignupDraft,
  saveServerSignupDraftMobile,
} from '../../../../services/signupDraftService';

jest.mock('../../../../stores/RootStore', () => ({
  useStore: () => ({ auth: mockAuth, persona: mockPersona }),
}));

const mockAuthFns = { completeSocialSignupOnboarding: jest.fn() };
const mockPersonaFns = {
  waitForReadySession: jest.fn(() => Promise.resolve()),
  refreshPersonasFromServer: jest.fn(() => Promise.resolve()),
  selectPersona: jest.fn(() => Promise.resolve()),
  enrollPersona: jest.fn(() => Promise.resolve()),
};
const mockAuth = observable({
  isAuthenticated: true,
  user: { id: 'user-1' },
  hasSocialSignupOnboarding: true,
  socialSignupOnboarding: { userId: 'user-1', country: 'GA' },
  ...mockAuthFns,
}, { completeSocialSignupOnboarding: false });
const mockPersona = observable({
  personas: ['client'] as string[],
  activePersona: 'client',
  showMainApp: true,
  loadError: null,
  ...mockPersonaFns,
}, {
  waitForReadySession: false,
  refreshPersonasFromServer: false,
  selectPersona: false,
  enrollPersona: false,
});

function renderRoles() {
  return wrap(<SocialSignupRoleScreen />);
}

describe('role selection after social signup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    runInAction(() => {
      mockAuth.hasSocialSignupOnboarding = true;
      mockPersona.personas = ['client'];
      mockPersona.activePersona = 'client';
    });
  });
  afterEach(async () => cleanup());

  it('sends shoppers straight home', async () => {
    await renderRoles();
    expect(screen.getByText('Sell my products')).toBeTruthy();
    expect(screen.getByText('Deliver and earn')).toBeTruthy();
    expect(screen.queryByText('Log in')).toBeNull();
    await fireEvent.press(screen.getByTestId('brand-intro-row-shopper'));
    await waitFor(() => expect(mockAuth.completeSocialSignupOnboarding).toHaveBeenCalled());
    expect(saveServerSignupDraftMobile).not.toHaveBeenCalled();
    expect(mockPersona.enrollPersona).not.toHaveBeenCalled();
  });

  it('adds a business with activities and address to the new account', async () => {
    await renderRoles();
    await fireEvent.press(screen.getByTestId('brand-intro-row-business'));
    await fireEvent.press(screen.getByTestId('presignup-activity-store'));
    await fireEvent.press(screen.getByTestId('presignup-activities-continue'));
    await fireEvent.changeText(screen.getByTestId('presignup-business-name-input'), 'Chez Mama');
    await fireEvent.press(screen.getByTestId('presignup-name-continue'));
    await fireEvent.changeText(screen.getByPlaceholderText('Street address'), 'Rue 123');
    await fireEvent.changeText(screen.getByPlaceholderText('Region / Province'), 'Centre');
    await fireEvent.changeText(screen.getByPlaceholderText('City'), 'Yaoundé');
    mockPersona.refreshPersonasFromServer.mockImplementation(async () => {
      runInAction(() => { mockPersona.personas = ['client', 'business']; });
    });
    await fireEvent.press(screen.getByTestId('presignup-address-continue'));
    await waitFor(() => expect(mockAuth.completeSocialSignupOnboarding).toHaveBeenCalled());
    expect(saveServerSignupDraftMobile).toHaveBeenCalledWith(expect.objectContaining({
      persona: 'business',
      country: 'GA',
      activities: ['store'],
      businessName: 'Chez Mama',
      storeLocation: expect.objectContaining({ street: 'Rue 123', city: 'Yaoundé', region: 'Centre' }),
    }));
    expect(applyServerSignupDraftMobile).toHaveBeenCalledWith('draft-test');
    expect(mockPersona.selectPersona).toHaveBeenCalledWith('business');
    expect(saveMobilePresignupDraft).not.toHaveBeenCalled();
  });

  it('adds the agent role and retries only the switch after a failure', async () => {
    await renderRoles();
    await fireEvent.press(screen.getByTestId('brand-intro-row-agent'));
    mockPersona.refreshPersonasFromServer.mockRejectedValueOnce(new Error('offline'));
    await fireEvent.press(screen.getByText('Go to my dashboard'));
    expect(await screen.findByText(/Could not finish setting up/)).toBeTruthy();
    expect(mockPersona.enrollPersona).toHaveBeenCalledWith('agent', {
      agent_focus: 'both',
      referral_agent_code: undefined,
    });
    expect(mockAuth.completeSocialSignupOnboarding).not.toHaveBeenCalled();
    mockPersona.refreshPersonasFromServer.mockImplementation(async () => {
      runInAction(() => { mockPersona.personas = ['client', 'agent']; });
    });
    await fireEvent.press(screen.getByText('Go to my dashboard'));
    await waitFor(() => expect(mockAuth.completeSocialSignupOnboarding).toHaveBeenCalled());
    expect(mockPersona.enrollPersona).toHaveBeenCalledTimes(1);
    expect(mockPersona.selectPersona).toHaveBeenCalledWith('agent');
  });
});
