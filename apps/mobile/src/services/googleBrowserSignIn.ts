import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';

export const SOCIAL_AUTH_CALLBACK = 'rendasua://social-auth-callback';

export class SocialSignInError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'SocialSignInError';
    this.code = code;
  }
}

export async function runGoogleBrowserSignIn<T>(
  post: <R>(path: string, body: Record<string, unknown>) => Promise<R>,
  body: Record<string, unknown>,
  onProviderSuccess?: () => void
): Promise<T> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  const codeVerifier = Array.from(bytes, (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    codeVerifier,
    { encoding: Crypto.CryptoEncoding.BASE64 }
  );
  const codeChallenge = digest
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const { authorizeUrl } = await post<{ authorizeUrl: string }>(
    '/auth/social/mobile/start',
    { ...body, codeChallenge }
  );
  if (
    typeof authorizeUrl !== 'string' ||
    !authorizeUrl.startsWith('https://')
  ) {
    throw new SocialSignInError('Invalid authorization URL', 'SOCIAL_FAILED');
  }
  const result = await WebBrowser.openAuthSessionAsync(
    authorizeUrl,
    SOCIAL_AUTH_CALLBACK
  );
  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw new SocialSignInError(
      'Google sign-in was cancelled',
      'SOCIAL_CANCELLED'
    );
  }
  if (
    result.type !== 'success' ||
    !result.url.startsWith(SOCIAL_AUTH_CALLBACK + '?')
  ) {
    throw new SocialSignInError('Invalid sign-in callback', 'SOCIAL_FAILED');
  }
  const params = new URLSearchParams(
    result.url.slice(SOCIAL_AUTH_CALLBACK.length + 1)
  );
  if (params.get('error') === 'cancelled') {
    throw new SocialSignInError(
      'Google sign-in was cancelled',
      'SOCIAL_CANCELLED'
    );
  }
  if (params.get('error') === 'expired') {
    throw new SocialSignInError('Sign-in session expired', 'TOKEN_EXPIRED');
  }
  const code = params.get('code');
  if (params.has('error') || !code || !/^[A-Za-z0-9_-]{43}$/.test(code)) {
    throw new SocialSignInError(
      'Google browser sign-in failed',
      'SOCIAL_FAILED'
    );
  }
  onProviderSuccess?.();
  return post<T>('/auth/social/mobile/complete', { code, codeVerifier });
}
