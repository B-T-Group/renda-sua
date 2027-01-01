import { createHash } from 'crypto';
import { HttpException } from '@nestjs/common';
import {
  MOBILE_BROWSER_REFRESH_PREFIX,
  SocialAuthService,
} from './social-auth.service';

function jwt(claims: Record<string, unknown>) {
  return (
    'h.' +
    Buffer.from(JSON.stringify(claims)).toString('base64url') +
    '.signature'
  );
}

describe('mobile browser Google sign-in', () => {
  function setup() {
    const values = new Map<string, string>();
    const store = {
      putSocialPending: jest.fn(async (key: string, value: string) => {
        values.set(key, value);
      }),
      getSocialPending: jest.fn(async (key: string) => values.get(key) ?? null),
      takeSocialPending: jest.fn(async (key: string) => {
        const value = values.get(key) ?? null;
        values.delete(key);
        return value;
      }),
    };
    const cfg: any = {
      publicAppUrl: 'https://app.rendasua.com',
      auth0: {
        domain: 'rendasua.ca.auth0.com',
        audience: 'https://api.rendasua.com',
        clientId: 'web-client',
        clientSecret: 'secret',
        nativeClientId: 'native-client',
        social: {
          googleConnection: 'google-oauth2',
          googleWebClientId: 'google-web-id',
          callbackUrl: 'https://dev.api.rendasua.com/api/auth/social/callback',
          stateSecret: 'test-social-secret-32-chars-minimum',
        },
      },
    };
    const auth0: any = {
      exchangeAuthorizationCode: jest.fn(),
      decodeIdTokenClaims: (token: string) =>
        JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()),
      refreshAccessToken: jest.fn(),
      refreshTokensForNewUser: jest.fn(),
      setRendasuaUserMetadata: jest.fn().mockResolvedValue(undefined),
    };
    const service = new SocialAuthService(
      { get: (key: string) => cfg[key] } as any,
      {} as any,
      auth0,
      store as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    const resolve = jest
      .spyOn(service as any, 'resolveSocialIdentity')
      .mockResolvedValue({
        status: 'signed_in',
        tokens: {
          access_token: 'access',
          refresh_token: MOBILE_BROWSER_REFRESH_PREFIX + 'refresh',
          id_token: 'identity',
          expires_in: 3600,
        },
        user: { id: 'u1' },
      });
    const verifier = 'v'.repeat(43);
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    async function start(overrides: Record<string, unknown> = {}) {
      const { authorizeUrl } = await service.startMobileBrowserSocial({
        codeChallenge: challenge,
        preferred_language: 'fr',
        intent: 'business',
      });
      const url = new URL(authorizeUrl);
      auth0.exchangeAuthorizationCode.mockResolvedValue({
        access_token: 'initial-access',
        refresh_token: 'initial-refresh',
        id_token: jwt({
          sub: 'google-oauth2|123',
          aud: 'web-client',
          iss: 'https://rendasua.ca.auth0.com/',
          nonce: url.searchParams.get('nonce'),
          exp: Math.floor(Date.now() / 1000) + 300,
          ...overrides,
        }),
      });
      return url.searchParams;
    }
    function callback(
      params: URLSearchParams,
      extra: Record<string, unknown> = {}
    ) {
      return service
        .handleWebCallback({
          state: params.get('state')!,
          code: 'auth0-code',
          req: {} as any,
          res: {} as any,
          ...extra,
        })
        .then((url) => new URL(url));
    }
    return {
      service,
      auth0,
      store,
      resolve,
      verifier,
      challenge,
      start,
      callback,
      values,
    };
  }

  it('returns only a one-time code bound to the initiating app', async () => {
    const t = setup();
    const params = await t.start();
    expect(params.get('client_id')).toBe('web-client');
    expect(params.get('connection')).toBe('google-oauth2');
    expect(params.get('redirect_uri')).toBe(
      'https://dev.api.rendasua.com/api/auth/social/callback'
    );
    expect(params.get('nonce')).toBeTruthy();
    expect(params.get('code_challenge_method')).toBe('S256');

    const result = await t.callback(params);
    expect(result.protocol + '//' + result.host).toBe(
      'rendasua://social-auth-callback'
    );
    expect([...result.searchParams.keys()]).toEqual(['code']);
    expect(t.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'google',
        platform: 'mobile',
        browserMobile: true,
        preferredLanguage: 'fr',
        intent: 'business',
      })
    );
    const code = result.searchParams.get('code')!;
    await expect(
      t.service.completeMobileBrowserSocial({
        code,
        codeVerifier: 'x'.repeat(43),
      })
    ).rejects.toBeInstanceOf(HttpException);
    await expect(
      t.service.completeMobileBrowserSocial({
        code,
        codeVerifier: t.verifier,
      })
    ).resolves.toMatchObject({ status: 'signed_in', accessToken: 'access' });
    await expect(
      t.service.completeMobileBrowserSocial({
        code,
        codeVerifier: t.verifier,
      })
    ).rejects.toBeInstanceOf(HttpException);

    const replay = await t.callback(params);
    expect(replay.searchParams.get('error')).toBe('expired');
    expect(t.auth0.exchangeAuthorizationCode).toHaveBeenCalledTimes(1);
  });

  it.each([
    { nonce: 'wrong' },
    { aud: 'another-client' },
    { azp: 'another-client' },
    { iss: 'https://other.example/' },
    { exp: 1 },
  ])('rejects an invalid identity token: %j', async (claims) => {
    const t = setup();
    const warning = jest
      .spyOn((t.service as any).logger, 'warn')
      .mockImplementation(() => undefined);
    const result = await t.callback(await t.start(claims));
    expect(result.searchParams.get('error')).toBe('failed');
    expect(t.resolve).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it('returns cancellation to the app without exchanging a code', async () => {
    const t = setup();
    const warning = jest
      .spyOn((t.service as any).logger, 'warn')
      .mockImplementation(() => undefined);
    const result = await t.callback(await t.start(), {
      error: 'access_denied',
      code: undefined,
    });
    expect(result.searchParams.get('error')).toBe('cancelled');
    expect(t.auth0.exchangeAuthorizationCode).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it('marks browser refresh tokens and retains non-rotating tokens', async () => {
    const t = setup();
    const service = t.service as any;
    jest.spyOn(service, 'loadUserPersonas').mockResolvedValue(['client']);
    t.auth0.refreshTokensForNewUser.mockResolvedValue({
      access_token: 'new-access',
    });
    const identity = {
      browserMobile: true,
      refreshToken: 'original',
      idToken: 'original-id',
    };
    const issued = await service.syncAuth0MetadataAndRefresh(
      'u1',
      'google-oauth2|123',
      identity
    );
    expect(issued.refresh_token).toBe(
      MOBILE_BROWSER_REFRESH_PREFIX + 'original'
    );

    const web = await service.syncAuth0MetadataAndRefresh(
      'u1',
      'google-oauth2|123',
      { refreshToken: 'original' }
    );
    expect(web.refresh_token).toBeUndefined();

    t.auth0.refreshAccessToken.mockResolvedValueOnce({
      access_token: 'next',
      refresh_token: 'rotated',
    });
    await expect(
      t.service.refreshMobileBrowserSocial({
        refreshToken: issued.refresh_token,
        activePersona: 'business',
      })
    ).resolves.toMatchObject({
      access_token: 'next',
      refresh_token: MOBILE_BROWSER_REFRESH_PREFIX + 'rotated',
    });
    expect(t.auth0.refreshAccessToken).toHaveBeenCalledWith('original', {
      activePersona: 'business',
    });
    t.auth0.refreshAccessToken.mockResolvedValueOnce({ access_token: 'again' });
    await expect(
      t.service.refreshMobileBrowserSocial({
        refreshToken: issued.refresh_token,
      })
    ).resolves.toMatchObject({ refresh_token: issued.refresh_token });
  });

  it('does not accept unmarked refresh tokens and hides provider errors', async () => {
    const t = setup();
    await expect(
      t.service.refreshMobileBrowserSocial({ refreshToken: 'unmarked-token' })
    ).rejects.toBeInstanceOf(HttpException);
    expect(t.auth0.refreshAccessToken).not.toHaveBeenCalled();
    t.auth0.refreshAccessToken.mockRejectedValueOnce(
      new HttpException('technical detail', 400)
    );
    jest
      .spyOn((t.service as any).logger, 'warn')
      .mockImplementation(() => undefined);
    await expect(
      t.service.refreshMobileBrowserSocial({
        refreshToken: MOBILE_BROWSER_REFRESH_PREFIX + 'original',
      })
    ).rejects.toMatchObject({
      status: 401,
      response: expect.objectContaining({ error: 'invalid_grant' }),
    });
  });
});
