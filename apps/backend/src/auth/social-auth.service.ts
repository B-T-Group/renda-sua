import { firstSignupLanguage, normalizeSignupLanguage, type SignupLanguage } from './signup-language.util';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { SiteEventsService } from '../site-events/site-events.service';
import type { PersonaId } from '../users/persona.types';
import { PlatformRoles } from '../rbac/platform-permissions';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { emitAuthSiteEvent } from './auth-site-events.helper';
import type { ClientPlatform } from './platform.decorator';
import { Auth0Service, type Auth0TokenResponse } from './auth0.service';
import { PhoneAutoVerificationService } from '../users/phone-auto-verification.service';
import { PhoneRequiredService } from '../users/phone-required.service';
import { LockoutService } from './lockout.service';
import {
  isMaskedEmailForOtp,
  maskEmailForOtp,
  maskPhoneForOtp,
} from './otp-channel.util';
import {
  normalizeOtpDestination,
  OtpSendLimiterService,
} from './otp-send-limiter.service';
import { BusinessProvisioningService } from './provisioning/business-provisioning.service';
import { ReferralProvisioningService } from './provisioning/referral-provisioning.service';
import { UserProvisioningService } from './provisioning/user-provisioning.service';
import { validateReturnTo } from './return-to-validator';
import {
  activitiesFromSignupIntent,
  isRestaurantOnly,
  mainInterestFromActivities,
  normalizeBusinessActivities,
  normalizeSignupIntent,
  saveBusinessSignupActivities,
  type BusinessActivity,
} from './business-activities.util';
import { normalizeSignupAddress } from './provisioning/signup-address.normalize';
import { SignupDraftService, type SignupDraftData } from './signup-draft.service';
import { sessionCookieOptions } from './session-cookie';
import { SessionStoreService } from './session-store.service';
import {
  encryptProviderSecret,
  generatePkcePair,
  isApplePrivateRelayEmail,
  parseProviderSubFromAuth0Sub,
  signSocialToken,
  verifySocialToken,
  type SocialProvider,
} from './social-token.util';
import type {
  MobileBrowserSocialCompleteDto,
  MobileBrowserSocialRefreshDto,
  MobileBrowserSocialStartDto,
  NativeSocialAuthDto,
  SocialFinishSignupDto,
  SocialLinkConfirmDto,
  SocialLinkStartDto,
} from './dto/social-auth.dto';

export interface SocialProvidersStatus {
  google: boolean;
  apple: boolean;
}

export const MOBILE_BROWSER_REFRESH_PREFIX = 'rs_mobile_browser_refresh_';
const MOBILE_BROWSER_RETURN_URL = 'rendasua://social-auth-callback';

interface MobileBrowserStatePayload extends Record<string, unknown> {
  kind: 'mobile_browser_state';
  flowId: string;
}

interface MobileBrowserFlow {
  codeVerifier: string;
  mobileChallenge: string;
  nonce: string;
  input: MobileBrowserSocialStartDto;
}

interface WebStatePayload extends Record<string, unknown> {
  kind: 'web_state';
  preferredLanguage?: SignupLanguage;
  provider: SocialProvider;
  intent?: string;
  referralCode?: string;
  returnTo: string;
  surface?: string;
  businessActivities?: BusinessActivity[];
  draftId?: string;
}

interface SocialPendingIdentity {
  provider: SocialProvider;
  providerSub: string;
  auth0UserId: string;
  email?: string;
  emailVerified: boolean;
  isPrivateRelay: boolean;
  name?: string;
  firstName?: string;
  lastName?: string;
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresIn?: number;
  /** Set by the server when tokens were issued to the Auth0 Native application. */
  native?: boolean;
  /** Mobile browser sign-in; tokens were issued to the Auth0 web application. */
  browserMobile?: boolean;
}

interface LinkTokenPayload extends Record<string, unknown> {
  kind: 'link';
  targetUserId: string;
  targetEmail?: string | null;
  targetPhone?: string | null;
  returnTo?: string;
  draftId?: string;
  identity: SocialPendingIdentity;
}

interface FinishTokenPayload extends Record<string, unknown> {
  kind: 'finish';
  preferredLanguage?: SignupLanguage;
  intent?: string;
  referralCode?: string;
  returnTo?: string;
  businessActivities?: BusinessActivity[];
  draftId?: string;
  identity: SocialPendingIdentity;
}

type IdentityLookupRow = {
  id: string;
  user_id: string;
  provider: string;
  provider_sub: string;
  auth0_user_id: string | null;
};

type UserLookupRow = {
  id: string;
  email: string | null;
  phone_number: string | null;
  phone_number_verified: boolean | null;
  first_name: string | null;
  last_name: string | null;
  user_type_id: string | null;
  account_status: string | null;
};

const GQL_FIND_IDENTITY = `
  query FindUserAuthIdentity($provider: String!, $providerSub: String!) {
    user_auth_identities(
      where: {
        provider: { _eq: $provider }
        provider_sub: { _eq: $providerSub }
      }
      limit: 1
    ) {
      id
      user_id
      provider
      provider_sub
      auth0_user_id
    }
  }
`;

const GQL_USER_BY_ID = `
  query SocialUserById($id: uuid!) {
    users_by_pk(id: $id) {
      id
      email
      phone_number
      phone_number_verified
      first_name
      last_name
      user_type_id
      account_status
    }
  }
`;

const GQL_USER_BY_EMAIL = `
  query SocialUserByEmail($email: String!) {
    users(
      where: {
        email: { _ilike: $email }
        account_status: { _neq: "deleted" }
      }
      limit: 1
    ) {
      id
      email
      phone_number
      phone_number_verified
      first_name
      last_name
      user_type_id
      account_status
    }
  }
`;

const GQL_USER_BY_PHONE = `
  query SocialUserByPhone($phone: String!) {
    users(
      where: {
        phone_number: { _eq: $phone }
        account_status: { _neq: "deleted" }
      }
      limit: 1
    ) {
      id
      email
      phone_number
      phone_number_verified
      first_name
      last_name
      user_type_id
      account_status
    }
  }
`;

const GQL_INSERT_IDENTITY = `
  mutation InsertUserAuthIdentity($object: user_auth_identities_insert_input!) {
    insert_user_auth_identities_one(
      object: $object
      on_conflict: {
        constraint: user_auth_identities_provider_sub_uidx
        update_columns: [auth0_user_id, email, updated_at]
      }
    ) {
      id
      user_id
    }
  }
`;

const GQL_INSERT_NEW_IDENTITY = `
  mutation InsertNewUserAuthIdentity($object: user_auth_identities_insert_input!) {
    insert_user_auth_identities_one(
      object: $object
      on_conflict: {
        constraint: user_auth_identities_provider_sub_uidx
        update_columns: []
      }
    ) {
      id
      user_id
    }
  }
`;

const LINK_TOKEN_TTL_SECONDS = 15 * 60;
const FINISH_TOKEN_TTL_SECONDS = 30 * 60;
const STATE_TOKEN_TTL_SECONDS = 10 * 60;

export const SOCIAL_PKCE_COOKIE_NAME = 'rs_social_pkce';

@Injectable()
export class SocialAuthService {
  private readonly logger = new Logger(SocialAuthService.name);

  constructor(
    private readonly configService: ConfigService<Configuration>,
    private readonly hasura: HasuraSystemService,
    private readonly auth0: Auth0Service,
    private readonly sessionStore: SessionStoreService,
    private readonly lockout: LockoutService,
    private readonly sendLimiter: OtpSendLimiterService,
    private readonly userProvisioning: UserProvisioningService,
    private readonly businessProvisioning: BusinessProvisioningService,
    private readonly referralProvisioning: ReferralProvisioningService,
    @Optional() private readonly siteEvents?: SiteEventsService,
    @Optional()
    private readonly phoneAutoVerification?: PhoneAutoVerificationService,
    @Optional()
    private readonly phoneRequired?: PhoneRequiredService,
    @Optional()
    private readonly signupDrafts?: SignupDraftService
  ) {}

  getConfiguredProviders(): SocialProvidersStatus {
    const social = this.getSocialConfig();
    return {
      google: Boolean(social.googleWebClientId),
      apple: Boolean(social.appleServicesId),
    };
  }

  buildWebAuthorizeRedirect(input: {
    provider: SocialProvider;
    intent?: string;
    businessActivities?: unknown;
    referralCode?: string;
    returnTo?: string;
    surface?: string;
    draftId?: string;
    preferredLanguage?: string;
  }): { authorizeUrl: string; codeVerifier: string } {
    this.assertProviderConfigured(input.provider);
    const auth0 = this.configService.get('auth0', { infer: true });
    const social = this.getSocialConfig();
    if (!auth0?.domain || !auth0.clientId) {
      throw new HttpException(
        { success: false, error: 'Auth0 is not configured' },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    const safeReturnTo = validateReturnTo(input.returnTo);
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const state = signSocialToken<WebStatePayload>(
      {
        kind: 'web_state',
        provider: input.provider,
        intent: normalizeSignupIntent(input.intent),
        businessActivities: normalizeBusinessActivities(
          input.businessActivities
        ),
        referralCode: input.referralCode?.trim() || undefined,
        returnTo: safeReturnTo,
        surface: input.surface?.trim() || 'web',
        ...(input.draftId?.trim() ? { draftId: input.draftId.trim() } : {}),
        ...(normalizeSignupLanguage(input.preferredLanguage)
          ? { preferredLanguage: normalizeSignupLanguage(input.preferredLanguage) }
          : {}),
      },
      this.getStateSecret(),
      STATE_TOKEN_TTL_SECONDS
    );

    const connection =
      input.provider === 'google'
        ? social.googleConnection
        : social.appleConnection;

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: auth0.clientId,
      connection,
      redirect_uri: social.callbackUrl,
      scope: 'openid profile email offline_access',
      audience: auth0.audience,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    emitAuthSiteEvent(
      this.siteEvents,
      'auth_social_started',
      'web',
      { provider: input.provider, surface: input.surface || 'web' },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );

    return {
      authorizeUrl: `https://${auth0.domain}/authorize?${params.toString()}`,
      codeVerifier,
    };
  }

  async handleWebCallback(input: {
    code?: string;
    state?: string;
    error?: string;
    errorDescription?: string;
    codeVerifier?: string;
    req: Request;
    res: Response;
  }): Promise<string> {
    const webBase = this.getPublicWebAppUrl();
    const mobileState = verifySocialToken<MobileBrowserStatePayload>(
      input.state,
      this.getStateSecret()
    );
    if (mobileState?.kind === 'mobile_browser_state') {
      return this.handleMobileBrowserCallback(input, mobileState);
    }

    const statePayload = verifySocialToken<WebStatePayload>(
      input.state,
      this.getStateSecret()
    );

    if (input.error) {
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_social_failed',
        'web',
        {
          provider: statePayload?.provider || 'unknown',
          reason: input.error,
          surface: statePayload?.surface || 'web',
        },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );
      return this.buildWebResultRedirect(webBase, {
        status: 'error',
        reason: input.error,
        provider: statePayload?.provider || '',
      });
    }

    if (!statePayload || statePayload.kind !== 'web_state' || !input.code || !input.codeVerifier) {
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_social_failed',
        'web',
        { provider: statePayload?.provider || 'unknown', reason: 'invalid_state' },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );
      return this.buildWebResultRedirect(webBase, {
        status: 'error',
        reason: 'invalid_state',
      });
    }

    const social = this.getSocialConfig();
    let tokens: Auth0TokenResponse;
    try {
      tokens = await this.auth0.exchangeAuthorizationCode({
        code: input.code,
        codeVerifier: input.codeVerifier,
        redirectUri: social.callbackUrl,
      });
    } catch {
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_social_failed',
        'web',
        { provider: statePayload.provider, reason: 'token_exchange_failed' },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );
      return this.buildWebResultRedirect(webBase, {
        status: 'error',
        reason: 'token_exchange_failed',
        provider: statePayload.provider,
      });
    }

    let outcome: Awaited<ReturnType<SocialAuthService['resolveSocialIdentity']>>;
    try {
      outcome = await this.resolveSocialIdentity({
        provider: statePayload.provider,
        tokens,
        intent: statePayload.intent,
        businessActivities: statePayload.businessActivities,
        referralCode: statePayload.referralCode,
        returnTo: statePayload.returnTo,
        draftId: statePayload.draftId,
        preferredLanguage: statePayload.preferredLanguage,
        platform: 'web',
        surface: statePayload.surface || 'web',
      });
    } catch (error: any) {
      const payload =
        typeof error?.getResponse === 'function'
          ? error.getResponse()
          : error?.response;
      if (payload?.code === 'DRAFT_ALREADY_USED') {
        return this.buildWebResultRedirect(webBase, {
          status: 'error',
          reason: 'draft_already_used',
          provider: statePayload.provider,
        });
      }
      throw error;
    }

    if (outcome.status === 'signed_in') {
      await this.attachWebSessionCookie(
        outcome.user.id,
        outcome.tokens,
        input.req,
        input.res
      );
      const dest = outcome.needsBusinessOnboarding
        ? '/onboarding/business'
        : outcome.destination || statePayload.returnTo || '/app';
      if (outcome.pendingDraftId && outcome.pendingBusinessName) {
        return this.buildWebResultRedirect(webBase, {
          status: 'add_business',
          provider: statePayload.provider,
          draftId: outcome.pendingDraftId,
          businessName: outcome.pendingBusinessName,
          returnTo: dest,
        });
      }
      if (outcome.promptAddPhone) {
        return this.buildWebResultRedirect(webBase, {
          status: 'signed_in',
          provider: statePayload.provider,
          promptAddPhone: '1',
          returnTo: dest,
        });
      }
      if (outcome.welcomeBack && dest === '/app') {
        return `${webBase}/app?welcome_back=1`;
      }
      return `${webBase}${dest}`;
    }

    if (outcome.status === 'link_required') {
      return this.buildWebResultRedirect(webBase, {
        status: 'link_required',
        provider: outcome.provider,
        linkToken: await this.storePendingSocialToken(outcome.linkToken),
        maskedEmail: outcome.maskedEmail || '',
        maskedPhone: outcome.maskedPhone || '',
        channels: outcome.availableChannels.join(','),
        returnTo: statePayload.returnTo,
      });
    }

    if (outcome.status === 'email_mismatch') {
      return this.buildWebResultRedirect(webBase, {
        status: 'email_mismatch',
        provider: outcome.provider,
        finishToken: await this.storePendingSocialToken(outcome.finishToken),
        typedEmail: outcome.typedEmail,
        providerEmail: outcome.providerEmail,
        draftId: outcome.draftId,
        returnTo: statePayload.returnTo,
      });
    }

    if (outcome.status === 'confirm_required') {
      return this.buildWebResultRedirect(webBase, {
        status: 'confirm_required',
        provider: outcome.provider,
        finishToken: await this.storePendingSocialToken(outcome.finishToken),
        email: outcome.prefill.email || '',
        name: outcome.prefill.name || '',
        firstName: outcome.prefill.firstName || '',
        lastName: outcome.prefill.lastName || '',
        isPrivateRelay: outcome.prefill.isPrivateRelay ? '1' : '0',
        returnTo: statePayload.returnTo,
      });
    }

    return this.buildWebResultRedirect(webBase, {
      status: 'finish_required',
      provider: outcome.provider,
      finishToken: await this.storePendingSocialToken(outcome.finishToken),
      name: outcome.prefill.name || '',
      firstName: outcome.prefill.firstName || '',
      lastName: outcome.prefill.lastName || '',
      isPrivateRelay: outcome.prefill.isPrivateRelay ? '1' : '0',
      intent: outcome.intent || '',
      businessActivities: (outcome.businessActivities || []).join(','),
      referralCode: outcome.referralCode || '',
      returnTo: statePayload.returnTo,
    });
  }

  async handleNativeSocial(
    dto: NativeSocialAuthDto,
    platform: ClientPlatform
  ) {
    this.assertProviderConfigured(dto.provider);
    const subjectToken =
      dto.provider === 'google' ? dto.idToken : dto.authorizationCode;
    if (!subjectToken?.trim()) {
      throw new HttpException(
        {
          success: false,
          code: 'MISSING_CREDENTIAL',
          error:
            dto.provider === 'google'
              ? 'Google ID token is required'
              : 'Apple authorization code is required',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    emitAuthSiteEvent(
      this.siteEvents,
      'auth_social_started',
      platform,
      { provider: dto.provider, surface: dto.surface || 'mobile' },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );

    const userProfile =
      dto.provider === 'apple' && (dto.firstName || dto.lastName)
        ? JSON.stringify({
            name: {
              firstName: dto.firstName || '',
              lastName: dto.lastName || '',
            },
          })
        : undefined;

    let tokens: Auth0TokenResponse;
    try {
      tokens = await this.auth0.exchangeNativeSocialToken({
        provider: dto.provider,
        subjectToken: subjectToken.trim(),
        userProfile,
      });
    } catch (error) {
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_social_failed',
        platform,
        {
          provider: dto.provider,
          reason: 'token_exchange_failed',
          surface: dto.surface || 'mobile',
        },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );
      throw error;
    }

    const outcome = await this.resolveSocialIdentity({
      provider: dto.provider,
      tokens,
      overrideName: dto.fullName,
      overrideFirstName: dto.firstName,
      overrideLastName: dto.lastName,
      overrideEmail: dto.email,
      intent: dto.intent,
      businessActivities: dto.businessActivities,
      referralCode: dto.referralCode,
      draftId: dto.draftId,
      preferredLanguage: normalizeSignupLanguage(dto.preferred_language),
      platform,
      native: true,
      surface: dto.surface || 'mobile',
    });

    return this.formatNativeOutcome(outcome);
  }

  /**
   * Mobile Google sign-in through Auth0's browser flow. Auth0 requires a nonce
   * in native Google ID tokens, which the installed Google SDK cannot supply.
   * Reuses the registered Auth0 web callback. Only a one-time, PKCE-bound code
   * is returned through the app's deep link.
   */
  async startMobileBrowserSocial(
    dto: MobileBrowserSocialStartDto
  ): Promise<{ authorizeUrl: string }> {
    this.assertProviderConfigured('google');
    const auth0 = this.configService.get('auth0', { infer: true });
    if (!auth0?.domain || !auth0.clientId) {
      throw new HttpException(
        { success: false, error: 'Auth0 is not configured' },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }
    const social = this.getSocialConfig();
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const flowId =
      'mobile-browser-start:' + randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const flow: MobileBrowserFlow = {
      codeVerifier,
      mobileChallenge: dto.codeChallenge,
      nonce,
      input: {
        codeChallenge: dto.codeChallenge,
        preferred_language: normalizeSignupLanguage(dto.preferred_language),
        intent: dto.intent,
        referralCode: dto.referralCode,
        surface: dto.surface,
        businessActivities: dto.businessActivities,
        draftId: dto.draftId,
      },
    };
    await this.sessionStore.putSocialPending(
      flowId,
      JSON.stringify(flow),
      STATE_TOKEN_TTL_SECONDS
    );
    const state = signSocialToken<MobileBrowserStatePayload>(
      { kind: 'mobile_browser_state', flowId },
      this.getStateSecret(),
      STATE_TOKEN_TTL_SECONDS
    );
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: auth0.clientId,
      connection: social.googleConnection,
      redirect_uri: social.callbackUrl,
      scope: 'openid profile email offline_access',
      audience: auth0.audience,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    emitAuthSiteEvent(
      this.siteEvents,
      'auth_social_started',
      'mobile',
      { provider: 'google', surface: dto.surface || 'mobile' },
      { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
    );
    return {
      authorizeUrl:
        'https://' + auth0.domain + '/authorize?' + params.toString(),
    };
  }

  private async handleMobileBrowserCallback(
    input: { code?: string; error?: string },
    state: MobileBrowserStatePayload
  ): Promise<string> {
    const failed = (reason: string) =>
      MOBILE_BROWSER_RETURN_URL +
      '?' +
      new URLSearchParams({ error: reason }).toString();
    const stored =
      typeof state.flowId === 'string' &&
      state.flowId.startsWith('mobile-browser-start:')
        ? await this.sessionStore.takeSocialPending(state.flowId)
        : null;
    if (!stored) return failed('expired');

    const reason = input.error === 'access_denied' ? 'cancelled' : 'failed';
    try {
      if (input.error || !input.code) throw new Error('authorization failed');
      const flow = JSON.parse(stored) as MobileBrowserFlow;
      const tokens = await this.auth0.exchangeAuthorizationCode({
        code: input.code,
        codeVerifier: flow.codeVerifier,
        redirectUri: this.getSocialConfig().callbackUrl,
      });
      const auth0 = this.configService.get('auth0', { infer: true });
      const claims = this.auth0.decodeIdTokenClaims(tokens.id_token) as
        | (Record<string, unknown> & { sub: string })
        | null;
      const audiences = Array.isArray(claims?.aud)
        ? (claims?.aud as unknown[])
        : [claims?.aud];
      if (
        !claims?.sub ||
        !auth0?.clientId ||
        !audiences.includes(auth0.clientId) ||
        (claims.azp !== undefined && claims.azp !== auth0.clientId) ||
        claims.iss !== 'https://' + auth0.domain + '/' ||
        claims.nonce !== flow.nonce ||
        typeof claims.exp !== 'number' ||
        claims.exp <= Math.floor(Date.now() / 1000)
      ) {
        throw new Error('invalid identity response');
      }
      const outcome = await this.resolveSocialIdentity({
        provider: 'google',
        tokens,
        intent: flow.input.intent,
        businessActivities: normalizeBusinessActivities(
          flow.input.businessActivities
        ),
        referralCode: flow.input.referralCode,
        returnTo: '/app',
        draftId: flow.input.draftId,
        preferredLanguage: normalizeSignupLanguage(
          flow.input.preferred_language
        ),
        platform: 'mobile',
        browserMobile: true,
        surface: flow.input.surface || 'mobile',
      });
      const code = randomBytes(32).toString('base64url');
      await this.sessionStore.putSocialPending(
        'mobile-browser-result:' + code,
        JSON.stringify({
          mobileChallenge: flow.mobileChallenge,
          result: this.formatNativeOutcome(outcome),
        }),
        120
      );
      return (
        MOBILE_BROWSER_RETURN_URL +
        '?' +
        new URLSearchParams({ code }).toString()
      );
    } catch (error: unknown) {
      const payload =
        error instanceof HttpException ? error.getResponse() : null;
      const code =
        payload && typeof payload === 'object' && 'code' in payload
          ? String((payload as { code: unknown }).code)
          : reason;
      this.logger.warn('Mobile browser Google sign-in failed: ' + code);
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_social_failed',
        'mobile',
        { provider: 'google', reason, surface: 'mobile' },
        { viewerType: 'anonymous', viewerId: 'anonymous', jwtVerified: false }
      );
      return failed(reason);
    }
  }

  async completeMobileBrowserSocial(
    dto: MobileBrowserSocialCompleteDto
  ): Promise<ReturnType<SocialAuthService['formatNativeOutcome']>> {
    const key = 'mobile-browser-result:' + dto.code;
    const expired = () =>
      new HttpException(
        {
          success: false,
          code: 'TOKEN_EXPIRED',
          error: 'Sign-in session expired. Please try again.',
        },
        HttpStatus.UNAUTHORIZED
      );
    const stored = await this.sessionStore.getSocialPending(key);
    if (!stored) throw expired();
    const pending = JSON.parse(stored) as {
      mobileChallenge: string;
      result: ReturnType<SocialAuthService['formatNativeOutcome']>;
    };
    const actual = Buffer.from(
      createHash('sha256').update(dto.codeVerifier).digest('base64url')
    );
    const expected = Buffer.from(pending.mobileChallenge || '');
    if (
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    ) {
      throw expired();
    }
    const claimed = await this.sessionStore.takeSocialPending(key);
    if (!claimed) throw expired();
    return pending.result;
  }

  async refreshMobileBrowserSocial(
    dto: MobileBrowserSocialRefreshDto
  ): Promise<Auth0TokenResponse> {
    if (!dto.refreshToken.startsWith(MOBILE_BROWSER_REFRESH_PREFIX)) {
      throw new HttpException(
        { success: false, error: 'invalid_grant' },
        HttpStatus.UNAUTHORIZED
      );
    }
    const refreshToken = dto.refreshToken.slice(
      MOBILE_BROWSER_REFRESH_PREFIX.length
    );
    try {
      const tokens = await this.auth0.refreshAccessToken(refreshToken, {
        activePersona: dto.activePersona,
      });
      return {
        access_token: tokens.access_token,
        id_token: tokens.id_token,
        expires_in: tokens.expires_in,
        token_type: tokens.token_type || 'Bearer',
        refresh_token:
          MOBILE_BROWSER_REFRESH_PREFIX +
          (tokens.refresh_token || refreshToken),
      };
    } catch (error: unknown) {
      const status =
        error instanceof HttpException
          ? error.getStatus()
          : HttpStatus.SERVICE_UNAVAILABLE;
      this.logger.warn('Mobile browser social refresh failed: ' + status);
      throw new HttpException(
        {
          success: false,
          error:
            status === 400 || status === 401 || status === 403
              ? 'invalid_grant'
              : 'temporarily_unavailable',
        },
        status === 400 || status === 401 || status === 403
          ? HttpStatus.UNAUTHORIZED
          : HttpStatus.SERVICE_UNAVAILABLE
      );
    }
  }

  private formatNativeOutcome(
    outcome: Awaited<ReturnType<SocialAuthService['resolveSocialIdentity']>>
  ) {
    if (outcome.status === 'signed_in') {
      return {
        success: true,
        status: 'signed_in' as const,
        accessToken: outcome.tokens.access_token,
        refreshToken: outcome.tokens.refresh_token,
        idToken: outcome.tokens.id_token,
        expiresIn: outcome.tokens.expires_in,
        user: outcome.user,
        ...(outcome.promptAddPhone ? { promptAddPhone: true } : {}),
        ...(outcome.isNewAccount ? { isNewAccount: true } : {}),
        ...(outcome.needsBusinessOnboarding ? { needsBusinessOnboarding: true } : {}),
        ...(outcome.welcomeBack ? { welcomeBack: true } : {}),
        ...(outcome.pendingDraftId
          ? {
              pendingDraftId: outcome.pendingDraftId,
              pendingBusinessName: outcome.pendingBusinessName,
            }
          : {}),
      };
    }

    if (outcome.status === 'link_required') {
      return {
        success: true,
        status: 'link_required' as const,
        provider: outcome.provider,
        linkToken: outcome.linkToken,
        maskedEmail: outcome.maskedEmail,
        maskedPhone: outcome.maskedPhone,
        availableChannels: outcome.availableChannels,
      };
    }

    if (outcome.status === 'email_mismatch') {
      return {
        success: true,
        status: 'email_mismatch' as const,
        provider: outcome.provider,
        finishToken: outcome.finishToken,
        typedEmail: outcome.typedEmail,
        providerEmail: outcome.providerEmail,
        draftId: outcome.draftId,
      };
    }

    if (outcome.status === 'confirm_required') {
      return {
        success: true,
        status: 'confirm_required' as const,
        provider: outcome.provider,
        finishToken: outcome.finishToken,
        prefill: outcome.prefill,
      };
    }

    return {
      success: true,
      status: 'finish_required' as const,
      provider: outcome.provider,
      finishToken: outcome.finishToken,
      prefill: outcome.prefill,
      intent: outcome.intent,
      businessActivities: outcome.businessActivities,
      referralCode: outcome.referralCode,
    };
  }

  async startLinkVerification(
    dto: SocialLinkStartDto,
    ip?: string
  ): Promise<{
    success: true;
    channel: 'email' | 'sms';
    maskedDestination: string;
    codeExpiresAt?: string;
    resendAvailableAt?: string;
  }> {
    const resolved = await this.resolveLinkTarget(dto.token, dto.channel, dto.identifier);
    const lockoutKey = `social-link:${resolved.targetUser.id}:${resolved.destination}`;
    await this.assertNotLockedOut(lockoutKey);

    const limiterInput = {
      destination: normalizeOtpDestination(
        resolved.destination,
        resolved.channel === 'email' ? 'email' : 'phone'
      ),
      identifier: `social-link:${resolved.targetUser.id}`,
      ip,
      isChannelSwitch: false,
    };
    await this.sendLimiter.assertCanSend(limiterInput);

    if (resolved.channel === 'email') {
      await this.auth0.startEmailOtp(resolved.destination);
    } else {
      await this.auth0.startSmsOtp(resolved.destination);
    }
    const timing = await this.sendLimiter.recordSend(limiterInput);

    return {
      success: true,
      channel: resolved.channel,
      maskedDestination:
        resolved.channel === 'email'
          ? maskEmailForOtp(resolved.destination) || ''
          : maskPhoneForOtp(resolved.destination) || '',
      codeExpiresAt: timing.codeExpiresAt,
      resendAvailableAt: timing.resendAvailableAt,
    };
  }

  async confirmLinkVerification(
    dto: SocialLinkConfirmDto,
    platform: ClientPlatform,
    req: Request,
    res: Response
  ) {
    const resolved = await this.resolveLinkTarget(dto.token, dto.channel, dto.identifier);
    const lockoutKey = `social-link:${resolved.targetUser.id}:${resolved.destination}`;
    await this.assertNotLockedOut(lockoutKey);

    try {
      if (resolved.channel === 'email') {
        await this.auth0.verifyEmailOtp(resolved.destination, dto.code.trim());
      } else {
        await this.auth0.verifySmsOtp(resolved.destination, dto.code.trim());
      }
    } catch {
      await this.lockout.recordFailure(lockoutKey);
      await this.assertNotLockedOut(lockoutKey);
      throw new HttpException(
        { success: false, code: 'INVALID_CODE', error: 'Invalid or expired code' },
        HttpStatus.BAD_REQUEST
      );
    }
    await this.lockout.recordSuccess(lockoutKey);

    if (resolved.channel === 'sms') {
      await this.phoneAutoVerification?.markVerifiedFromSmsOtp(
        resolved.targetUser.id,
        resolved.destination
      );
    }

    await this.claimPendingSocialCode(resolved.pendingCode);
    await this.upsertUserIdentity(resolved.targetUser.id, resolved.identity);
    const refreshedTokens = await this.syncAuth0MetadataAndRefresh(
      resolved.targetUser.id,
      resolved.identity.auth0UserId,
      resolved.identity
    );

    // Native sign-in returns tokens in JSON. Derive this from the signed pending
    // identity so mobile clients that omit X-Client-Platform still get a session.
    if (resolved.identity.native || resolved.identity.browserMobile) platform = 'mobile';

    emitAuthSiteEvent(
      this.siteEvents,
      'auth_link_completed',
      platform,
      { provider: resolved.identity.provider, channel: resolved.channel },
      { viewerType: 'authenticated', viewerId: resolved.targetUser.id , jwtVerified: true }
    );

    const pendingBiz = await this.resolvePendingBusinessPrompt(
      resolved.targetUser.id,
      resolved.draftId
    );

    if (platform === 'web') {
      await this.attachWebSessionCookie(
        resolved.targetUser.id,
        refreshedTokens,
        req,
        res
      );
      return {
        success: true,
        status: 'signed_in' as const,
        returnTo: resolved.returnTo || '/app',
        user: resolved.targetUser,
        ...(pendingBiz ?? {}),
      };
    }

    return {
      success: true,
      status: 'signed_in' as const,
      accessToken: refreshedTokens.access_token,
      refreshToken: refreshedTokens.refresh_token,
      idToken: refreshedTokens.id_token,
      expiresIn: refreshedTokens.expires_in,
      user: resolved.targetUser,
      ...(pendingBiz ?? {}),
    };
  }

  async finishSocialSignup(
    dto: SocialFinishSignupDto,
    platform: ClientPlatform,
    req: Request,
    res: Response
  ) {
    if (!dto.acceptedTerms) {
      throw new HttpException(
        { success: false, code: 'TERMS_REQUIRED', error: 'You must accept the terms to continue' },
        HttpStatus.BAD_REQUEST
      );
    }

    const pendingFinish = await this.resolvePendingSocialToken(dto.finishToken);
    const payload = verifySocialToken<FinishTokenPayload>(
      pendingFinish.signed,
      this.getStateSecret()
    );
    if (!payload || payload.kind !== 'finish') {
      throw new HttpException(
        { success: false, code: 'TOKEN_EXPIRED', error: 'Social sign-up session expired. Please try again.' },
        HttpStatus.UNAUTHORIZED
      );
    }

    if (payload.identity.native || payload.identity.browserMobile) platform = 'mobile';
    if (!payload.identity?.providerSub) {
      throw new HttpException(
        { success: false, code: 'TOKEN_EXPIRED', error: 'Social sign-up session expired. Please try again.' },
        HttpStatus.UNAUTHORIZED
      );
    }
    await this.claimPendingSocialCode(pendingFinish.code);

    const existingId = await this.findIdentity(
      payload.identity.provider,
      payload.identity.providerSub
    );
    if (existingId) {
      const existingUser = await this.findUserById(existingId.user_id);
      if (existingUser && existingUser.account_status !== 'deleted') {
        const refreshed = await this.syncAuth0MetadataAndRefresh(
          existingUser.id,
          payload.identity.auth0UserId,
          payload.identity
        );
        if (platform === 'web') {
          await this.attachWebSessionCookie(existingUser.id, refreshed, req, res);
          return {
            success: true,
            status: 'signed_in' as const,
            returnTo: payload.returnTo || '/app',
            user: existingUser,
          };
        }
        return {
          success: true,
          status: 'signed_in' as const,
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token,
          idToken: refreshed.id_token,
          expiresIn: refreshed.expires_in,
          user: existingUser,
        };
      }
    }

    const draftId = dto.draftId?.trim() || payload.draftId?.trim() || undefined;
    const draft = draftId && this.signupDrafts
      ? await this.signupDrafts.getDraft(draftId)
      : null;
    if (draft?.completedUserId) {
      return this.finishCompletedDraftSignup({
        draft,
        identity: payload.identity,
        platform,
        req,
        res,
        returnTo: payload.returnTo,
      });
    }

    const countryCode = (dto.countryCode || draft?.country || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      throw new HttpException(
        { success: false, code: 'INVALID_COUNTRY', error: 'Please select a valid country' },
        HttpStatus.BAD_REQUEST
      );
    }

    const persona: PersonaId = draft?.persona ?? dto.persona;
    const businessActivities: BusinessActivity[] | undefined =
      persona === 'business'
        ? normalizeBusinessActivities(dto.businessActivities) ??
          normalizeBusinessActivities(draft?.activities) ??
          normalizeBusinessActivities(payload.businessActivities) ??
          activitiesFromSignupIntent(dto.intent ?? payload.intent)
        : undefined;
    const firstName = (
      dto.firstName ||
      payload.identity.firstName ||
      (payload.identity.name || '').split(' ')[0] ||
      ''
    ).trim();
    const lastName = (dto.lastName || payload.identity.lastName || '').trim();
    const referralCode =
      (dto.referralCode || draft?.referralCode || payload.referralCode || '').trim() ||
      undefined;
    const businessName =
      persona === 'business'
        ? (dto.businessName || draft?.businessName || (firstName ? `${firstName}'s Store` : 'My Store')).trim()
        : undefined;

    const storeAddress =
      persona === 'business' && draft?.storeLocation
        ? normalizeSignupAddress({
            country: countryCode,
            store_location: {
              ...draft.storeLocation,
              is_restaurant: isRestaurantOnly(businessActivities),
              store_setup_completed: false,
            },
          })
        : undefined;

    const referral = await this.referralProvisioning.resolveSignupReferral(
      [persona],
      referralCode
    );

    const provisioned = await this.userProvisioning.createPendingUser({
      email: payload.identity.email || null,
      first_name: firstName,
      last_name: lastName,
      phone_number: null,
      email_verified: payload.identity.emailVerified,
      phone_number_verified: false,
      country: countryCode,
      preferred_language: firstSignupLanguage(
        dto.preferred_language,
        payload.preferredLanguage,
        draft?.language
      ),
      personas: [persona],
      business_name: businessName,
      ...(persona === 'agent' && draft?.agentFocus
        ? { agent_focus: draft.agentFocus }
        : {}),
      ...(storeAddress ? { storeAddress } : {}),
      ...(businessActivities
        ? {
            main_interest: mainInterestFromActivities(businessActivities),
            main_interest_confirmed: true,
          }
        : {}),
      ...this.referralProvisioning.clientInsertFields(referral),
      ...this.referralProvisioning.getBusinessInsertReferralFields(referral),
      ...this.referralProvisioning.getAgentInsertReferralFields(referral),
    });

    if (draftId && this.signupDrafts) {
      const bizId = provisioned.entities.find((e) => e.type === 'business')?.id;
      await this.signupDrafts.markDraftCompleted(draftId, provisioned.user.id, bizId, {
      provider: payload.identity.provider,
      providerSub: payload.identity.providerSub,
    });
    }

    if (businessActivities) {
      await saveBusinessSignupActivities(
        this.hasura,
        provisioned.entities.find((e) => e.type === 'business')?.id,
        businessActivities,
        (message) =>
          this.logger.warn('signup activities not saved: ' + message)
      );
    }

    if (persona === 'business') {
      await this.businessProvisioning
        .runPostCommitEffects({
          userId: provisioned.user.id,
          entities: provisioned.entities,
          businessLocation: provisioned.businessLocation,
          phoneNumber: null,
          businessName,
          countryCode,
        
        })
        .catch((err) => {
          this.logger.warn(`business postCommitEffects failed: ${err?.message}`);
        });
    }

    if (referral) {
      await this.referralProvisioning
        .runPostCommitEffects({
          entities: provisioned.entities,
          referral,
          referralAgentCode: referralCode,
          country: countryCode,
          businessName: businessName || '',
          ownerName: `${firstName} ${lastName}`.trim(),
        })
        .catch((err) => {
          this.logger.warn(`referral postCommitEffects failed: ${err?.message}`);
        });
    }

    await this.upsertUserIdentity(provisioned.user.id, payload.identity);
    const refreshedTokens = await this.syncAuth0MetadataAndRefresh(
      provisioned.user.id,
      payload.identity.auth0UserId,
      payload.identity,
      [persona]
    );

    emitAuthSiteEvent(
      this.siteEvents,
      'user_signed_up',
      platform,
      {
        method: payload.identity.provider,
        persona,
        country: countryCode,
        has_referral_code: Boolean(referralCode),
      },
      { viewerType: 'authenticated', viewerId: provisioned.user.id , jwtVerified: true }
    );
    emitAuthSiteEvent(
      this.siteEvents,
      'auth_social_completed',
      platform,
      { provider: payload.identity.provider, outcome: 'signed_up' },
      { viewerType: 'authenticated', viewerId: provisioned.user.id , jwtVerified: true }
    );


    const promptAddPhone =
      (await this.phoneRequired?.shouldPromptAddPhoneAfterSocialSignup(
        countryCode,
        provisioned.user.phone_number
      )) ?? false;

    if (platform === 'web') {
      await this.attachWebSessionCookie(
        provisioned.user.id,
        refreshedTokens,
        req,
        res
      );
      const needsBusinessOnboarding =
        persona === 'business' && !provisioned.businessLocation;
      return {
        success: true,
        status: 'signed_in' as const,
        returnTo: needsBusinessOnboarding
          ? '/onboarding/business'
          : payload.returnTo || '/app',
        user: provisioned.user,
        isNewAccount: true,
        ...(needsBusinessOnboarding ? { needsBusinessOnboarding: true } : {}),
        promptAddPhone,
      };
    }

    const needsBusinessOnboarding =
      persona === 'business' && !provisioned.businessLocation;
    return {
      success: true,
      status: 'signed_in' as const,
      accessToken: refreshedTokens.access_token,
      refreshToken: refreshedTokens.refresh_token,
      idToken: refreshedTokens.id_token,
      expiresIn: refreshedTokens.expires_in,
      user: provisioned.user,
      isNewAccount: true,
      ...(needsBusinessOnboarding ? { needsBusinessOnboarding: true } : {}),
      promptAddPhone,
    };
  }

  private async resolveSocialIdentity(input: {
    provider: SocialProvider;
    tokens: Auth0TokenResponse;
    overrideName?: string;
    overrideFirstName?: string;
    overrideLastName?: string;
    overrideEmail?: string;
    intent?: string;
    businessActivities?: unknown;
    referralCode?: string;
    returnTo?: string;
    draftId?: string;
    preferredLanguage?: SignupLanguage;
    platform: ClientPlatform;
    surface: string;
    native?: boolean;
    browserMobile?: boolean;
  }) {
    const claims = this.auth0.decodeIdTokenClaims(input.tokens.id_token);
    if (!claims?.sub) {
      throw new HttpException(
        { success: false, code: 'INVALID_ID_TOKEN', error: 'Could not read identity from provider' },
        HttpStatus.UNAUTHORIZED
      );
    }
    if (input.native) {
      this.assertNativeIdToken(input.tokens.id_token, claims.sub);
    }

    const { provider, providerSub } = parseProviderSubFromAuth0Sub(
      claims.sub,
      input.provider
    );
    const email = (claims.email || input.overrideEmail || '').trim().toLowerCase() || undefined;
    const isPrivateRelay =
      claims.is_private_email === true ||
      claims.is_private_email === 'true' ||
      isApplePrivateRelayEmail(email);
    const emailVerified = claims.email_verified === true;
    const firstName = input.overrideFirstName || claims.given_name || '';
    const lastName = input.overrideLastName || claims.family_name || '';
    const name =
      input.overrideName ||
      claims.name ||
      `${firstName} ${lastName}`.trim() ||
      undefined;

    const identity: SocialPendingIdentity = {
      provider,
      providerSub,
      auth0UserId: claims.sub,
      email,
      emailVerified,
      isPrivateRelay,
      name,
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      accessToken: input.tokens.access_token,
      refreshToken: input.tokens.refresh_token,
      idToken: input.tokens.id_token,
      expiresIn: input.tokens.expires_in,
      ...(input.native ? { native: true } : {}),
      ...(input.browserMobile ? { browserMobile: true } : {}),
    };

    const draft = input.draftId && this.signupDrafts
      ? await this.signupDrafts.getDraft(input.draftId)
      : null;

    // 1. Known (provider, provider_sub) -> sign in immediately
    const existingIdentity = await this.findIdentity(provider, providerSub);
    if (existingIdentity) {
      const user = await this.findUserById(existingIdentity.user_id);
      if (user && user.account_status !== 'deleted') {
        const refreshed = await this.syncAuth0MetadataAndRefresh(
          user.id,
          claims.sub,
          identity
        );
        const pendingBiz = await this.resolvePendingBusinessPrompt(
          user.id,
          input.draftId,
          draft
        );
        emitAuthSiteEvent(
          this.siteEvents,
          'auth_social_completed',
          input.platform,
          { provider, outcome: 'signed_in', surface: input.surface },
          { viewerType: 'authenticated', viewerId: user.id , jwtVerified: true }
        );
        return {
          status: 'signed_in' as const,
          user,
          tokens: refreshed,
          isNewAccount: false,
          promptAddPhone: false,
          destination: pendingBiz?.needsBusinessOnboarding
            ? '/onboarding/business'
            : draft?.checkoutIntent?.returnTo || input.returnTo || '/app',
          pendingDraftId: pendingBiz?.pendingDraftId,
          pendingBusinessName: pendingBiz?.pendingBusinessName,
          needsBusinessOnboarding: pendingBiz?.needsBusinessOnboarding,
          welcomeBack: pendingBiz?.welcomeBack,
        };
      }
    }

    // 2. Verified non-relay email matches an existing account -> auto-link only if both emails are verified and the account is not an admin.
    if (email && emailVerified && !isPrivateRelay) {
      const existingUser = await this.findUserByEmail(email);
      if (existingUser) {
        if (
          !existingIdentity &&
          claims.email &&
          (await this.canAutoLinkVerifiedEmail(existingUser, identity))
        ) {
          const linked = await this.upsertUserIdentity(
            existingUser.id,
            identity,
            true
          );
          if (!linked) {
            throw new HttpException(
              {
                success: false,
                code: 'IDENTITY_CONFLICT',
                error:
                  'This sign-in is already linked to an account. Please sign in again.',
              },
              HttpStatus.CONFLICT
            );
          }
          this.logger.log(
            JSON.stringify({
              event: 'auth_social_auto_linked',
              audit: true,
              userId: existingUser.id,
              provider,
              platform: input.platform,
              reason: 'verified_email_match',
            })
          );
          const refreshed = await this.syncAuth0MetadataAndRefresh(
            existingUser.id,
            identity.auth0UserId,
            identity
          );
          emitAuthSiteEvent(
            this.siteEvents,
            'auth_link_completed',
            input.platform,
            {
              provider,
              channel: 'email',
              method: 'auto_verified_email',
              surface: input.surface,
            },
            {
              viewerType: 'authenticated',
              viewerId: existingUser.id,
              jwtVerified: true,
            }
          );
          emitAuthSiteEvent(
            this.siteEvents,
            'auth_social_completed',
            input.platform,
            { provider, outcome: 'signed_in', surface: input.surface },
            {
              viewerType: 'authenticated',
              viewerId: existingUser.id,
              jwtVerified: true,
            }
          );
          const pendingBiz = await this.resolvePendingBusinessPrompt(
            existingUser.id,
            input.draftId,
            draft
          );
          return {
            status: 'signed_in' as const,
            user: existingUser,
            tokens: refreshed,
            isNewAccount: false,
            promptAddPhone: false,
            destination: draft?.checkoutIntent?.returnTo || input.returnTo || '/app',
            pendingDraftId: pendingBiz?.pendingDraftId,
            pendingBusinessName: pendingBiz?.pendingBusinessName,
          };
        }
        const availableChannels: Array<'email' | 'sms'> = [];
        if (existingUser.email) availableChannels.push('email');
        if (existingUser.phone_number) availableChannels.push('sms');

        const linkToken = signSocialToken<LinkTokenPayload>(
          {
            kind: 'link',
            targetUserId: existingUser.id,
            targetEmail: existingUser.email,
            targetPhone: existingUser.phone_number,
            returnTo: input.returnTo,
            ...(input.draftId ? { draftId: input.draftId } : {}),
            identity,
          },
          this.getStateSecret(),
          LINK_TOKEN_TTL_SECONDS
        );

        emitAuthSiteEvent(
          this.siteEvents,
          'auth_link_prompt_shown',
          input.platform,
          { provider, surface: input.surface },
          { viewerType: 'authenticated', viewerId: existingUser.id , jwtVerified: true }
        );

        return {
          status: 'link_required' as const,
          provider,
          linkToken,
          maskedEmail: existingUser.email
            ? maskEmailForOtp(existingUser.email)
            : undefined,
          maskedPhone: existingUser.phone_number
            ? maskPhoneForOtp(existingUser.phone_number)
            : undefined,
          availableChannels,
        };
      }
    }

    // 3a. New account with a server-side signup draft (terms accepted before redirect)
    if (draft && draft.acceptedTerms === true && /^[A-Z]{2}$/.test(draft.country)) {
      if (
        draft.typedEmail &&
        email &&
        draft.typedEmail.trim().toLowerCase() !== email.trim().toLowerCase()
      ) {
        const mismatchToken = signSocialToken<FinishTokenPayload>(
          {
            kind: 'finish',
            preferredLanguage: input.preferredLanguage,
            draftId: draft.id,
            intent: normalizeSignupIntent(input.intent),
            businessActivities: draft.activities,
            referralCode: draft.referralCode,
            returnTo: input.returnTo,
            identity,
          },
          this.getStateSecret(),
          FINISH_TOKEN_TTL_SECONDS
        );
        return {
          status: 'email_mismatch' as const,
          provider,
          finishToken: mismatchToken,
          typedEmail: draft.typedEmail,
          providerEmail: email,
          draftId: draft.id,
        };
      }
      return this.provisionDirectFromDraft({
        draft,
        identity,
        preferredLanguage: input.preferredLanguage,
        platform: input.platform,
        surface: input.surface,
        returnTo: input.returnTo,
      });
    }

    // 3b. New account from Login surface (no signup draft) -> lightweight 1-screen confirm
    const finishIntent = normalizeSignupIntent(input.intent);
    const finishActivities =
      normalizeBusinessActivities(input.businessActivities) ??
      activitiesFromSignupIntent(finishIntent);
    const finishToken = signSocialToken<FinishTokenPayload>(
      {
        kind: 'finish',
        preferredLanguage: input.preferredLanguage,
        intent: finishIntent,
        businessActivities: finishActivities,
        referralCode: input.referralCode,
        returnTo: input.returnTo,
        ...(input.draftId ? { draftId: input.draftId } : {}),
        identity,
      },
      this.getStateSecret(),
      FINISH_TOKEN_TTL_SECONDS
    );

    if (input.surface === 'login') {
      return {
        status: 'confirm_required' as const,
        provider,
        finishToken,
        prefill: {
          name,
          firstName: firstName || undefined,
          lastName: lastName || undefined,
          email,
          isPrivateRelay,
        },
      };
    }

    return {
      status: 'finish_required' as const,
      provider,
      finishToken,
      prefill: {
        name,
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        email,
        isPrivateRelay,
      },
      intent: finishIntent,
      businessActivities: finishActivities,
      referralCode: input.referralCode,
    };
  }

  private async resolvePendingBusinessPrompt(
    userId: string,
    draftId?: string,
    preloadedDraft?: SignupDraftData | null
  ): Promise<{
    pendingDraftId?: string;
    pendingBusinessName?: string;
    needsBusinessOnboarding?: boolean;
    welcomeBack?: boolean;
  } | null> {
    if (!draftId || !this.signupDrafts) return null;
    const draft = preloadedDraft ?? (await this.signupDrafts.getDraft(draftId));
    if (!draft || draft.completedUserId || draft.persona !== 'business') {
      return null;
    }
    const existingBiz = await this.signupDrafts.hasUserBusiness(userId);
    if (existingBiz) {
      await this.signupDrafts.deleteDraft(draftId);
      return { welcomeBack: true };
    }
    if (!draft.businessName?.trim()) {
      await this.signupDrafts.deleteDraft(draftId);
      return { needsBusinessOnboarding: true };
    }
    return {
      pendingDraftId: draft.id,
      pendingBusinessName: draft.businessName,
    };
  }

  private draftAlreadyUsed(): never {
    throw new HttpException(
      {
        success: false,
        code: 'DRAFT_ALREADY_USED',
        error: 'This signup was already completed. Please sign in again.',
      },
      HttpStatus.CONFLICT
    );
  }

  private async resumeCompletedDraft(input: {
    draft: SignupDraftData;
    identity: SocialPendingIdentity;
    returnTo?: string;
  }) {
    const { draft, identity } = input;
    if (!(await this.isCompletedDraftOwner(draft, identity))) {
      this.draftAlreadyUsed();
    }
    const existing = await this.findUserById(draft.completedUserId!);
    if (!existing || existing.account_status === 'deleted') {
      this.draftAlreadyUsed();
    }
    const linked = await this.findIdentity(identity.provider, identity.providerSub);
    if (!linked) {
      await this.upsertUserIdentity(existing.id, identity);
    }
    const refreshed = await this.syncAuth0MetadataAndRefresh(
      existing.id,
      identity.auth0UserId,
      identity
    );
    return this.completedDraftSignInResult(draft, existing, refreshed, input.returnTo);
  }

  private completedDraftSignInResult(
    draft: SignupDraftData,
    user: UserLookupRow,
    tokens: Auth0TokenResponse,
    returnTo?: string
  ) {
    return {
      status: 'signed_in' as const,
      user,
      tokens,
      isNewAccount: true,
      promptAddPhone: false,
      destination:
        draft.checkoutIntent?.returnTo ||
        (draft.persona === 'business' ? '/app' : returnTo || '/app'),
      pendingDraftId: undefined as string | undefined,
      pendingBusinessName: undefined as string | undefined,
      needsBusinessOnboarding:
        draft.persona === 'business' && !draft.storeLocation,
      welcomeBack: false,
    };
  }

  private async isCompletedDraftOwner(
    draft: SignupDraftData,
    identity: SocialPendingIdentity
  ): Promise<boolean> {
    if (!draft.completedUserId) return false;
    const linked = await this.findIdentity(identity.provider, identity.providerSub);
    if (linked) return linked.user_id === draft.completedUserId;
    return (
      draft.completedProvider === identity.provider &&
      draft.completedProviderSub === identity.providerSub
    );
  }

  private async finishCompletedDraftSignup(input: {
    draft: SignupDraftData;
    identity: SocialPendingIdentity;
    platform: ClientPlatform;
    req: Request;
    res: Response;
    returnTo?: string;
  }) {
    const resumed = await this.resumeCompletedDraft(input);
    if (input.platform === 'web') {
      await this.attachWebSessionCookie(
        resumed.user.id,
        resumed.tokens,
        input.req,
        input.res
      );
      return {
        success: true,
        status: 'signed_in' as const,
        returnTo: resumed.destination,
        user: resumed.user,
      };
    }
    return {
      success: true,
      status: 'signed_in' as const,
      accessToken: resumed.tokens.access_token,
      refreshToken: resumed.tokens.refresh_token,
      idToken: resumed.tokens.id_token,
      expiresIn: resumed.tokens.expires_in,
      user: resumed.user,
    };
  }

  private async provisionDirectFromDraft(input: {
    draft: SignupDraftData;
    identity: SocialPendingIdentity;
    preferredLanguage?: SignupLanguage;
    platform: ClientPlatform;
    surface: string;
    returnTo?: string;
  }) {
    const { draft, identity } = input;
    // Idempotency: resume only for the same social identity that completed it.
    if (draft.completedUserId) {
      return this.resumeCompletedDraft(input);
    }

    const persona: PersonaId = draft.persona;
    const countryCode = draft.country.trim().toUpperCase();
    const isAccountFirstBusiness =
      persona === 'business' &&
      !draft.businessName?.trim() &&
      !draft.storeLocation;
    const businessActivities =
      persona === 'business'
        ? isAccountFirstBusiness
          ? draft.activities?.length
            ? draft.activities
            : undefined
          : draft.activities ?? ['store']
        : undefined;
    const firstName = (
      identity.firstName ||
      (identity.name || '').split(' ')[0] ||
      ''
    ).trim();
    const lastName = (identity.lastName || '').trim();
    const businessName =
      persona === 'business'
        ? isAccountFirstBusiness
          ? ''
          : (draft.businessName || (firstName ? `${firstName}'s Store` : 'My Store')).trim()
        : undefined;
    const referralCode = draft.referralCode?.trim() || undefined;

    const storeAddress =
      persona === 'business' && draft.storeLocation
        ? normalizeSignupAddress({
            country: countryCode,
            store_location: {
              ...draft.storeLocation,
              is_restaurant: isRestaurantOnly(businessActivities),
              store_setup_completed: false,
            },
          })
        : undefined;

    const referral = await this.referralProvisioning.resolveSignupReferral(
      [persona],
      referralCode
    );

    const provisioned = await this.userProvisioning.createPendingUser({
      email: identity.email || null,
      first_name: firstName,
      last_name: lastName,
      phone_number: null,
      email_verified: identity.emailVerified,
      phone_number_verified: false,
      country: countryCode,
      preferred_language: firstSignupLanguage(
        input.preferredLanguage,
        draft.language
      ),
      personas: [persona],
      business_name: businessName,
      ...(persona === 'agent' && draft.agentFocus
        ? { agent_focus: draft.agentFocus }
        : {}),
      ...(storeAddress ? { storeAddress } : {}),
      ...(businessActivities
        ? {
            main_interest: mainInterestFromActivities(businessActivities),
            main_interest_confirmed: true,
          }
        : {}),
      ...this.referralProvisioning.clientInsertFields(referral),
      ...this.referralProvisioning.getBusinessInsertReferralFields(referral),
      ...this.referralProvisioning.getAgentInsertReferralFields(referral),
    });

    const businessEntityId = provisioned.entities.find(
      (e) => e.type === 'business'
    )?.id;

    if (businessActivities && businessEntityId) {
      await saveBusinessSignupActivities(
        this.hasura,
        businessEntityId,
        businessActivities,
        (message) => this.logger.warn('signup activities not saved: ' + message)
      );
    }

    if (persona === 'business') {
      await this.businessProvisioning
        .runPostCommitEffects({
          userId: provisioned.user.id,
          entities: provisioned.entities,
          businessLocation: provisioned.businessLocation,
          phoneNumber: null,
          businessName,
          countryCode,
        })
        .catch((err) => {
          this.logger.warn(`business postCommitEffects failed: ${err?.message}`);
        });
    }

    if (referral) {
      await this.referralProvisioning
        .runPostCommitEffects({
          entities: provisioned.entities,
          referral,
          referralAgentCode: referralCode,
          country: countryCode,
          businessName: businessName || '',
          ownerName: `${firstName} ${lastName}`.trim(),
        })
        .catch((err) => {
          this.logger.warn(`referral postCommitEffects failed: ${err?.message}`);
        });
    }

    await this.upsertUserIdentity(provisioned.user.id, identity);
    const refreshedTokens = await this.syncAuth0MetadataAndRefresh(
      provisioned.user.id,
      identity.auth0UserId,
      identity,
      [persona]
    );

    await this.signupDrafts?.markDraftCompleted(
      draft.id,
      provisioned.user.id,
      businessEntityId,
      { provider: identity.provider, providerSub: identity.providerSub }
    );

    emitAuthSiteEvent(
      this.siteEvents,
      'user_signed_up',
      input.platform,
      {
        method: identity.provider,
        persona,
        country: countryCode,
        has_referral_code: Boolean(referralCode),
      },
      { viewerType: 'authenticated', viewerId: provisioned.user.id, jwtVerified: true }
    );
    emitAuthSiteEvent(
      this.siteEvents,
      'auth_social_completed',
      input.platform,
      { provider: identity.provider, outcome: 'signed_up', surface: input.surface },
      { viewerType: 'authenticated', viewerId: provisioned.user.id, jwtVerified: true }
    );

    const checkoutReturnTo = draft.checkoutIntent?.returnTo;
    const promptAddPhone = checkoutReturnTo
      ? false
      : (await this.phoneRequired?.shouldPromptAddPhoneAfterSocialSignup(
          countryCode,
          provisioned.user.phone_number
        )) ?? false;

    const needsBusinessOnboarding =
      persona === 'business' && !provisioned.businessLocation;
    const destination =
      checkoutReturnTo ||
      (needsBusinessOnboarding
        ? '/onboarding/business'
        : persona === 'business'
          ? '/app'
          : input.returnTo || '/app');

    return {
      status: 'signed_in' as const,
      user: provisioned.user,
      tokens: refreshedTokens,
      isNewAccount: true,
      promptAddPhone,
      destination,
      pendingDraftId: undefined as string | undefined,
      pendingBusinessName: undefined as string | undefined,
      needsBusinessOnboarding,
      welcomeBack: false,
    };
  }

  private async resolveLinkTarget(
    rawToken: string,
    requestedChannel?: 'email' | 'sms',
    identifier?: string
  ): Promise<{
    targetUser: UserLookupRow;
    channel: 'email' | 'sms';
    destination: string;
    identity: SocialPendingIdentity;
    returnTo?: string;
    draftId?: string;
    pendingCode: string | null;
  }> {
    const pending = await this.resolvePendingSocialToken(rawToken);
    const parsed = verifySocialToken<LinkTokenPayload | FinishTokenPayload>(
      pending.signed,
      this.getStateSecret()
    );
    if (!parsed || (parsed.kind !== 'link' && parsed.kind !== 'finish')) {
      throw new HttpException(
        { success: false, code: 'TOKEN_EXPIRED', error: 'Link session expired. Please sign in again.' },
        HttpStatus.UNAUTHORIZED
      );
    }

    let targetUser: UserLookupRow | null = null;
    if (parsed.kind === 'link') {
      targetUser = await this.findUserById(parsed.targetUserId);
    } else {
      const cleanId = (identifier || '').trim();
      if (!cleanId) {
        throw new HttpException(
          { success: false, code: 'IDENTIFIER_REQUIRED', error: 'Enter your existing email or phone number' },
          HttpStatus.BAD_REQUEST
        );
      }
      targetUser = cleanId.includes('@')
        ? await this.findUserByEmail(cleanId.toLowerCase())
        : await this.findUserByPhone(cleanId);
    }

    if (!targetUser || targetUser.account_status === 'deleted') {
      throw new HttpException(
        { success: false, code: 'ACCOUNT_NOT_FOUND', error: 'No matching account found' },
        HttpStatus.NOT_FOUND
      );
    }

    let channel: 'email' | 'sms';
    if (requestedChannel === 'sms' && targetUser.phone_number) {
      channel = 'sms';
    } else if (requestedChannel === 'email' && targetUser.email) {
      channel = 'email';
    } else if (targetUser.email) {
      channel = 'email';
    } else if (targetUser.phone_number) {
      channel = 'sms';
    } else {
      throw new HttpException(
        { success: false, code: 'NO_VERIFICATION_CHANNEL', error: 'Account has no email or phone for verification' },
        HttpStatus.BAD_REQUEST
      );
    }

    const destination =
      channel === 'email' ? targetUser.email! : targetUser.phone_number!;

    if (!parsed.identity?.providerSub) {
      throw new HttpException(
        { success: false, code: 'TOKEN_EXPIRED', error: 'Link session expired. Please sign in again.' },
        HttpStatus.UNAUTHORIZED
      );
    }

    return {
      targetUser,
      channel,
      destination,
      identity: parsed.identity,
      returnTo: parsed.returnTo,
      draftId: parsed.draftId,
      pendingCode: pending.code,
    };
  }

  private async canAutoLinkVerifiedEmail(
    existingUser: UserLookupRow,
    identity: SocialPendingIdentity
  ): Promise<boolean> {
    const email = (identity.email || '').trim().toLowerCase();
    if (
      !email ||
      identity.emailVerified !== true ||
      identity.isPrivateRelay ||
      isApplePrivateRelayEmail(email) ||
      !identity.providerSub
    ) {
      return false;
    }
    try {
      const res = await this.hasura.executeQuery<{
        users_by_pk: {
          id: string;
          email: string | null;
          email_verified: boolean | null;
          user_type_id: string | null;
          account_status: string | null;
        } | null;
        exact_email_users: Array<{ id: string }>;
        user_roles: Array<{ id: string }>;
        user_permissions: Array<{ effect: string }>;
      }>(
        `query SocialAutoLinkEligibility($id: uuid!, $email: String!) {
          users_by_pk(id: $id) {
            id
            email
            email_verified
            user_type_id
            account_status
          }
          exact_email_users: users(where: { email: { _eq: $email } }, limit: 1) {
            id
          }
          user_roles(where: { user_id: { _eq: $id } }, limit: 1) {
            id
          }
          user_permissions(
            where: { user_id: { _eq: $id }, effect: { _neq: "deny" } }
            limit: 1
          ) {
            effect
          }
        }`,
        { id: existingUser.id, email }
      );
      if (
        !res?.users_by_pk ||
        !Array.isArray(res.exact_email_users) ||
        !Array.isArray(res.user_roles) ||
        !Array.isArray(res.user_permissions)
      )
        return false;
      if (res.exact_email_users.some((u) => u.id !== existingUser.id))
        return false;
      const user = res.users_by_pk;
      if (
        user.id !== existingUser.id ||
        (user.email || '').trim().toLowerCase() !== email ||
        user.account_status !== 'active' ||
        isApplePrivateRelayEmail(user.email || '')
      ) {
        return false;
      }
      const userType = (user.user_type_id || '').toLowerCase();
      if (
        res.user_roles.length > 0 ||
        res.user_permissions.length > 0 ||
        userType === 'admin' ||
        (Object.values(PlatformRoles) as string[]).includes(userType)
      ) {
        return false;
      }
      if (user.email_verified === true) return true;
      return await this.auth0.isExistingAccountEmailVerified({
        email,
        userId: user.id,
        incomingAuth0UserId: identity.auth0UserId,
      });
    } catch (error: any) {
      this.logger.warn(
        'Social auto-link check failed for user ' +
          existingUser.id +
          '; requiring OTP: ' +
          (error?.message || 'unknown error')
      );
      return false;
    }
  }

  private async upsertUserIdentity(
    userId: string,
    identity: SocialPendingIdentity,
    onlyIfNew = false
  ): Promise<boolean> {
    const appleRefreshEncrypted =
      identity.provider === 'apple' && identity.refreshToken
        ? encryptProviderSecret(identity.refreshToken, this.getStateSecret())
        : null;

    const saved = await this.hasura.executeMutation<{
      insert_user_auth_identities_one?: { id: string; user_id: string } | null;
    }>(onlyIfNew ? GQL_INSERT_NEW_IDENTITY : GQL_INSERT_IDENTITY, {
      object: {
        user_id: userId,
        provider: identity.provider,
        provider_sub: identity.providerSub,
        auth0_user_id: identity.auth0UserId,
        email: identity.email || null,
        is_private_relay: identity.isPrivateRelay,
        apple_refresh_token_encrypted: appleRefreshEncrypted,
      },
    });
    if (!onlyIfNew) return true;
    if (saved?.insert_user_auth_identities_one?.user_id === userId) return true;
    const current = await this.findIdentity(
      identity.provider,
      identity.providerSub
    );
    return current?.user_id === userId;
  }

  /** The ID token comes directly from Auth0 over TLS; check that it was issued to the Native app. */
  private assertNativeIdToken(idToken: string | undefined, subject: string): void {
    const claims = this.auth0.decodeIdTokenClaims(idToken);
    const nativeClientId = this.configService
      .get('auth0', { infer: true })
      ?.nativeClientId?.trim();
    const audiences = Array.isArray(claims?.aud)
      ? claims?.aud
      : claims?.aud
        ? [claims.aud]
        : [];
    if (
      !nativeClientId ||
      !claims ||
      claims.sub !== subject ||
      !audiences.includes(nativeClientId) ||
      (claims.azp !== undefined && claims.azp !== nativeClientId)
    ) {
      throw new HttpException(
        {
          success: false,
          code: 'INVALID_ID_TOKEN',
          error: 'Could not read identity from provider',
        },
        HttpStatus.UNAUTHORIZED
      );
    }
  }

  private async loadUserPersonas(userId: string): Promise<PersonaId[]> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: {
        user_type_id?: string | null;
        client?: { id: string } | null;
        business?: { id: string } | null;
        agent?: { id: string } | null;
      } | null;
    }>(
      `query SocialUserPersonas($id: uuid!) {
        users_by_pk(id: $id) {
          user_type_id
          client { id }
          business { id }
          agent { id }
        }
      }`,
      { id: userId }
    );
    const row = res?.users_by_pk;
    if (!row) return [];
    const roles: PersonaId[] = [];
    const preferred = row.user_type_id;
    if (preferred === 'client' || preferred === 'business' || preferred === 'agent') {
      roles.push(preferred);
    }
    if (row.client && !roles.includes('client')) roles.push('client');
    if (row.business && !roles.includes('business')) roles.push('business');
    if (row.agent && !roles.includes('agent')) roles.push('agent');
    return roles;
  }

  private async syncAuth0MetadataAndRefresh(
    userId: string,
    auth0Sub: string,
    identity: SocialPendingIdentity,
    personas?: PersonaId[]
  ): Promise<Auth0TokenResponse> {
    const tokens = await this.refreshSocialIdentityTokens(
      userId,
      auth0Sub,
      identity,
      personas
    );
    if (identity.browserMobile) {
      return {
        ...tokens,
        id_token: tokens.id_token || identity.idToken,
        refresh_token:
          tokens.refresh_token || identity.refreshToken
            ? MOBILE_BROWSER_REFRESH_PREFIX +
              (tokens.refresh_token || identity.refreshToken)
            : undefined,
      };
    }
    return tokens;
  }

  private async refreshSocialIdentityTokens(
    userId: string,
    auth0Sub: string,
    identity: SocialPendingIdentity,
    personas?: PersonaId[]
  ): Promise<Auth0TokenResponse> {
    try {
      const roles = personas?.length ? personas : await this.loadUserPersonas(userId);
      await this.auth0.setRendasuaUserMetadata({
        auth0Sub,
        userId,
        defaultRole: roles[0],
        allowedRoles: roles.length ? [...new Set(['user', ...roles])] : undefined,
      });
      if (identity.refreshToken) {
        if (identity.native) {
          const refreshed = await this.auth0.refreshNativeSocialTokens(
            identity.refreshToken
          );
          if (refreshed.id_token) {
            this.assertNativeIdToken(refreshed.id_token, identity.auth0UserId);
          }
          return {
            ...refreshed,
            // Non-rotating refresh tokens are omitted from Auth0 refresh responses.
            refresh_token: refreshed.refresh_token || identity.refreshToken,
            id_token: refreshed.id_token || identity.idToken,
          };
        }
        return await this.auth0.refreshTokensForNewUser(identity.refreshToken);
      }
    } catch (error: any) {
      if (identity.native && error instanceof HttpException) {
        const response = error.getResponse() as any;
        if (
          response?.code === 'INVALID_ID_TOKEN' ||
          response?.code === 'SOCIAL_NATIVE_CLIENT_NOT_CONFIGURED'
        ) {
          throw error;
        }
      }
      this.logger.warn(
        `syncAuth0MetadataAndRefresh fallback for user ${userId}: ${error?.message}`
      );
    }
    return {
      access_token: identity.accessToken,
      refresh_token: identity.refreshToken,
      id_token: identity.idToken,
      expires_in: identity.expiresIn || 86400,
      token_type: 'Bearer',
    };
  }

  private async attachWebSessionCookie(
    userId: string,
    tokens: Auth0TokenResponse,
    req: Request,
    res: Response
  ): Promise<void> {
    const sessionId = randomBytes(32).toString('base64url');
    const now = Date.now();
    await this.sessionStore.createSession(sessionId, {
      userId,
      auth0RefreshToken: tokens.refresh_token || '',
      auth0AccessToken: tokens.access_token,
      auth0IdToken: tokens.id_token,
      createdAt: now,
      lastRefreshedAt: now,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    res.cookie('rs_session', sessionId, sessionCookieOptions(req));
  }

  private async findIdentity(
    provider: SocialProvider,
    providerSub: string
  ): Promise<IdentityLookupRow | null> {
    const res = await this.hasura.executeQuery<{
      user_auth_identities: IdentityLookupRow[];
    }>(GQL_FIND_IDENTITY, { provider, providerSub });
    return res.user_auth_identities?.[0] ?? null;
  }

  private async findUserById(id: string): Promise<UserLookupRow | null> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: UserLookupRow | null;
    }>(GQL_USER_BY_ID, { id });
    return res.users_by_pk ?? null;
  }

  private async findUserByEmail(email: string): Promise<UserLookupRow | null> {
    const res = await this.hasura.executeQuery<{ users: UserLookupRow[] }>(
      GQL_USER_BY_EMAIL,
      { email }
    );
    return res.users?.[0] ?? null;
  }

  private async findUserByPhone(phone: string): Promise<UserLookupRow | null> {
    const res = await this.hasura.executeQuery<{ users: UserLookupRow[] }>(
      GQL_USER_BY_PHONE,
      { phone }
    );
    return res.users?.[0] ?? null;
  }

  private async assertNotLockedOut(key: string): Promise<void> {
    if (!(await this.lockout.isLockedOut(key))) return;
    const remainingMs = await this.lockout.getRemainingLockoutMs(key);
    const minutes = Math.max(1, Math.ceil(remainingMs / 60000));
    throw new HttpException(
      {
        success: false,
        code: 'LOCKED',
        error: `Too many failed attempts. Try again in ${minutes} minute(s).`,
        retryAfterSeconds: Math.ceil(remainingMs / 1000),
      },
      HttpStatus.TOO_MANY_REQUESTS
    );
  }

  private assertProviderConfigured(provider: SocialProvider): void {
    const status = this.getConfiguredProviders();
    if (!status[provider]) {
      throw new HttpException(
        {
          success: false,
          code: 'SOCIAL_PROVIDER_NOT_CONFIGURED',
          error: `${provider === 'google' ? 'Google' : 'Apple'} sign-in is not configured yet.`,
        },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }
  }


  private readonly pendingSocialTtlSeconds = 10 * 60;

  private async storePendingSocialToken(signed: string): Promise<string> {
    const code = randomBytes(32).toString('base64url');
    await this.sessionStore.putSocialPending(code, signed, this.pendingSocialTtlSeconds);
    return code;
  }

  private async resolvePendingSocialToken(
    raw: string | undefined | null
  ): Promise<{ signed: string; code: string | null }> {
    const value = String(raw || '').trim();
    if (!value) return { signed: '', code: null };
    // Legacy signed tokens contain a dot. Opaque codes do not.
    if (value.includes('.')) return { signed: value, code: null };
    const signed = await this.sessionStore.getSocialPending(value);
    return { signed: signed || '', code: value };
  }


  private async claimPendingSocialCode(code: string | null): Promise<void> {
    if (!code) return;
    const signed = await this.sessionStore.takeSocialPending(code);
    if (!signed) {
      throw new HttpException(
        { success: false, code: 'TOKEN_EXPIRED', error: 'Link session expired. Please sign in again.' },
        HttpStatus.UNAUTHORIZED
      );
    }
  }

  private buildWebResultRedirect(
    webBase: string,
    params: Record<string, string>
  ): string {
    const safe: Record<string, string> = {};
    for (const [key, value] of Object.entries(params)) {
      if (key === 'email' || key === 'phone' || key === 'targetEmail' || key === 'targetPhone') continue;
      // Masked addresses contain dots in the domain. Preserve only values in
      // the format generated by maskEmailForOtp; never forward a raw email.
      if (key === 'maskedEmail') {
        if (value === '' || isMaskedEmailForOtp(value)) safe[key] = value;
        continue;
      }
      if (value.includes('.') && (value.startsWith('eyJ') || value.split('.').length >= 2)) continue;
      safe[key] = value;
    }
    const hash = new URLSearchParams(safe).toString();
    return `${webBase}/auth/social-result#${hash}`;
  }

  private getPublicWebAppUrl(): string {
    return (
      this.configService.get('publicAppUrl', { infer: true }) ||
      'https://app.rendasua.com'
    ).replace(/\/$/, '');
  }

  private getSocialConfig() {
    const auth0 = this.configService.get('auth0', { infer: true });
    return (
      auth0?.social || {
        googleConnection: 'google-oauth2',
        appleConnection: 'apple',
        googleWebClientId: '',
        googleIosClientId: '',
        appleServicesId: '',
        appleTeamId: 'A289B23AXW',
        appleKeyId: '',
        applePrivateKey: '',
        callbackUrl: 'http://localhost:3000/api/auth/social/callback',
        stateSecret: auth0?.clientSecret || '',
      }
    );
  }

  private getStateSecret(): string {
    return this.getSocialConfig().stateSecret || 'rendasua-social-dev-secret';
  }
}
