import { SocialAuthService } from './social-auth.service';

describe('SocialAuthService identity-last draft flows', () => {
  const buildService = (overrides: Record<string, any> = {}) => {
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'auth0') {
          return {
            domain: 'test.auth0.com',
            clientId: 'cid',
            audience: 'aud',
          };
        }
        return {};
      }),
    };
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    const auth0 = {
      decodeIdTokenClaims: jest.fn().mockReturnValue({
        sub: 'google-oauth2|sub-1',
        email: 'amina@example.com',
        email_verified: true,
        given_name: 'Amina',
        family_name: 'Nkono',
        name: 'Amina Nkono',
      }),
      exchangeNativeSocialToken: jest.fn().mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        id_token: 'it',
        expires_in: 3600,
      }),
      updateUserAppMetadata: jest.fn().mockResolvedValue(undefined),
      refreshAccessToken: jest.fn().mockResolvedValue({
        access_token: 'at2',
        refresh_token: 'rt2',
        id_token: 'it2',
        expires_in: 3600,
      }),
    };
    const sessionStore = {
      putSocialPending: jest.fn().mockResolvedValue(undefined),
      getSocialPending: jest.fn().mockResolvedValue(null),
      takeSocialPending: jest.fn().mockResolvedValue(null),
      createSession: jest.fn().mockResolvedValue('sess-1'),
    };
    const lockout = { assertNotLockedOut: jest.fn(), recordFailure: jest.fn(), recordSuccess: jest.fn() };
    const sendLimiter = {};
    const userProvisioning = {
      createPendingUser: jest.fn().mockResolvedValue({
        user: { id: 'u-new', email: 'amina@example.com', phone_number: null, account_status: 'active' },
        entities: [{ type: 'business', id: 'b-new' }],
        businessLocation: { id: 'loc-new', address_id: 'addr-new' },
      }),
    };
    const businessProvisioning = { runPostCommitEffects: jest.fn().mockResolvedValue(undefined) };
    const referralProvisioning = {
      resolveSignupReferral: jest.fn().mockResolvedValue(null),
      clientInsertFields: jest.fn().mockReturnValue({}),
      getBusinessInsertReferralFields: jest.fn().mockReturnValue({}),
      getAgentInsertReferralFields: jest.fn().mockReturnValue({}),
      runPostCommitEffects: jest.fn().mockResolvedValue(undefined),
    };
    const phoneRequired = {
      shouldPromptAddPhoneAfterSocialSignup: jest.fn().mockResolvedValue(false),
    };
    const signupDrafts = {
      getDraft: jest.fn().mockResolvedValue(null),
      markDraftCompleted: jest.fn().mockResolvedValue(undefined),
      hasUserBusiness: jest.fn().mockResolvedValue(null),
      deleteDraft: jest.fn().mockResolvedValue(undefined),
    };

    const svc = new SocialAuthService(
      configService as any,
      hasura as any,
      auth0 as any,
      sessionStore as any,
      lockout as any,
      sendLimiter as any,
      userProvisioning as any,
      businessProvisioning as any,
      referralProvisioning as any,
      undefined,
      undefined,
      phoneRequired as any,
      signupDrafts as any
    );
    (svc as any).assertProviderConfigured = jest.fn();
    (svc as any).assertNativeIdToken = jest.fn();
    (svc as any).getStateSecret = jest.fn().mockReturnValue('test-secret-key-32-chars-minimum!!');
    (svc as any).getPublicWebAppUrl = jest.fn().mockReturnValue('https://dev-app.rendasua.com');
    (svc as any).findIdentity = jest.fn().mockResolvedValue(null);
    (svc as any).findUserByEmail = jest.fn().mockResolvedValue(null);
    (svc as any).upsertUserIdentity = jest.fn().mockResolvedValue(true);
    (svc as any).syncAuth0MetadataAndRefresh = jest.fn().mockResolvedValue({
      access_token: 'at2',
      refresh_token: 'rt2',
      id_token: 'it2',
      expires_in: 3600,
    });
    Object.assign(svc, overrides);
    return { svc, userProvisioning, signupDrafts, phoneRequired, hasura };
  };

  it('provisions business account directly from draft on native Google signup with store_setup_completed=false', async () => {
    const { svc, userProvisioning, signupDrafts } = buildService();
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft_opaque_123456789012',
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
      storeLocation: {
        street: '123 Example St',
        city: 'Toronto',
        region: 'ON',
        postal_code: 'M5V 2T6',
      },
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'fake-id-token',
        draftId: 'draft_opaque_123456789012',
        surface: 'signup',
      },
      'mobile'
    );

    expect(res.status).toBe('signed_in');
    expect((res as any).isNewAccount).toBe(true);
    expect(userProvisioning.createPendingUser).toHaveBeenCalledWith(
      expect.objectContaining({
        business_name: 'Maison Amina',
        country: 'CA',
        personas: ['business'],
        storeAddress: expect.objectContaining({
          address_line_1: '123 Example St',
          city: 'Toronto',
          store_setup_completed: false,
        }),
      })
    );
    expect(signupDrafts.markDraftCompleted).toHaveBeenCalledWith(
      'draft_opaque_123456789012',
      'u-new',
      'b-new',
      { provider: 'google', providerSub: 'sub-1' }
    );
  });

  it('returns new business web signups and repeated callbacks to the app', async () => {
    const { svc } = buildService();
    const draft = {
      id: 'draft_opaque_123456789012',
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const identity = {
      provider: 'google',
      providerSub: 'google-oauth2|sub-1',
      auth0UserId: 'google-oauth2|sub-1',
      email: 'amina@example.com',
      emailVerified: true,
      firstName: 'Amina',
      lastName: 'Nkono',
    };
    const provision = (d: typeof draft & { completedUserId?: string }) =>
      (svc as any).provisionDirectFromDraft({
        draft: d,
        identity,
        platform: 'web',
        surface: 'signup',
      });

    const created = await provision(draft);
    expect(created.status).toBe('signed_in');
    expect(created.destination).toBe('/app');

    (svc as any).findUserById = jest.fn().mockResolvedValue({
      id: 'u-new',
      account_status: 'active',
    });
    const repeated = await provision({
      ...draft,
      completedUserId: 'u-new',
      completedProvider: 'google',
      completedProviderSub: 'google-oauth2|sub-1',
    });
    expect(repeated.destination).toBe('/app');
  });

  it('does not sign a different social identity into a completed draft owner', async () => {
    const { svc, userProvisioning } = buildService();
    (svc as any).findIdentity = jest.fn().mockResolvedValue(null);
    (svc as any).findUserById = jest.fn().mockResolvedValue({
      id: 'u-victim',
      account_status: 'active',
    });
    (svc as any).syncAuth0MetadataAndRefresh = jest.fn();

    await expect(
      (svc as any).provisionDirectFromDraft({
        draft: {
          id: 'draft_opaque_123456789012',
          persona: 'business',
          country: 'CA',
          activities: ['store'],
          businessName: 'Maison Amina',
          acceptedTerms: true,
          completedUserId: 'u-victim',
          completedProvider: 'google',
          completedProviderSub: 'victim-sub',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        identity: {
          provider: 'google',
          providerSub: 'attacker-sub',
          auth0UserId: 'google-oauth2|attacker-sub',
          email: 'attacker@example.com',
          emailVerified: true,
        },
        platform: 'web',
        surface: 'signup',
      })
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DRAFT_ALREADY_USED' }),
    });
    expect(userProvisioning.createPendingUser).not.toHaveBeenCalled();
    expect((svc as any).syncAuth0MetadataAndRefresh).not.toHaveBeenCalled();
  });

  it('rejects native Google sign-in that reuses another account completed draft', async () => {
    const { svc, signupDrafts } = buildService();
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft_opaque_123456789012',
      persona: 'client',
      country: 'CM',
      acceptedTerms: true,
      completedUserId: 'u-victim',
      completedProvider: 'google',
      completedProviderSub: 'victim-sub',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    (svc as any).findIdentity = jest.fn().mockResolvedValue(null);
    (svc as any).findUserById = jest.fn().mockResolvedValue({
      id: 'u-victim',
      email: 'victim@example.com',
      account_status: 'active',
    });
    (svc as any).syncAuth0MetadataAndRefresh = jest.fn();

    await expect(
      svc.handleNativeSocial(
        {
          provider: 'google',
          idToken: 'fake-id-token',
          draftId: 'draft_opaque_123456789012',
          surface: 'signup',
        },
        'mobile'
      )
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DRAFT_ALREADY_USED' }),
    });
    expect((svc as any).syncAuth0MetadataAndRefresh).not.toHaveBeenCalled();
  });

  it('returns confirm_required when logging in via SSO with no existing account', async () => {
    const { svc, userProvisioning } = buildService();
    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'fake-id-token',
        surface: 'login',
      },
      'mobile'
    );

    expect(res.status).toBe('confirm_required');
    expect((res as any).prefill?.email).toBe('amina@example.com');
    expect(userProvisioning.createPendingUser).not.toHaveBeenCalled();
  });

  it('returns pendingDraftId when an existing user signs in via Google with a business draft', async () => {
    const { svc, signupDrafts } = buildService();
    (svc as any).findIdentity = jest.fn().mockResolvedValue({
      id: 'id-1',
      user_id: 'u-existing',
      provider: 'google',
      provider_sub: 'sub-1',
    });
    (svc as any).findUserById = jest.fn().mockResolvedValue({
      id: 'u-existing',
      email: 'amina@example.com',
      account_status: 'active',
    });
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft_opaque_123456789012',
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    signupDrafts.hasUserBusiness.mockResolvedValueOnce(null);

    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'fake-id-token',
        draftId: 'draft_opaque_123456789012',
        surface: 'signup',
      },
      'mobile'
    );

    expect(res.status).toBe('signed_in');
    expect((res as any).pendingDraftId).toBe('draft_opaque_123456789012');
    expect((res as any).pendingBusinessName).toBe('Maison Amina');
  });

  it('returns email_mismatch when draft.typedEmail differs from Google email', async () => {
    const { svc, signupDrafts } = buildService();
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft_opaque_123456789012',
      persona: 'business',
      country: 'CA',
      activities: ['store'],
      businessName: 'Maison Amina',
      typedEmail: 'other@example.com',
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'fake-id-token',
        draftId: 'draft_opaque_123456789012',
        surface: 'signup',
      },
      'mobile'
    );

    expect(res.status).toBe('email_mismatch');
    expect((res as any).typedEmail).toBe('other@example.com');
    expect((res as any).providerEmail).toBe('amina@example.com');
  });

  it('provisions account-first lightweight business draft with empty name and needsBusinessOnboarding', async () => {
    const { svc, signupDrafts, userProvisioning } = buildService();
    userProvisioning.createPendingUser.mockResolvedValueOnce({
      user: { id: 'u-af', email: 'af@example.com', phone_number: null, account_status: 'active' },
      entities: [{ type: 'business', id: 'b-af' }],
      businessLocation: undefined,
    });
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft-af-12345678901234',
      persona: 'business',
      country: 'CM',
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'tok',
        draftId: 'draft-af-12345678901234',
        surface: 'signup',
      } as any,
      'mobile'
    );

    expect(res).toMatchObject({
      success: true,
      status: 'signed_in',
      isNewAccount: true,
      needsBusinessOnboarding: true,
    });
    expect(userProvisioning.createPendingUser).toHaveBeenCalledWith(
      expect.objectContaining({
        personas: ['business'],
        business_name: '',
      })
    );
  });

  it('returns welcomeBack for existing business account with lightweight business draft', async () => {
    const { svc, signupDrafts } = buildService();
    (svc as any).findIdentity.mockResolvedValueOnce({ user_id: 'u-existing' });
    (svc as any).findUserById = jest.fn().mockResolvedValueOnce({
      id: 'u-existing',
      email: 'existing@example.com',
      account_status: 'active',
    });
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft-af-existing-123456',
      persona: 'business',
      country: 'CM',
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    signupDrafts.hasUserBusiness.mockResolvedValueOnce({
      id: 'b-existing',
      name: 'Existing Shop',
    });

    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'tok',
        draftId: 'draft-af-existing-123456',
        surface: 'signup',
      } as any,
      'mobile'
    );

    expect(res).toMatchObject({
      success: true,
      status: 'signed_in',
      welcomeBack: true,
    });
    expect(signupDrafts.deleteDraft).toHaveBeenCalledWith('draft-af-existing-123456');
  });

  it('returns needsBusinessOnboarding for existing client account without a business on lightweight business draft', async () => {
    const { svc, signupDrafts } = buildService();
    (svc as any).findIdentity.mockResolvedValueOnce({ user_id: 'u-client' });
    (svc as any).findUserById = jest.fn().mockResolvedValueOnce({
      id: 'u-client',
      email: 'client@example.com',
      account_status: 'active',
    });
    signupDrafts.getDraft.mockResolvedValueOnce({
      id: 'draft-af-client-12345678',
      persona: 'business',
      country: 'CM',
      acceptedTerms: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    signupDrafts.hasUserBusiness.mockResolvedValueOnce(null);

    const res = await svc.handleNativeSocial(
      {
        provider: 'google',
        idToken: 'tok',
        draftId: 'draft-af-client-12345678',
        surface: 'signup',
      } as any,
      'mobile'
    );

    expect(res).toMatchObject({
      success: true,
      status: 'signed_in',
      needsBusinessOnboarding: true,
    });
    expect(signupDrafts.deleteDraft).toHaveBeenCalledWith('draft-af-client-12345678');
  });
});
