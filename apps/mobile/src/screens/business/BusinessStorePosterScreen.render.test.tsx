import React from 'react';
import { Share } from 'react-native';
import { cleanup, fireEvent, screen } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import BusinessStorePosterScreen from './BusinessStorePosterScreen';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));

const params = {
  locationId: 'loc-1',
  locationName: 'Morrey Market',
  storeUrl: 'https://dev.rendasua.com/store/loc-1',
  posterUrl: 'https://dev.rendasua.com/store-poster/loc-1',
};

async function renderPoster() {
  const props = {
    route: { key: 'k', name: 'BusinessStorePoster', params },
    navigation: { goBack: jest.fn() },
  } as unknown as React.ComponentProps<typeof BusinessStorePosterScreen>;
  await renderWithProviders(
    <ThemeProvider>
      <BusinessStorePosterScreen {...props} />
    </ThemeProvider>
  );
}

describe('BusinessStorePosterScreen (EN)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });
  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it('renders the poster from route params: name, QR, three steps and the store link', async () => {
    await renderPoster();
    expect(screen.getByTestId('store-poster')).toBeTruthy();
    expect(screen.getByTestId('store-poster-name')).toHaveTextContent('Morrey Market');
    expect(screen.getByText('Scan to order from')).toBeTruthy();
    expect(screen.getByTestId('store-poster-qr')).toBeTruthy();
    expect(screen.getByTestId('store-poster-steps')).toBeTruthy();
    expect(screen.getByText('Scan the code')).toBeTruthy();
    expect(screen.getByText('Pick what you want')).toBeTruthy();
    expect(screen.getByText('Get it delivered or collect it')).toBeTruthy();
    expect(screen.getByTestId('store-poster-url')).toHaveTextContent('dev.rendasua.com/store/loc-1');
  });

  it('opens the printable web poster from "Print or save as PDF"', async () => {
    await renderPoster();
    expect(screen.getByText('Print or save as PDF')).toBeTruthy();
    fireEvent.press(screen.getByTestId('store-poster-print'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://dev.rendasua.com/store-poster/loc-1');
  });

  it('shares the store link from "Share link"', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    await renderPoster();
    expect(screen.getByText('Share link')).toBeTruthy();
    fireEvent.press(screen.getByTestId('store-poster-share'));
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0][0] as { message: string; url: string };
    expect(arg.url).toBe('https://dev.rendasua.com/store/loc-1');
    expect(arg.message).toContain('Morrey Market');
    expect(arg.message).toContain('https://dev.rendasua.com/store/loc-1');
  });
});

describe('BusinessStorePosterScreen (FR)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('fr');
  });
  afterAll(async () => {
    cleanup();
    await i18n.changeLanguage('en');
  });

  it('shows French poster copy and actions', async () => {
    await renderPoster();
    expect(screen.getByText('Scannez pour commander chez')).toBeTruthy();
    expect(screen.getByText('Scannez le code')).toBeTruthy();
    expect(screen.getByText('Imprimer ou enregistrer en PDF')).toBeTruthy();
    expect(screen.getByText('Partager le lien')).toBeTruthy();
  });
});
