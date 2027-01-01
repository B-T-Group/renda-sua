import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync: vi.fn() }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../config/auth0', () => ({ getApiUrl: () => 'https://dev.api.rendasua.com/api' }));

import { getAvailableNativeSocialProviders } from './socialAuthService';

describe('getAvailableNativeSocialProviders', () => {
  it('hides Apple on Android even if module exists', async () => {
    const res = await getAvailableNativeSocialProviders({
      platformOs: 'android',
      googleModule: { signIn: vi.fn() },
      appleModule: { isAvailableAsync: vi.fn().mockResolvedValue(true) },
      googleWebClientId: 'google-web-id',
    });
    expect(res).toEqual({ google: true, apple: false });
  });

  it('shows both Google and Apple on iOS when configured and available', async () => {
    const res = await getAvailableNativeSocialProviders({
      platformOs: 'ios',
      googleModule: { signIn: vi.fn() },
      appleModule: { isAvailableAsync: vi.fn().mockResolvedValue(true) },
      googleWebClientId: 'google-web-id',
    });
    expect(res).toEqual({ google: true, apple: true });
  });

  it('hides Google when googleWebClientId is unset', async () => {
    const res = await getAvailableNativeSocialProviders({
      platformOs: 'ios',
      googleModule: { signIn: vi.fn() },
      appleModule: null,
      googleWebClientId: '',
    });
    expect(res).toEqual({ google: false, apple: false });
  });
});

