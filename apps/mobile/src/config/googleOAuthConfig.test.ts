import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native-edge-to-edge/expo', () => ({ default: () => null }));

import appConfig from '../../app.config';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Google OAuth mobile configuration', () => {
  it('provides public Google client IDs by default', () => {
    vi.stubEnv('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', '');
    vi.stubEnv('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID', '');
    const config = appConfig({ config: {} });
    expect(config.extra.googleWebClientId).toBe(
      '753868046200-ngobn28fdcrmlranufgtisaeoetn16l4.apps.googleusercontent.com'
    );
    expect(config.extra.googleIosClientId).toBe(
      '753868046200-045votp6d60hsa5k7cvjljqe4urogvjh.apps.googleusercontent.com'
    );
  });

  it('uses explicit environment overrides', () => {
    vi.stubEnv('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', 'web-override.apps.googleusercontent.com');
    vi.stubEnv('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID', 'ios-override.apps.googleusercontent.com');
    const config = appConfig({ config: {} });
    expect(config.extra.googleWebClientId).toBe('web-override.apps.googleusercontent.com');
    expect(config.extra.googleIosClientId).toBe('ios-override.apps.googleusercontent.com');
  });
});
