jest.mock('axios', () => ({
  __esModule: true,
  default: { post: jest.fn() },
}));

jest.mock('auth0', () => ({
  ManagementClient: jest.fn(),
}));

import { Logger } from '@nestjs/common';
import axios from 'axios';
import configuration from '../config/configuration';
import { Auth0Service } from './auth0.service';

describe('Auth0Service native social client', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;
  let auth0: Record<string, any>;
  let service: Auth0Service;

  beforeEach(() => {
    auth0 = {
      domain: 'example.auth0.com',
      audience: 'https://example.auth0.com/api/v2/',
      clientId: 'web-client',
      clientSecret: 'web-secret',
      nativeClientId: 'native-client',
    };
    service = new Auth0Service({
      get: jest.fn((key: string) => (key === 'auth0' ? auth0 : undefined)),
    } as any);
    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: 'at',
        id_token: 'id',
        refresh_token: 'rt',
      }),
    });
    global.fetch = fetchMock as any;
    (axios.post as jest.Mock).mockReset();
    jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  it('exchanges a Google ID token with the public native client and no secret', async () => {
    await service.exchangeNativeSocialToken({
      provider: 'google',
      subjectToken: 'google-id-token',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.auth0.com/oauth/token',
      expect.objectContaining({ method: 'POST' })
    );
    expect(sentBody()).toEqual({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      client_id: 'native-client',
      subject_token: 'google-id-token',
      subject_token_type: 'http://auth0.com/oauth/token-type/google-id-token',
      scope: 'openid profile email offline_access',
      audience: 'https://example.auth0.com/api/v2/',
    });
  });

  it('exchanges an Apple authorization code with the public native client and first-login profile', async () => {
    const userProfile = JSON.stringify({
      name: { firstName: 'Ana', lastName: 'B' },
    });
    await service.exchangeNativeSocialToken({
      provider: 'apple',
      subjectToken: 'apple-code',
      userProfile,
    });
    expect(sentBody()).toEqual({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      client_id: 'native-client',
      subject_token: 'apple-code',
      subject_token_type: 'http://auth0.com/oauth/token-type/apple-authz-code',
      scope: 'openid profile email offline_access',
      audience: 'https://example.auth0.com/api/v2/',
      user_profile: userProfile,
    });
  });

  it.each([undefined, '', '   '])(
    'fails without calling Auth0 or falling back to the web client when native client is %p',
    async (missing) => {
      auth0.nativeClientId = missing;
      for (const call of [
        () =>
          service.exchangeNativeSocialToken({
            provider: 'google',
            subjectToken: 'google-id-token',
          }),
        () => service.refreshNativeSocialTokens('rt'),
      ]) {
        await expect(call()).rejects.toMatchObject({
          status: 503,
          response: expect.objectContaining({
            code: 'SOCIAL_NATIVE_CLIENT_NOT_CONFIGURED',
            error: expect.stringContaining('AUTH0_NATIVE_CLIENT_ID'),
          }),
        });
      }
      expect(fetchMock).not.toHaveBeenCalled();
      expect(axios.post).not.toHaveBeenCalled();
    }
  );

  it('rejects an invalid provider token as unauthorized', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: 'invalid_request',
        error_description: 'specified id_token is invalid',
      }),
    });
    await expect(
      service.exchangeNativeSocialToken({
        provider: 'google',
        subjectToken: 'invalid',
      })
    ).rejects.toMatchObject({
      status: 401,
      response: {
        success: false,
        code: 'SOCIAL_TOKEN_EXCHANGE_FAILED',
        error: 'specified id_token is invalid',
      },
    });
  });

  it('refreshes native tokens with the public native client and other tokens with the web client', async () => {
    (axios.post as jest.Mock).mockResolvedValue({
      data: { access_token: 'new' },
    });
    await service.refreshNativeSocialTokens('native-rt');
    await service.refreshTokensForNewUser('web-rt');
    expect((axios.post as jest.Mock).mock.calls).toEqual([
      [
        'https://example.auth0.com/oauth/token',
        {
          grant_type: 'refresh_token',
          client_id: 'native-client',
          refresh_token: 'native-rt',
        },
      ],
      [
        'https://example.auth0.com/oauth/token',
        {
          grant_type: 'refresh_token',
          client_id: 'web-client',
          client_secret: 'web-secret',
          refresh_token: 'web-rt',
        },
      ],
    ]);
  });

  it('keeps the confidential web client for the web redirect flow, even without a native client', async () => {
    delete auth0.nativeClientId;
    await service.exchangeAuthorizationCode({
      code: 'code',
      codeVerifier: 'verifier',
      redirectUri: 'https://dev.api.rendasua.com/api/auth/social/callback',
    });
    expect(sentBody()).toEqual({
      grant_type: 'authorization_code',
      client_id: 'web-client',
      client_secret: 'web-secret',
      code: 'code',
      code_verifier: 'verifier',
      redirect_uri: 'https://dev.api.rendasua.com/api/auth/social/callback',
    });
  });

  it('loads AUTH0_NATIVE_CLIENT_ID from the environment', () => {
    const previous = process.env.AUTH0_NATIVE_CLIENT_ID;
    try {
      process.env.AUTH0_NATIVE_CLIENT_ID = ' native-from-env ';
      expect(configuration().auth0.nativeClientId).toBe('native-from-env');
      delete process.env.AUTH0_NATIVE_CLIENT_ID;
      expect(configuration().auth0.nativeClientId).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.AUTH0_NATIVE_CLIENT_ID;
      else process.env.AUTH0_NATIVE_CLIENT_ID = previous;
    }
  });
});
