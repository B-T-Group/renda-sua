import { createHash } from 'crypto';
import {
  decryptProviderSecret,
  encryptProviderSecret,
  generatePkcePair,
  isApplePrivateRelayEmail,
  parseProviderSubFromAuth0Sub,
  signSocialToken,
  verifySocialToken,
} from './social-token.util';

describe('social-token.util', () => {
  const secret = 'social-test-secret';

  afterEach(() => {
    jest.useRealTimers();
  });

  it('round-trips a signed social token and rejects tampering or the wrong secret', () => {
    const token = signSocialToken({ kind: 'link', userId: 'user-1' }, secret, 60);
    expect(verifySocialToken(token, secret)).toMatchObject({
      kind: 'link',
      userId: 'user-1',
    });

    const [encoded, sig] = token.split('.');
    const tampered = `${encoded}.${sig.slice(0, -2)}aa`;
    expect(verifySocialToken(tampered, secret)).toBeNull();
    expect(verifySocialToken(token, 'other-secret')).toBeNull();
    expect(verifySocialToken(`${token}.extra`, secret)).toBeNull();
    expect(verifySocialToken('not-a-token', secret)).toBeNull();
    expect(verifySocialToken('', secret)).toBeNull();
    expect(verifySocialToken(undefined, secret)).toBeNull();
  });

  it('rejects an expired social token', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-31T10:00:00.000Z'));
    const token = signSocialToken({ kind: 'finish' }, secret, 30);
    jest.setSystemTime(new Date('2026-12-31T10:00:31.000Z'));
    expect(verifySocialToken(token, secret)).toBeNull();
  });

  it('encrypts provider secrets and fails closed on the wrong key or truncated payload', () => {
    const packed = encryptProviderSecret('refresh-token-value', secret);
    expect(decryptProviderSecret(packed, secret)).toBe('refresh-token-value');
    expect(decryptProviderSecret(packed, 'other-secret')).toBeNull();
    expect(decryptProviderSecret('only-two.parts', secret)).toBeNull();
    expect(decryptProviderSecret('', secret)).toBeNull();
  });

  it('parses Google and Apple Auth0 subjects and falls back for unknown prefixes', () => {
    expect(parseProviderSubFromAuth0Sub('google-oauth2|abc', 'apple')).toEqual({
      provider: 'google',
      providerSub: 'abc',
    });
    expect(parseProviderSubFromAuth0Sub('apple|xyz', 'google')).toEqual({
      provider: 'apple',
      providerSub: 'xyz',
    });
    expect(parseProviderSubFromAuth0Sub('auth0|local', 'google')).toEqual({
      provider: 'google',
      providerSub: 'local',
    });
    expect(parseProviderSubFromAuth0Sub('  bare-sub  ', 'apple')).toEqual({
      provider: 'apple',
      providerSub: 'bare-sub',
    });
  });

  it('detects Apple private-relay emails and builds an S256 PKCE pair', () => {
    expect(isApplePrivateRelayEmail('User@privaterelay.appleid.com')).toBe(true);
    expect(isApplePrivateRelayEmail(' user@example.com ')).toBe(false);
    expect(isApplePrivateRelayEmail(null)).toBe(false);

    const pair = generatePkcePair();
    expect(pair.codeVerifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(pair.codeChallenge).toBe(
      createHash('sha256').update(pair.codeVerifier).digest('base64url')
    );
  });
});
