import React from 'react';
import { cleanup, fireEvent } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import NotificationPreferencesScreen from './NotificationPreferencesScreen';

const mockGoBack = jest.fn();
const mockMarkDone = jest.fn(async () => undefined);
const mockNotifyRefresh = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    canGoBack: () => true,
    goBack: mockGoBack,
  }),
}));

jest.mock('@/contexts/ClientFlagsContext', () => ({
  useClientFlags: () => ({ flags: { restock_alerts_v1: false } }),
}));

jest.mock('@/hooks/useNotificationPreferences', () => ({
  useNotificationPreferences: () => ({
    prefs: {
      pushEnabled: true,
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      whatsappInformationalEnabled: false,
      orderUpdates: true,
      chat: true,
      marketplace: true,
      reminders: true,
      marketingEnabled: false,
      phoneNumber: '+15145550000',
      phoneNumberVerified: true,
    },
    loading: false,
    saving: false,
    error: null,
    refresh: jest.fn(),
    update: jest.fn(async () => undefined),
  }),
}));

jest.mock('@/hooks/useRestockPreferences', () => ({
  useRestockPreferences: () => ({
    preferences: null,
    loading: false,
    saving: false,
    error: null,
    reload: jest.fn(),
    update: jest.fn(),
  }),
}));

jest.mock('@/utils/orderAlertsTodoStorage', () => ({
  markOrderAlertsTodoCompleted: () => mockMarkDone(),
}));

jest.mock('@/utils/actionsNeededSync', () => ({
  notifyActionsNeededRefresh: () => mockNotifyRefresh(),
}));

describe('NotificationPreferencesScreen', () => {
  beforeEach(async () => {
    mockGoBack.mockClear();
    mockMarkDone.mockClear();
    mockNotifyRefresh.mockClear();
    await i18n.changeLanguage('en');
  });

  afterEach(async () => {
    await cleanup();
    await i18n.changeLanguage('en');
  });

  it('marks order alerts completed on open and navigates back when Done is pressed', async () => {
    const { getByTestId, getByText } = await renderWithProviders(
      <ThemeProvider>
        <NotificationPreferencesScreen />
      </ThemeProvider>
    );

    expect(mockMarkDone).toHaveBeenCalledTimes(1);
    expect(getByText('Done')).toBeTruthy();

    await fireEvent.press(getByTestId('notification-preferences-done-button'));
    expect(mockMarkDone).toHaveBeenCalledTimes(2);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('renders Terminé in French', async () => {
    await i18n.changeLanguage('fr');
    const { getByText } = await renderWithProviders(
      <ThemeProvider>
        <NotificationPreferencesScreen />
      </ThemeProvider>
    );
    expect(getByText('Terminé')).toBeTruthy();
  });
});
