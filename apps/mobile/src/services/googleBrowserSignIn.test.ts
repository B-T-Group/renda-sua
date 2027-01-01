import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Platform } from 'react-native';

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync: mocks.open }));
vi.mock('expo-crypto', async () => {
  const crypto = await import('crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { BASE64: 'base64' },
    getRandomBytesAsync: async (n: number) =>
      new Uint8Array(crypto.randomBytes(n)),
    digestStringAsync: async (_alg: string, data: string) =>
      crypto.createHash('sha256').update(data).digest('base64'),
  };
});

import {
  signInWithAppleNative,
  signInWithGoogleNative,
} from './socialAuthService';
import {
  isSocialCancellation,
  reportLoginError,
} from '../utils/friendlyLoginError';

describe('Google browser sign-in', () => {
  const code = 'c'.repeat(43);
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    Platform.OS = 'android';
    fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.endsWith('/start')
          ? { authorizeUrl: 'https://rendasua.ca.auth0.com/authorize' }
          : { status: 'signed_in', accessToken: 'access' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    mocks.open.mockReset().mockResolvedValue({
      type: 'success',
      url: 'rendasua://social-auth-callback?code=' + code,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['android', 'ios'] as const)(
    'binds the %s callback to the app with PKCE',
    async (os) => {
      Platform.OS = os;
      const onProviderSuccess = vi.fn();
      await expect(
        signInWithGoogleNative({ intent: 'business', onProviderSuccess })
      ).resolves.toEqual({ status: 'signed_in', accessToken: 'access' });

      expect(mocks.open).toHaveBeenCalledWith(
        'https://rendasua.ca.auth0.com/authorize',
        'rendasua://social-auth-callback'
      );
      const start = JSON.parse(fetchMock.mock.calls[0][1].body);
      const complete = JSON.parse(fetchMock.mock.calls[1][1].body);
      expect(fetchMock.mock.calls[0][0]).toMatch(
        /\/auth\/social\/mobile\/start$/
      );
      expect(fetchMock.mock.calls[1][0]).toMatch(
        /\/auth\/social\/mobile\/complete$/
      );
      expect(start.intent).toBe('business');
      expect(start.codeVerifier).toBeUndefined();
      expect(complete.code).toBe(code);
      expect(start.codeChallenge).toBe(
        createHash('sha256').update(complete.codeVerifier).digest('base64url')
      );
      expect(onProviderSuccess).toHaveBeenCalledTimes(1);
    }
  );

  it('does not exchange a code when the user cancels', async () => {
    mocks.open.mockResolvedValue({ type: 'cancel' });
    const error = await signInWithGoogleNative().catch((e) => e);
    expect(isSocialCancellation(error)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    'https://example.com/?code=' + code,
    'rendasua://social-auth-callback-other?code=' + code,
    'rendasua://social-auth-callback?error=failed',
    'rendasua://social-auth-callback?code=bad',
  ])('rejects an invalid callback: %s', async (url) => {
    mocks.open.mockResolvedValue({ type: 'success', url });
    await expect(signInWithGoogleNative()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps Apple sign-in unavailable on Android', async () => {
    await expect(signInWithAppleNative()).rejects.toThrow(
      'Apple sign-in is only supported on iOS'
    );
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it('logs technical errors and returns only a friendly localized message', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = Object.assign(new Error('invalid id_token: nonce required'), {
      status: 401,
    });
    expect(reportLoginError(error, true, 'signin')).toBe(
      'La connexion a échoué. Veuillez réessayer ou utiliser une autre méthode de connexion.'
    );
    expect(reportLoginError(error, false, 'send')).toBe(
      'Couldn’t send the code. Please try again.'
    );
    expect(warn).toHaveBeenCalledWith('[Login] signin', {
      detail: 'invalid id_token: nonce required',
      status: 401,
    });
    reportLoginError(
      new Error('Unknown user test@example.com'),
      false,
      'login'
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('test@example.com');
  });
});
