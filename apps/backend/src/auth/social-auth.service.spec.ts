import { HttpException, HttpStatus } from '@nestjs/common';
import { SocialAuthService } from './social-auth.service';
import { Auth0Service } from './auth0.service';
import { maskEmailForOtp } from './otp-channel.util';

function makeFakeJwt(claims: Record<string, unknown>): string {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
  const p = Buffer.from(
    JSON.stringify({ aud: 'native-client-123', ...claims })
  ).toString('base64url');
  return `${h}.${p}.sig`;
}

describe('SocialAuthService', () => {
  const baseConfig = {
    publicAppUrl: 'https://app.rendasua.com',
    auth0: {
      domain: 'rendasua.ca.auth0.com',
      audience: 'https://rendasua.ca.auth0.com/api/v2/',
      clientId: 'client-123',
      clientSecret: 'secret-123',
      nativeClientId: 'native-client-123',
      social: {
        googleConnection: 'google-oauth2',
        appleConnection: 'apple',
        googleWebClientId: 'google-web-id',
        googleIosClientId: 'google-ios-id',
        appleServicesId: 'com.rendasua.web',
        appleTeamId: 'A289B23AXW',
        appleKeyId: 'KEY123',
        applePrivateKey: '',
        callbackUrl: 'https://dev.api.rendasua.com/api/auth/social/callback',
        stateSecret: 'test-social-secret-32-chars-minimum',
      },
    },
  };

  function buildService(overrides?: {
    social?: Partial<typeof baseConfig.auth0.social>;
  }) {
    const cfg = {
      ...baseConfig,
      auth0: {
        ...baseConfig.auth0,
        social: { ...baseConfig.auth0.social, ...overrides?.social },
      },
    };
    const configService = {
      get: jest.fn((key: string) => (cfg as any)[key]),
    } as any;
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({}),
    } as any;
    const auth0 = {
      exchangeAuthorizationCode: jest.fn(),
      exchangeNativeSocialToken: jest.fn(),
      decodeIdTokenClaims: jest.fn((t: string) =>
        JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8'))
      ),
      startEmailOtp: jest.fn().mockResolvedValue(undefined),
      startSmsOtp: jest.fn().mockResolvedValue(undefined),
      verifyEmailOtp: jest.fn().mockResolvedValue({}),
      verifySmsOtp: jest.fn().mockResolvedValue({}),
      setRendasuaUserMetadata: jest.fn().mockResolvedValue(undefined),
      refreshNativeSocialTokens: jest.fn().mockResolvedValue({
        access_token: 'native-refreshed-at',
        expires_in: 3600,
        token_type: 'Bearer',
      }),
      refreshTokensForNewUser: jest.fn().mockResolvedValue({
        access_token: 'refreshed-at',
        refresh_token: 'refreshed-rt',
        id_token: 'refreshed-id',
        expires_in: 3600,
        token_type: 'Bearer',
      }),
    } as any;
    const sessionStore = {
      createSession: jest.fn().mockResolvedValue('sess-123'),
      putSocialPending: jest.fn().mockResolvedValue(undefined),
      getSocialPending: jest.fn().mockResolvedValue(null),
      deleteSocialPending: jest.fn().mockResolvedValue(undefined),
      takeSocialPending: jest.fn().mockResolvedValue(null),
    } as any;
    const lockout = {
      isLockedOut: jest.fn().mockResolvedValue(false),
      recordFailure: jest.fn().mockResolvedValue(undefined),
      recordSuccess: jest.fn().mockResolvedValue(undefined),
    } as any;
    const sendLimiter = {
      assertCanSend: jest.fn().mockResolvedValue(undefined),
      recordSend: jest.fn().mockResolvedValue({ codeExpiresAt: '2026-12-30T20:00:00Z' }),
    } as any;
    const userProvisioning = {
      createPendingUser: jest.fn().mockResolvedValue({
        user: {
          id: 'new-user-1',
          email: 'new@example.com',
          first_name: 'Ana',
          last_name: 'B',
        },
        entities: [{ id: 'ent-1', type: 'client' }],
      }),
    } as any;
    const businessProvisioning = {
      runPostCommitEffects: jest.fn().mockResolvedValue({ launchPromo: null }),
    } as any;
    const referralProvisioning = {
      resolveSignupReferral: jest.fn().mockResolvedValue(null),
      clientInsertFields: jest.fn().mockReturnValue({}),
      getBusinessInsertReferralFields: jest.fn().mockReturnValue({}),
      getAgentInsertReferralFields: jest.fn().mockReturnValue({}),
      runPostCommitEffects: jest.fn().mockResolvedValue(undefined),
    } as any;
    const siteEvents = { trackEvent: jest.fn() } as any;

    const service = new SocialAuthService(
      configService,
      hasura,
      auth0,
      sessionStore,
      lockout,
      sendLimiter,
      userProvisioning,
      businessProvisioning,
      referralProvisioning,
      siteEvents
    );
    return {
      service,
      hasura,
      auth0,
      sessionStore,
      userProvisioning,
      siteEvents,
    };
  }

  it('hides providers when client IDs are unset', () => {
    const { service } = buildService({
      social: { googleWebClientId: '', appleServicesId: '' },
    });
    expect(service.getConfiguredProviders()).toEqual({
      google: false,
      apple: false,
    });
  });

  it('signs in immediately when (provider, provider_sub) is already linked', async () => {
    const { service, hasura, auth0 } = buildService();
    auth0.exchangeNativeSocialToken.mockResolvedValue({
      access_token: 'at',
      refresh_token: 'rt',
      id_token: makeFakeJwt({
        sub: 'google-oauth2|111222',
        email: 'ana@example.com',
        email_verified: true,
      }),
      expires_in: 3600,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({
        user_auth_identities: [
          {
            id: 'id-1',
            user_id: 'u-1',
            provider: 'google',
            provider_sub: '111222',
          },
        ],
      })
      .mockResolvedValueOnce({
        users_by_pk: {
          id: 'u-1',
          email: 'ana@example.com',
          account_status: 'active',
        },
      });

    const result = await service.handleNativeSocial(
      { provider: 'google', idToken: 'google-id-tok' },
      'mobile'
    );
    expect(result.status).toBe('signed_in');
    expect((result as any).user.id).toBe('u-1');
  });

  it('requires OTP when verified-email linking eligibility is unavailable', async () => {
    const { service, hasura, auth0 } = buildService();
    auth0.exchangeNativeSocialToken.mockResolvedValue({
      access_token: 'at',
      refresh_token: 'rt',
      id_token: makeFakeJwt({
        sub: 'google-oauth2|999888',
        email: 'existing@example.com',
        email_verified: true,
      }),
      expires_in: 3600,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ user_auth_identities: [] })
      .mockResolvedValueOnce({
        users: [
          {
            id: 'u-existing',
            email: 'existing@example.com',
            phone_number: '+237690001234',
            account_status: 'active',
          },
        ],
      });

    const result = await service.handleNativeSocial(
      { provider: 'google', idToken: 'google-id-tok' },
      'mobile'
    );
    expect(result.status).toBe('link_required');
    expect((result as any).linkToken).toBeTruthy();
    expect((result as any).availableChannels).toEqual(['email', 'sms']);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('does NOT match existing accounts on Apple private relay email — returns finish_required', async () => {
    const { service, hasura, auth0 } = buildService();
    auth0.exchangeNativeSocialToken.mockResolvedValue({
      access_token: 'at',
      refresh_token: 'rt',
      id_token: makeFakeJwt({
        sub: 'apple|001234.abc',
        email: 'xyz@privaterelay.appleid.com',
        email_verified: true,
        is_private_email: true,
      }),
      expires_in: 3600,
    });
    hasura.executeQuery.mockResolvedValueOnce({ user_auth_identities: [] });

    const result = await service.handleNativeSocial(
      {
        provider: 'apple',
        authorizationCode: 'apple-code-1',
        firstName: 'Sam',
        lastName: 'B',
      },
      'mobile'
    );
    expect(result.status).toBe('finish_required');
    expect((result as any).prefill.isPrivateRelay).toBe(true);
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
  });

  it('links account only after valid OTP verification in confirmLinkVerification', async () => {
    const { service, hasura, auth0 } = buildService();
    auth0.exchangeNativeSocialToken.mockResolvedValue({
      access_token: 'at',
      refresh_token: 'rt',
      id_token: makeFakeJwt({
        sub: 'google-oauth2|555',
        email: 'existing@example.com',
        email_verified: true,
      }),
      expires_in: 3600,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ user_auth_identities: [] })
      .mockResolvedValueOnce({
        users: [
          {
            id: 'u-existing',
            email: 'existing@example.com',
            phone_number: null,
            account_status: 'active',
          },
        ],
      });
    const nativeRes = await service.handleNativeSocial(
      { provider: 'google', idToken: 'tok' },
      'mobile'
    );
    expect(nativeRes.status).toBe('link_required');

    hasura.executeQuery.mockResolvedValueOnce({
      users_by_pk: {
        id: 'u-existing',
        email: 'existing@example.com',
        phone_number: null,
        account_status: 'active',
      },
    });
    const linked = await service.confirmLinkVerification(
      { token: (nativeRes as any).linkToken, code: '1234', channel: 'email' },
      'mobile',
      {} as any,
      {} as any
    );
    expect(linked.status).toBe('signed_in');
    expect(auth0.verifyEmailOtp).toHaveBeenCalledWith('existing@example.com', '1234');
    expect(hasura.executeMutation).toHaveBeenCalled();
  });

  it('writes the linked account persona before refreshing social tokens', async () => {
    const { service, hasura, auth0 } = buildService();
    auth0.exchangeNativeSocialToken.mockResolvedValue({
      access_token: 'at',
      refresh_token: 'rt',
      id_token: makeFakeJwt({
        sub: 'google-oauth2|555',
        email: 'existing@example.com',
        email_verified: true,
      }),
      expires_in: 3600,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ user_auth_identities: [] })
      .mockResolvedValueOnce({
        users: [
          {
            id: 'u-existing',
            email: 'existing@example.com',
            phone_number: null,
            account_status: 'active',
          },
        ],
      });
    const nativeRes = await service.handleNativeSocial(
      { provider: 'google', idToken: 'tok' },
      'mobile'
    );
    hasura.executeQuery.mockImplementation(async (query: string) => {
      if (String(query).includes('SocialUserPersonas')) {
        return {
          users_by_pk: {
            user_type_id: 'business',
            client: null,
            business: { id: 'b1' },
            agent: null,
          },
        };
      }
      return {
        users_by_pk: {
          id: 'u-existing',
          email: 'existing@example.com',
          phone_number: null,
          account_status: 'active',
        },
      };
    });
    await service.confirmLinkVerification(
      { token: (nativeRes as any).linkToken, code: '1234', channel: 'email' },
      'mobile',
      {} as any,
      {} as any
    );
    expect(auth0.setRendasuaUserMetadata).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-existing',
        defaultRole: 'business',
        allowedRoles: ['user', 'business'],
      })
    );
  });

  it('finishes social signup without phone and emits user_signed_up with method=google', async () => {
    const { service, hasura, auth0, userProvisioning, siteEvents } = buildService();
    auth0.exchangeNativeSocialToken.mockResolvedValue({
      access_token: 'at',
      refresh_token: 'rt',
      id_token: makeFakeJwt({
        sub: 'google-oauth2|777',
        email: 'brandnew@example.com',
        email_verified: true,
        given_name: 'Ana',
      }),
      expires_in: 3600,
    });
    hasura.executeQuery
      .mockResolvedValueOnce({ user_auth_identities: [] })
      .mockResolvedValueOnce({ users: [] })
      .mockResolvedValueOnce({ user_auth_identities: [] });

    const nativeRes = await service.handleNativeSocial(
      { provider: 'google', idToken: 'tok', referralCode: 'REF123' },
      'mobile'
    );
    expect(nativeRes.status).toBe('finish_required');

    const finished = await service.finishSocialSignup(
      {
        finishToken: (nativeRes as any).finishToken,
        firstName: 'Ana',
        lastName: 'B',
        countryCode: 'CM',
        persona: 'client',
        acceptedTerms: true,
      },
      'mobile',
      {} as any,
      {} as any
    );
    expect(finished.status).toBe('signed_in');
    expect(userProvisioning.createPendingUser).toHaveBeenCalledWith(
      expect.objectContaining({
        phone_number: null,
        phone_number_verified: false,
        country: 'CM',
        personas: ['client'],
      })
    );
    expect(siteEvents.trackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'user_signed_up',
        metadata: expect.objectContaining({ method: 'google' }),
      }),
      expect.anything()
    );
  });

  it('rejects finishSocialSignup if acceptedTerms is false', async () => {
    const { service } = buildService();
    await expect(
      service.finishSocialSignup(
        {
          finishToken: 'any-token-value',
          firstName: 'Ana',
          countryCode: 'CM',
          persona: 'client',
          acceptedTerms: false,
        },
        'mobile',
        {} as any,
        {} as any
      )
    ).rejects.toThrow(HttpException);
  });

  describe('native client sessions', () => {
    function tokens(claims: Record<string, unknown> = {}) {
      return {
        access_token: 'at',
        refresh_token: 'native-rt',
        id_token: makeFakeJwt({
          sub: 'google-oauth2|111222',
          email: 'ana@example.com',
          email_verified: true,
          ...claims,
        }),
        expires_in: 3600,
      };
    }

    function linked(hasura: any) {
      hasura.executeQuery
        .mockResolvedValueOnce({
          user_auth_identities: [
            {
              id: 'id-1',
              user_id: 'u-1',
              provider: 'google',
              provider_sub: '111222',
            },
          ],
        })
        .mockResolvedValueOnce({
          users_by_pk: {
            id: 'u-1',
            email: 'ana@example.com',
            account_status: 'active',
          },
        });
    }

    it.each([
      ['string audience', 'native-client-123'],
      ['array audience', ['native-client-123']],
    ])(
      'refreshes a linked native user with the native client (%s)',
      async (_label, aud) => {
        const { service, hasura, auth0 } = buildService();
        const t = tokens({ aud });
        auth0.exchangeNativeSocialToken.mockResolvedValue(t);
        linked(hasura);

        const result: any = await service.handleNativeSocial(
          { provider: 'google', idToken: 'google-id-tok' },
          'mobile'
        );

        expect(result).toMatchObject({
          status: 'signed_in',
          accessToken: 'native-refreshed-at',
          refreshToken: 'native-rt',
          idToken: t.id_token,
        });
        expect(auth0.refreshNativeSocialTokens).toHaveBeenCalledWith(
          'native-rt'
        );
        expect(auth0.refreshTokensForNewUser).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['web audience', { aud: 'client-123' }],
      ['missing audience', { aud: undefined }],
      ['different authorized party', { azp: 'client-123' }],
    ])('rejects a native ID token with %s', async (_label, claims) => {
      const { service, hasura, auth0 } = buildService();
      auth0.exchangeNativeSocialToken.mockResolvedValue(tokens(claims));
      await expect(
        service.handleNativeSocial(
          { provider: 'google', idToken: 'google-id-tok' },
          'mobile'
        )
      ).rejects.toMatchObject({
        status: 401,
        response: expect.objectContaining({ code: 'INVALID_ID_TOKEN' }),
      });
      expect(hasura.executeQuery).not.toHaveBeenCalled();
    });

    it('rejects a refreshed native ID token issued to another client', async () => {
      const { service, hasura, auth0 } = buildService();
      auth0.exchangeNativeSocialToken.mockResolvedValue(tokens());
      auth0.refreshNativeSocialTokens.mockResolvedValue({
        access_token: 'bad',
        id_token: makeFakeJwt({
          sub: 'google-oauth2|111222',
          aud: 'client-123',
        }),
      });
      linked(hasura);
      await expect(
        service.handleNativeSocial(
          { provider: 'google', idToken: 'google-id-tok' },
          'mobile'
        )
      ).rejects.toMatchObject({ status: 401 });
    });

    it('fails clearly when the native client configuration disappears before refresh', async () => {
      const { service, hasura, auth0 } = buildService();
      auth0.exchangeNativeSocialToken.mockResolvedValue(tokens());
      auth0.refreshNativeSocialTokens.mockRejectedValue(
        new HttpException(
          { success: false, code: 'SOCIAL_NATIVE_CLIENT_NOT_CONFIGURED' },
          HttpStatus.SERVICE_UNAVAILABLE
        )
      );
      linked(hasura);
      await expect(
        service.handleNativeSocial(
          { provider: 'google', idToken: 'google-id-tok' },
          'mobile'
        )
      ).rejects.toMatchObject({ status: 503 });
    });

    it('sends the Apple authorization code and first-login name', async () => {
      const { service, hasura, auth0 } = buildService();
      auth0.exchangeNativeSocialToken.mockResolvedValue(
        tokens({ sub: 'apple|001', email: 'xyz@privaterelay.appleid.com' })
      );
      hasura.executeQuery.mockResolvedValueOnce({ user_auth_identities: [] });
      await service.handleNativeSocial(
        {
          provider: 'apple',
          authorizationCode: 'apple-code-1',
          idToken: 'unused-apple-id-token',
          firstName: 'Sam',
          lastName: 'B',
        },
        'mobile'
      );
      expect(auth0.exchangeNativeSocialToken).toHaveBeenCalledWith({
        provider: 'apple',
        subjectToken: 'apple-code-1',
        userProfile: JSON.stringify({
          name: { firstName: 'Sam', lastName: 'B' },
        }),
      });
    });

    it('returns native tokens when linking without the mobile platform header', async () => {
      const { service, hasura, auth0, sessionStore } = buildService();
      auth0.exchangeNativeSocialToken.mockResolvedValue(tokens());
      hasura.executeQuery
        .mockResolvedValueOnce({ user_auth_identities: [] })
        .mockResolvedValueOnce({
          users: [
            {
              id: 'u-1',
              email: 'ana@example.com',
              phone_number: null,
              account_status: 'active',
            },
          ],
        });
      const pending: any = await service.handleNativeSocial(
        { provider: 'google', idToken: 'tok' },
        'web'
      );
      expect(pending.status).toBe('link_required');
      hasura.executeQuery.mockResolvedValueOnce({
        users_by_pk: {
          id: 'u-1',
          email: 'ana@example.com',
          account_status: 'active',
        },
      });
      const result: any = await service.confirmLinkVerification(
        { token: pending.linkToken, code: '1234', channel: 'email' },
        'web',
        {} as any,
        {} as any
      );
      expect(result).toMatchObject({
        status: 'signed_in',
        accessToken: 'native-refreshed-at',
        refreshToken: 'native-rt',
      });
      expect(sessionStore.createSession).not.toHaveBeenCalled();
    });

    it('returns native tokens when finishing signup without the mobile platform header', async () => {
      const { service, hasura, auth0, sessionStore } = buildService();
      auth0.exchangeNativeSocialToken.mockResolvedValue(tokens());
      hasura.executeQuery
        .mockResolvedValueOnce({ user_auth_identities: [] })
        .mockResolvedValueOnce({ users: [] })
        .mockResolvedValueOnce({ user_auth_identities: [] });
      const pending: any = await service.handleNativeSocial(
        { provider: 'google', idToken: 'tok' },
        'web'
      );
      expect(pending.status).toBe('finish_required');
      const result: any = await service.finishSocialSignup(
        {
          finishToken: pending.finishToken,
          firstName: 'Ana',
          countryCode: 'CM',
          persona: 'client',
          acceptedTerms: true,
        },
        'web',
        {} as any,
        {} as any
      );
      expect(result).toMatchObject({
        status: 'signed_in',
        accessToken: 'native-refreshed-at',
        refreshToken: 'native-rt',
      });
      expect(sessionStore.createSession).not.toHaveBeenCalled();
    });

    it('keeps web sign-in on the web client and its cookie session', async () => {
      const { service, hasura, auth0, sessionStore } = buildService();
      const redirect = service.buildWebAuthorizeRedirect({
        provider: 'google',
        returnTo: '/app',
      });
      const url = new URL(redirect.authorizeUrl);
      expect(url.searchParams.get('client_id')).toBe('client-123');

      auth0.exchangeAuthorizationCode.mockResolvedValue(
        tokens({ aud: 'client-123' })
      );
      linked(hasura);
      const res = { cookie: jest.fn() } as any;
      await service.handleWebCallback({
        code: 'web-code',
        state: url.searchParams.get('state')!,
        codeVerifier: redirect.codeVerifier,
        req: { headers: {}, secure: true } as any,
        res,
      });
      expect(auth0.refreshTokensForNewUser).toHaveBeenCalledWith('native-rt');
      expect(auth0.refreshNativeSocialTokens).not.toHaveBeenCalled();
      expect(sessionStore.createSession).toHaveBeenCalled();
    });
  });

  describe('business activities chosen before signup', () => {
    const savedActivities = (hasura: any) => {
      const call = hasura.executeMutation.mock.calls.find(
        (c: any[]) =>
          typeof c[0] === 'string' && c[0].includes('SaveBusinessSignupActivities')
      );
      return call?.[1]?.activities;
    };

    const newIdentity = (hasura: any, auth0: any, userProvisioning: any) => {
      userProvisioning.createPendingUser.mockResolvedValue({
        user: { id: 'new-user-1', email: 'seller@example.com', first_name: 'Sam', last_name: '' },
        entities: [{ id: 'biz-1', type: 'business' }],
      });
      auth0.exchangeNativeSocialToken.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        id_token: makeFakeJwt({
          sub: 'google-oauth2|4242',
          email: 'seller@example.com',
          email_verified: true,
          given_name: 'Sam',
        }),
        expires_in: 3600,
      });
      hasura.executeQuery
        .mockResolvedValueOnce({ user_auth_identities: [] })
        .mockResolvedValueOnce({ users: [] })
        .mockResolvedValueOnce({ user_auth_identities: [] });
    };

    const finish = (
      service: any,
      finishToken: string,
      extra: Record<string, unknown>
    ) =>
      service.finishSocialSignup(
        {
          finishToken,
          firstName: 'Sam',
          countryCode: 'CM',
          persona: 'business',
          acceptedTerms: true,
          ...extra,
        },
        'mobile',
        {} as any,
        {} as any
      );

    it('saves store + rentals as main_interest both and keeps the activity list', async () => {
      const { service, hasura, auth0, userProvisioning } = buildService();
      newIdentity(hasura, auth0, userProvisioning);
      const pending: any = await service.handleNativeSocial(
        {
          provider: 'google',
          idToken: 'tok',
          businessActivities: ['store', 'rentals'],
        } as any,
        'mobile'
      );
      expect(pending.status).toBe('finish_required');
      expect(pending.businessActivities).toEqual(['store', 'rentals']);
      await finish(service, pending.finishToken, {});
      expect(userProvisioning.createPendingUser).toHaveBeenCalledWith(
        expect.objectContaining({
          personas: ['business'],
          main_interest: 'both',
          main_interest_confirmed: true,
        })
      );
      expect(savedActivities(hasura)).toEqual(['store', 'rentals']);
    });

    it('derives a restaurant business from the intent=restaurant alias', async () => {
      const { service, hasura, auth0, userProvisioning } = buildService();
      newIdentity(hasura, auth0, userProvisioning);
      const pending: any = await service.handleNativeSocial(
        { provider: 'google', idToken: 'tok', intent: 'restaurant' } as any,
        'mobile'
      );
      expect(pending.intent).toBe('business_restaurant');
      expect(pending.businessActivities).toEqual(['restaurant']);
      await finish(service, pending.finishToken, {});
      expect(userProvisioning.createPendingUser).toHaveBeenCalledWith(
        expect.objectContaining({
          main_interest: 'sell_items',
        })
      );
      expect(savedActivities(hasura)).toEqual(['restaurant']);
    });

    it('lets activities sent at finish override the carried ones and saves restaurant + rentals as both', async () => {
      const { service, hasura, auth0, userProvisioning } = buildService();
      newIdentity(hasura, auth0, userProvisioning);
      const pending: any = await service.handleNativeSocial(
        { provider: 'google', idToken: 'tok', intent: 'business_sell' } as any,
        'mobile'
      );
      await finish(service, pending.finishToken, {
        businessActivities: ['restaurant', 'rentals'],
      });
      expect(userProvisioning.createPendingUser).toHaveBeenCalledWith(
        expect.objectContaining({
          main_interest: 'both',
        })
      );
      expect(savedActivities(hasura)).toEqual(['restaurant', 'rentals']);
    });

    it('does not save activities for non-business personas or when none were chosen', async () => {
      const { service, hasura, auth0, userProvisioning } = buildService();
      newIdentity(hasura, auth0, userProvisioning);
      const pending: any = await service.handleNativeSocial(
        {
          provider: 'google',
          idToken: 'tok',
          businessActivities: ['store'],
        } as any,
        'mobile'
      );
      await finish(service, pending.finishToken, { persona: 'client' });
      const arg = userProvisioning.createPendingUser.mock.calls[0][0];
      expect(savedActivities(hasura)).toBeUndefined();
      expect(arg.main_interest).toBeUndefined();
    });

    it('carries activities and normalized intent through the web state', () => {
      const { service } = buildService();
      const redirect = service.buildWebAuthorizeRedirect({
        provider: 'google',
        intent: 'restaurant',
        businessActivities: 'restaurant,rentals',
        returnTo: '/app',
      });
      expect(redirect.authorizeUrl).toContain('state=');
    });
  });
  describe('verified email auto-linking', () => {
    function setup(
      options: {
        claims?: Record<string, unknown>;
        user?: Record<string, unknown>;
        roles?: Array<{ id: string }>;
        permissions?: Array<{ effect: string }>;
        auth0Users?: Array<Record<string, unknown>>;
        eligibilityError?: boolean;
        auth0Error?: boolean;
        insertedOwner?: string;
        currentIdentity?: Record<string, unknown>;
        exactUsers?: Array<{ id: string }>;
        provider?: 'google' | 'apple';
      } = {}
    ) {
      const ctx = buildService();
      const provider = options.provider || 'google';
      const user = {
        id: 'u-existing',
        email: 'existing@example.com',
        email_verified: true,
        phone_number: '+237690001234',
        user_type_id: 'business',
        account_status: 'active',
        ...options.user,
      };
      const claims: Record<string, unknown> = {
        sub: provider === 'apple' ? 'apple|social-1' : 'google-oauth2|social-1',
        email: 'existing@example.com',
        email_verified: true,
        ...options.claims,
      };
      const idToken = makeFakeJwt(claims);
      ctx.auth0.exchangeNativeSocialToken.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        id_token: idToken,
        expires_in: 3600,
      });
      ctx.auth0.refreshNativeSocialTokens.mockResolvedValue({
        access_token: 'native-refreshed-at',
        id_token: idToken,
        expires_in: 3600,
        token_type: 'Bearer',
      });

      const getByEmail = jest.fn(async () => {
        if (options.auth0Error) throw new Error('Auth0 unavailable');
        return { data: options.auth0Users || [] };
      });
      const realAuth0: any = Object.create(Auth0Service.prototype);
      realAuth0.getManagementClient = () => ({ usersByEmail: { getByEmail } });
      ctx.auth0.isExistingAccountEmailVerified = jest.fn((input: any) =>
        realAuth0.isExistingAccountEmailVerified(input)
      );
      const pending = new Map<string, unknown>();
      ctx.sessionStore.putSocialPending.mockImplementation(
        async (key: string, value: unknown) => {
          pending.set(key, value);
        }
      );
      ctx.sessionStore.getSocialPending.mockImplementation(
        async (key: string) => pending.get(key) || null
      );

      let identityLookups = 0;
      ctx.hasura.executeQuery.mockImplementation(
        async (query: string, vars: any) => {
          if (query.includes('FindUserAuthIdentity')) {
            identityLookups++;
            return {
              user_auth_identities:
                identityLookups > 1 && options.currentIdentity
                  ? [options.currentIdentity]
                  : [],
            };
          }
          if (query.includes('SocialUserByPhone')) return { users: [user] };
          if (query.includes('SocialUserByEmail')) {
            if (!user.email || vars.email === 'different@example.com')
              return { users: [] };
            // Simulate a SQL LIKE match; the service must still compare exact emails.
            return { users: [user] };
          }
          if (query.includes('SocialAutoLinkEligibility')) {
            if (options.eligibilityError)
              throw new Error('database unavailable');
            return {
              users_by_pk: user,
              exact_email_users: options.exactUsers || [user],
              user_roles: options.roles || [],
              user_permissions: options.permissions || [],
            };
          }
          if (query.includes('SocialUserPersonas')) {
            return {
              users_by_pk: {
                user_type_id: user.user_type_id,
                business: { id: 'b-1' },
                client: null,
                agent: null,
              },
            };
          }
          if (query.includes('SocialUserById')) return { users_by_pk: user };
          throw new Error('Unexpected query: ' + query + JSON.stringify(vars));
        }
      );
      ctx.hasura.executeMutation.mockImplementation(
        async (query: string, vars: any) => {
          if (query.includes('InsertNewUserAuthIdentity')) {
            return {
              insert_user_auth_identities_one: {
                id: 'identity-1',
                user_id: options.insertedOwner || vars.object.user_id,
              },
            };
          }
          return {};
        }
      );
      const audit = jest
        .spyOn((ctx.service as any).logger, 'log')
        .mockImplementation(() => undefined);
      const signIn = () =>
        ctx.service.handleNativeSocial(
          provider === 'apple'
            ? { provider: 'apple', authorizationCode: 'apple-code' }
            : { provider: 'google', idToken: 'google-token' },
          'mobile'
        ) as Promise<any>;
      const auditCalls = () =>
        audit.mock.calls.filter(([message]) =>
          String(message).includes('auth_social_auto_linked')
        );
      const expectNotLinked = () => {
        expect(ctx.hasura.executeMutation).not.toHaveBeenCalled();
        expect(ctx.auth0.setRendasuaUserMetadata).not.toHaveBeenCalled();
        expect(auditCalls()).toHaveLength(0);
      };
      return { ...ctx, user, signIn, auditCalls, expectNotLinked, getByEmail };
    }

    afterEach(() => jest.restoreAllMocks());

    it.each(['google', 'apple'] as const)(
      'auto-links %s when both emails are verified and records identity, persona and audit',
      async (provider) => {
        const t = setup({
          provider,
          claims: { email: 'EXISTING@example.com' },
        });
        const result = await t.signIn();
        expect(result.status).toBe('signed_in');
        expect(result.user.id).toBe('u-existing');
        expect(result.accessToken).toBe('native-refreshed-at');
        const sub =
          provider === 'apple' ? 'apple|social-1' : 'google-oauth2|social-1';
        expect(t.hasura.executeMutation).toHaveBeenCalledWith(
          expect.stringContaining('InsertNewUserAuthIdentity'),
          {
            object: expect.objectContaining({
              user_id: 'u-existing',
              provider,
              provider_sub: 'social-1',
              auth0_user_id: sub,
              email: 'existing@example.com',
              is_private_relay: false,
            }),
          }
        );
        expect(t.auth0.setRendasuaUserMetadata).toHaveBeenCalledWith({
          auth0Sub: sub,
          userId: 'u-existing',
          defaultRole: 'business',
          allowedRoles: ['user', 'business'],
        });
        expect(t.auditCalls()).toHaveLength(1);
        expect(JSON.parse(String(t.auditCalls()[0][0]))).toEqual(
          expect.objectContaining({
            event: 'auth_social_auto_linked',
            audit: true,
            userId: 'u-existing',
            provider,
          })
        );
        expect(t.siteEvents.trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            eventType: 'auth_link_completed',
            metadata: expect.objectContaining({
              method: 'auto_verified_email',
              provider,
            }),
          }),
          expect.anything()
        );
        expect(t.getByEmail).not.toHaveBeenCalled();
        expect(t.auth0.startEmailOtp).not.toHaveBeenCalled();
      }
    );

    it('does not auto-link when the provider email is unverified', async () => {
      const t = setup({ claims: { email_verified: false } });
      const result = await t.signIn();
      expect(result.status).toBe('finish_required');
      t.expectNotLinked();
      await t.service.startLinkVerification({
        token: result.finishToken,
        identifier: 'existing@example.com',
      });
      expect(t.auth0.startEmailOtp).toHaveBeenCalledWith(
        'existing@example.com'
      );
    });

    it('requires OTP when the existing account email is unverified', async () => {
      const t = setup({
        user: { email_verified: false },
        auth0Users: [
          {
            user_id: 'auth0|existing',
            email: 'existing@example.com',
            email_verified: false,
          },
          // The incoming provider cannot prove that the existing account verified its email.
          {
            user_id: 'google-oauth2|social-1',
            email: 'existing@example.com',
            email_verified: true,
          },
        ],
      });
      const result = await t.signIn();
      expect(result.status).toBe('link_required');
      t.expectNotLinked();
    });

    it('auto-links when only Auth0 marks the existing account email as verified', async () => {
      const t = setup({
        user: { email_verified: false },
        auth0Users: [
          {
            user_id: 'email|existing',
            email: 'existing@example.com',
            email_verified: true,
            app_metadata: { rendasua_user_id: 'u-existing' },
          },
        ],
      });
      expect((await t.signIn()).status).toBe('signed_in');
      expect(t.getByEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'existing@example.com' })
      );
      expect(t.auditCalls()).toHaveLength(1);
    });

    it('ignores Auth0 verification belonging to a different Rendasua account', async () => {
      const t = setup({
        user: { email_verified: false },
        auth0Users: [
          {
            user_id: 'email|other',
            email: 'existing@example.com',
            email_verified: true,
            app_metadata: { rendasua_user_id: 'u-other' },
          },
        ],
      });
      expect((await t.signIn()).status).toBe('link_required');
      t.expectNotLinked();
    });

    it.each([
      { email: 'hidden@privaterelay.appleid.com', is_private_email: false },
      { email: 'existing@example.com', is_private_email: true },
    ])('does not auto-link Apple private relay %#', async (claims) => {
      const t = setup({
        provider: 'apple',
        claims,
        user: { email: claims.email },
      });
      const result = await t.signIn();
      expect(result.status).toBe('finish_required');
      t.expectNotLinked();
      await t.service.startLinkVerification({
        token: result.finishToken,
        identifier: claims.email,
      });
      expect(t.auth0.startEmailOtp).toHaveBeenCalledWith(claims.email);
    });

    it('requires SMS OTP for a phone-only match', async () => {
      const t = setup({
        claims: {
          email: 'different@example.com',
          phone_number: '+237690001234',
        },
        user: { email: null, email_verified: false },
      });
      const result = await t.signIn();
      expect(result.status).toBe('finish_required');
      t.expectNotLinked();
      const started = await t.service.startLinkVerification({
        token: result.finishToken,
        identifier: '+237690001234',
      });
      expect(started.channel).toBe('sms');
      expect(t.auth0.startSmsOtp).toHaveBeenCalledWith('+237690001234');
      t.expectNotLinked();
    });

    it.each([
      ['admin persona', { user: { user_type_id: 'admin' } }],
      ['platform admin role', { roles: [{ id: 'role-1' }] }],
      ['direct platform permission', { permissions: [{ effect: 'allow' }] }],
    ] as const)(
      'requires OTP for an existing account with %s',
      async (_name, options) => {
        const t = setup(options as any);
        const result = await t.signIn();
        expect(result.status).toBe('link_required');
        t.expectNotLinked();
      }
    );

    it.each([
      ['database check fails', { eligibilityError: true }],
      [
        'Auth0 check fails',
        { user: { email_verified: false }, auth0Error: true },
      ],
      ['account is inactive', { user: { account_status: 'suspended' } }],
      [
        'another account has the exact email',
        { exactUsers: [{ id: 'u-other' }] },
      ],
    ] as const)('falls back to OTP when %s', async (_name, options) => {
      const t = setup(options as any);
      expect((await t.signIn()).status).toBe('link_required');
      t.expectNotLinked();
    });

    it('does not auto-link a wildcard email match', async () => {
      const t = setup({ claims: { email: 'e_%@example.com' } });
      expect((await t.signIn()).status).toBe('link_required');
      t.expectNotLinked();
    });

    it('does not auto-link an email supplied only by the client', async () => {
      const t = setup({ claims: { email: undefined } });
      const result = (await t.service.handleNativeSocial(
        {
          provider: 'google',
          idToken: 'google-token',
          email: 'existing@example.com',
        } as any,
        'mobile'
      )) as any;
      expect(result.status).toBe('link_required');
      t.expectNotLinked();
    });


    it.each(['google', 'apple'] as const)(
      'returns the masked email in the %s web link redirect for an admin',
      async (provider) => {
        const claims = {
          sub: provider === 'apple' ? 'apple|social-1' : 'google-oauth2|social-1',
          email: 'existing@example.com',
          email_verified: true,
        };
        const t = setup({ provider, claims, roles: [{ id: 'role-1' }] });
        const start = t.service.buildWebAuthorizeRedirect({
          provider,
          returnTo: '/app',
        });
        const idToken = makeFakeJwt(claims);
        t.auth0.exchangeAuthorizationCode.mockResolvedValue({
          access_token: 'at',
          refresh_token: 'rt',
          id_token: idToken,
          expires_in: 3600,
        });
        const url = await t.service.handleWebCallback({
          code: 'web-code',
          state: new URL(start.authorizeUrl).searchParams.get('state')!,
          codeVerifier: start.codeVerifier,
          req: { headers: {}, secure: true } as any,
          res: { cookie: jest.fn() } as any,
        });
        const fragment = new URLSearchParams(new URL(url).hash.slice(1));
        expect(fragment.get('status')).toBe('link_required');
        expect(fragment.get('maskedEmail')).toBe('ex***@example.com');
        expect(fragment.get('maskedPhone')).toBe('••••••1234');
        expect(fragment.get('channels')).toBe('email,sms');
        const decoded = decodeURIComponent(url);
        expect(decoded).not.toContain('existing@example.com');
        expect(decoded).not.toContain(idToken);
        t.expectNotLinked();
      }
    );

    it('rejects a concurrent link of the same identity to another account', async () => {
      const t = setup({
        insertedOwner: 'u-other',
        currentIdentity: { id: 'identity-1', user_id: 'u-other' },
      });
      await expect(t.signIn()).rejects.toThrow();
      expect(t.auth0.setRendasuaUserMetadata).not.toHaveBeenCalled();
      expect(t.auditCalls()).toHaveLength(0);
    });
  });
});


describe('social redirect URLs', () => {
  it('never puts a JWT, signed token, or raw email in the result URL', async () => {
    const stored: Record<string, string> = {};
    const sessionStore = {
      putSocialPending: jest.fn(async (code: string, value: string) => {
        stored[code] = value;
      }),
      getSocialPending: jest.fn(async (code: string) => stored[code] || null),
      takeSocialPending: jest.fn(async (code: string) => {
        const value = stored[code] || null;
        delete stored[code];
        return value;
      }),
      deleteSocialPending: jest.fn(async (code: string) => {
        delete stored[code];
      }),
    };
    const service = new SocialAuthService(
      { get: jest.fn() } as any,
      {} as any,
      {} as any,
      sessionStore as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    const signed =
      'eyJraW5kIjoibGluayIsImFjY2Vzc1Rva2VuIjoiZXlKaGJHY2lPaUpTVXpJMU5pSjkuabc.signature';
    const code = await (service as any).storePendingSocialToken(signed);
    expect(code).not.toContain('.');
    expect(code.startsWith('eyJ')).toBe(false);
    const url = (service as any).buildWebResultRedirect('https://dev-app.rendasua.com', {
      status: 'link_required',
      provider: 'google',
      linkToken: code,
      maskedEmail: 'be***@gmail.com',
      email: 'person@example.com',
      reason: signed,
    });
    expect(url).toContain('/auth/social-result#');
    expect(url).toContain('linkToken=' + code);
    expect(url).not.toContain('eyJ');
    expect(url).not.toContain(signed);
    expect(url).not.toContain('person@example.com');
    expect(url).not.toMatch(/accessToken|refreshToken|idToken/);
    const redeemed = await (service as any).resolvePendingSocialToken(code);
    expect(redeemed.signed).toBe(signed);
  });
  it('keeps a masked email in the result URL', async () => {
    const service = Object.create(SocialAuthService.prototype);
    for (const email of [
      'person@example.com',
      'a@example.com',
      'person+shop@mail.example.co.uk',
      'eyJperson@example.com',
    ]) {
      const masked = maskEmailForOtp(email)!;
      const url = service.buildWebResultRedirect('https://app.rendasua.com', {
        status: 'link_required',
        maskedEmail: masked,
      });
      const fragment = new URLSearchParams(new URL(url).hash.slice(1));
      expect(fragment.get('maskedEmail')).toBe(masked);
    }
  });

  it.each([
    'person@example.com',
    'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
    'eyJraW5kIjoibGluayJ9.signature',
    'ab***@example.com@other.com',
    'ab***@eyJhbGciOiJSUzI1NiJ9.payload.signature',
    'person***extra@example.com',
    '***@example.com',
    'ab***@',
  ])('drops an unsafe maskedEmail value: %s', (value) => {
    const service = Object.create(SocialAuthService.prototype);
    const url = service.buildWebResultRedirect('https://app.rendasua.com', {
      status: 'link_required',
      maskedEmail: value,
    });
    const fragment = new URLSearchParams(new URL(url).hash.slice(1));
    expect(fragment.has('maskedEmail')).toBe(false);
  });

  it('leaves the masked email empty when the account has no email', () => {
    const service = Object.create(SocialAuthService.prototype);
    const url = service.buildWebResultRedirect('https://app.rendasua.com', {
      status: 'link_required',
      maskedEmail: '',
      maskedPhone: '••••••1234',
      channels: 'sms',
    });
    const fragment = new URLSearchParams(new URL(url).hash.slice(1));
    expect(fragment.get('maskedEmail')).toBe('');
    expect(fragment.get('channels')).toBe('sms');
  });
});

