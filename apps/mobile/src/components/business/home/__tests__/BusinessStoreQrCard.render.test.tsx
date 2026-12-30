import React from 'react';
import { Share } from 'react-native';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { businessApi } from '@/services/businessApi';
import i18n from '@/i18n';
import { BusinessStoreQrCard } from '../BusinessStoreQrCard';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));

jest.mock('@/services/businessApi', () => ({
  businessApi: { locations: { list: jest.fn() } },
}));

jest.mock('@/config/auth0', () => ({
  ...jest.requireActual('@/config/auth0'),
  getEnv: () => ({ apiUrl: 'https://dev.api.rendasua.com/api' }),
}));

const list = businessApi.locations.list as jest.Mock;

async function renderCard() {
  await renderWithProviders(
    <ThemeProvider>
      <BusinessStoreQrCard />
    </ThemeProvider>
  );
  await waitFor(() => expect(screen.getByTestId('store-qr-code')).toBeTruthy());
}

describe('BusinessStoreQrCard poster action', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });
  beforeEach(() => {
    mockNavigate.mockClear();
    (WebBrowser.openBrowserAsync as jest.Mock).mockClear();
    list.mockResolvedValue({
      success: true,
      data: {
        business_locations: [{ id: 'loc-1', name: 'Morrey Market', is_active: true, is_primary: true }],
      },
    });
  });
  afterEach(() => cleanup());

  it('opens the in-app Store Poster screen instead of the web browser', async () => {
    await renderCard();
    fireEvent.press(screen.getByTestId('store-qr-poster'));
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('BusinessStorePoster', {
      locationId: 'loc-1',
      locationName: 'Morrey Market',
      storeUrl: 'https://dev-app.rendasua.com/store/loc-1',
      posterUrl: 'https://dev-app.rendasua.com/store-poster/loc-1',
    });
  });

  it('still shares the store link from the Share button', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    await renderCard();
    fireEvent.press(screen.getByTestId('store-qr-share'));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://dev-app.rendasua.com/store/loc-1' }));
    share.mockRestore();
  });
});
