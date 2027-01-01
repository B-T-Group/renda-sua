import { firstSignupLanguage, normalizeSignupLanguage } from './signup-language.util';
import { isBusinessMainInterest } from '../businesses/business-focus.util';
import {
  mainInterestFromActivities,
  normalizeBusinessActivities,
  saveBusinessSignupActivities,
  type BusinessActivity,
} from './business-activities.util';
import { normalizeBusinessWebsite } from '../businesses/business-website.util';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AddressesService } from '../addresses/addresses.service';
import { AgentContractsService } from '../agent-contracts/agent-contracts.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { PostHogService } from '../posthog/posthog.service';
import {
  metaRegistrationEventId,
  metaUserTypeFromPersona,
} from '../meta-conversions/meta-conversions.constants';
import { MetaConversionsService } from '../meta-conversions/meta-conversions.service';
import type { MetaActionSource } from '../meta-conversions/meta-conversions.types';
import type { PersonaId } from '../users/persona.types';
import { isPersonaId } from '../users/persona.types';
import { Auth0Service, Auth0TokenResponse } from './auth0.service';
import { SessionStoreService } from './session-store.service';
import { requireRefreshToken } from './session-refresh.util';
import { ClientPlatform } from './platform.decorator';
import { BusinessProvisioningService } from './provisioning/business-provisioning.service';
import { ReferralProvisioningService } from './provisioning/referral-provisioning.service';
import type { ResolvedBusinessReferral } from '../business-referrals/business-referrals.service';
import { type OperatingHours } from '../common/operating-hours.util';
import { type CommissionPricingMode } from '../order-pricing/order-pricing.util';
import { normalizeSignupAddress } from './provisioning/signup-address.normalize';
import { UserProvisioningService } from './provisioning/user-provisioning.service';
import { CreditCampaignPublisher } from '../payment-programs/credit-campaign-publisher.service';
import {
  resolveSignupOtpChannel,
  type SignupOtpChannel,
} from './signup-channel.util';
import {
  buildAvailableOtpChannels,
  maskEmailForOtp,
  maskPhoneForOtp,
} from './otp-channel.util';
import { SiteEventsService } from '../site-events/site-events.service';
import {
  authSendFailReason,
  emitAuthSiteEvent,
  serverAuthViewer,
  signupAnalyticsId,
} from './auth-site-events.helper';
import { LockoutService } from './lockout.service';
import { buildIdentifierLockoutKey } from './auth-lockout.util';
import {
  buildOtpIdentifier,
  normalizeOtpDestination,
  OtpSendLimiterService,
} from './otp-send-limiter.service';

const ATTEMPT_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 120 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
const COMPLETION_TOKEN_TTL_MS = 15 * 60 * 1000;
/** #338: how long a finished signup flowId may be replayed (retry of the same finish). */
const FINISH_REPLAY_WINDOW_MS = 2 * 60 * 1000;
const SUPERSEDE_OPEN_ATTEMPTS = `
  mutation SupersedeSignupAttempts(
    $where: signup_attempts_bool_exp!
    $now: timestamptz!
  ) {
    update_signup_attempts(
      where: $where
      _set: { status: "expired", updated_at: $now }
    ) { affected_rows }
  }
`;

interface SignupStartPayload {
  preferred_language?: string;
  first_name: string;
  last_name: string;
  email?: string | null;
  phone_number?: string | null;
  user_type_id?: 'client' | 'agent' | 'business';
  personas?: PersonaId[];
  profile: {
    vehicle_type_id?: string;
    name?: string;
    main_interest?: 'sell_items' | 'rent_items' | 'both';
    agent_focus?: 'delivery' | 'commercial' | 'both';
    signup_activities?: string[];
  };
  country?: string;
  store_location?: {
    street: string;
    city: string;
    region: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
    is_restaurant?: boolean;
    commission_pricing_mode?: CommissionPricingMode;
    operating_hours?: OperatingHours;
    store_setup_completed?: boolean;
  };
  address?: {
    address_line_1: string;
    country: string;
    city: string;
    state: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
  };
  referral_agent_code?: string;
  /** Optional business website (business persona). Normalized to an absolute http(s) URL. */
  website?: string | null;
  verification_channel?: SignupOtpChannel;
  fbc?: string | null;
  fbp?: string | null;
  eventSourceUrl?: string;
  actionSource?: MetaActionSource;
  clientIpAddress?: string | null;
  clientUserAgent?: string | null;
}

export interface SignupCreatedUser {
  id: string;
  email: string | null;
  first_name: string;
  last_name: string;
  user_type_id: string;
  phone_number: string | null;
  email_verified: boolean;
}

export interface SignupLaunchPromoResult {
  status: string;
  ordersRemaining: number;
  businessLimit: number | null;
  zeroCommissionOrders: number | null;
  identificationWindowDays: number | null;
}

export interface SignupAttemptStartResult {
  attemptId: string;
  channel: SignupOtpChannel;
  expiresAt: string;
  codeExpiresAt: string;
  resendAvailableAt: string;
  availableChannels: SignupOtpChannel[];
  maskedEmail?: string;
  maskedPhone?: string;
}

interface SignupAttemptRow {
  id: string;
  channel: SignupOtpChannel;
  email: string | null;
  phone_number: string | null;
  payload: SignupStartPayload;
  status: 'pending' | 'otp_verified' | 'provisioning' | 'completed' | 'expired' | 'failed';
  verify_attempts: number;
  last_otp_sent_at: string;
  expires_at: string;
  completed_user_id: string | null;
  completion_result: SignupCompletionSnapshot | null;
}

interface SignupCompletionSnapshot {
  user: SignupCreatedUser;
  launchPromo: SignupLaunchPromoResult | null;
  tokens: Auth0TokenResponse;
  completedAt: string;
  sessionId?: string;
}

interface SignupAttemptContactFilter {
  email?: { _eq: string };
  phone_number?: { _eq: string };
}

interface SignupAttemptContactWhere {
  status: { _in: Array<'pending'> };
  _or: SignupAttemptContactFilter[];
}

interface Auth0IdTokenClaims {
  sub?: string;
  email?: string;
  phone_number?: string;
  email_verified?: boolean;
}

@Injectable()
export class SignupService {
  private readonly logger = new Logger(SignupService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly auth0Service: Auth0Service,
    private readonly sessionStore: SessionStoreService,
    private readonly addressesService: AddressesService,
    private readonly userProvisioning: UserProvisioningService,
    private readonly businessProvisioning: BusinessProvisioningService,
    private readonly referralProvisioning: ReferralProvisioningService,
    private readonly metaConversionsService: MetaConversionsService,
    private readonly otpSendLimiter: OtpSendLimiterService,
    private readonly lockout: LockoutService,
    @Optional() private readonly campaigns?: CreditCampaignPublisher,
    @Optional() private readonly siteEvents?: SiteEventsService,
    @Optional() private readonly agentContracts?: AgentContractsService,
    @Optional() private readonly posthog?: PostHogService
  ) {}

  normalizeEmail(email?: string | null): string {
    return String(email || '')
      .trim()
      .toLowerCase();
  }

  normalizePhone(phone?: string | null): string {
    return String(phone || '').trim();
  }

  async isEmailTaken(email: string): Promise<boolean> {
    return this.isContactTaken('email', this.normalizeEmail(email));
  }

  async isPhoneTaken(phoneNumber: string): Promise<boolean> {
    return this.isContactTaken(
      'phone_number',
      this.normalizePhone(phoneNumber)
    );
  }

  private async isContactTaken(
    field: 'email' | 'phone_number',
    value: string
  ): Promise<boolean> {
    if (!value) return false;
    const result = await this.hasuraSystemService.executeQuery<{
      users: Array<{ id: string }>;
    }>(
      `
      query ContactTaken($value: String!) {
        users(where: { ${field}: { _eq: $value } }, limit: 1) { id }
      }
    `,
      { value }
    );
    return (result.users?.length || 0) > 0;
  }

  /**
   * Auth flow v2: identifier-only attempt (payload {}) for unknown accounts.
   * Auth0 tokens after OTP live in completion_result until finish or expiry;
   * they are cleared on completion and when the attempt expires (see cleanup).
   */
  async startIdentifierOnlyOtp(
    email: string,
    phoneNumber: string,
    ip?: string,
    platform: ClientPlatform = 'web'
  ): Promise<SignupAttemptStartResult> {
    void this.cleanupExpiredAttempts();
    this.assertHasContact(email, phoneNumber);
    const channel: SignupOtpChannel = email ? 'email' : 'sms';
    const destination = this.signupDestination(
      channel,
      email || null,
      phoneNumber || null
    );
    const identifier = buildOtpIdentifier({ email, phone: phoneNumber });
    await this.assertIdentifierNotLockedOut(
      buildIdentifierLockoutKey({ email, phone: phoneNumber })
    );
    await this.otpSendLimiter.assertCanSend({
      destination,
      identifier,
      ip,
      isChannelSwitch: false,
    });
    const expiresAt = new Date(Date.now() + ATTEMPT_TTL_MS).toISOString();
    const attempt = await this.insertAttempt({
      channel,
      email: email || null,
      phone_number: phoneNumber || null,
      payload: this.emptyIdentifierPayload(),
      expires_at: expiresAt,
    });
    await this.sendSignupOtpWithTracking(attempt, platform, {
      is_resend: false,
      is_channel_switch: false,
    });
    const timing = await this.otpSendLimiter.recordSend({
      destination,
      identifier,
      ip,
      isChannelSwitch: false,
    });
    return this.toStartResult(attempt, timing);
  }

  private emptyIdentifierPayload(): SignupStartPayload {
    return {
      first_name: '',
      last_name: '',
      profile: {},
    };
  }

  async startSignup(
    payload: SignupStartPayload,
    platform: ClientPlatform = 'web'
  ): Promise<SignupAttemptStartResult> {
    void this.cleanupExpiredAttempts();
    const email = this.normalizeEmail(payload.email);
    const phoneNumber = this.normalizePhone(payload.phone_number);
    this.assertHasContact(email, phoneNumber);
    await this.assertContactsAvailable(email, phoneNumber);
    const personas = this.normalizeSignupPersonas(payload);
    this.assertStoreLocationCountry(payload);
    payload = this.withNormalizedWebsite(payload);
    const channel = this.resolveChannel(payload, email, phoneNumber);
    const destination = this.signupDestination(channel, email, phoneNumber);
    const identifier = buildOtpIdentifier({ email, phone: phoneNumber });
    await this.otpSendLimiter.assertCanSend({
      destination,
      identifier,
      ip: payload.clientIpAddress,
      isChannelSwitch: false,
    });
    const expiresAt = new Date(Date.now() + ATTEMPT_TTL_MS).toISOString();
    const attempt = await this.insertAttempt({
      channel,
      email: email || null,
      phone_number: phoneNumber || null,
      payload: { ...payload, email: email || null, phone_number: phoneNumber || null, personas },
      expires_at: expiresAt,
    });
    await this.sendSignupOtpWithTracking(attempt, platform, {
      is_resend: false,
      is_channel_switch: false,
    });
    const timing = await this.otpSendLimiter.recordSend({
      destination,
      identifier,
      ip: payload.clientIpAddress,
      isChannelSwitch: false,
    });
    return this.toStartResult(attempt, timing);
  }

  async resendSignupOtp(
    attemptId: string,
    preferredChannel?: SignupOtpChannel,
    platform: ClientPlatform = 'web',
    ip?: string
  ): Promise<SignupAttemptStartResult> {
    let attempt = await this.loadAttempt(attemptId);
    this.assertAttemptResendable(attempt);
    const switching =
      !!preferredChannel && preferredChannel !== attempt.channel;
    if (!switching && !this.otpSendLimiter.isEnforcementEnabled()) {
      this.assertResendCooldown(attempt);
    }
    const destination = this.signupDestination(
      switching ? preferredChannel! : attempt.channel,
      attempt.email,
      attempt.phone_number
    );
    const identifier = buildOtpIdentifier({
      email: attempt.email,
      phone: attempt.phone_number,
    });
    await this.otpSendLimiter.assertCanSend({
      destination,
      identifier,
      ip,
      isChannelSwitch: switching,
    });
    if (switching) {
      this.assertChannelAvailable(attempt, preferredChannel);
      const previousChannel = attempt.channel;
      attempt = await this.updateAttemptChannel(attempt.id, preferredChannel);
      try {
        await this.sendSignupOtpWithTracking(attempt, platform, {
          is_resend: true,
          is_channel_switch: true,
        });
      } catch (error: any) {
        await this.updateAttemptChannel(attempt.id, previousChannel);
        throw error;
      }
    } else {
      if (!this.otpSendLimiter.isEnforcementEnabled()) {
        try {
          this.assertResendCooldown(attempt);
        } catch (error: any) {
          emitAuthSiteEvent(
            this.siteEvents,
            'auth_code_send_failed',
            platform,
            {
              channel: attempt.channel,
              context: 'signup',
              fail_reason: authSendFailReason(error),
              is_resend: true,
              is_channel_switch: false,
            },
            serverAuthViewer(),
            attempt.id
          );
          throw error;
        }
      }
      await this.sendSignupOtpWithTracking(attempt, platform, {
        is_resend: true,
        is_channel_switch: false,
      });
    }
    const updated = await this.touchOtpSent(attempt.id);
    const timing = await this.otpSendLimiter.recordSend({
      destination,
      identifier,
      ip,
      isChannelSwitch: switching,
    });
    return this.toStartResult(updated, timing);
  }

  private signupDestination(
    channel: SignupOtpChannel,
    email: string | null,
    phoneNumber: string | null
  ): string {
    if (channel === 'email') {
      return normalizeOtpDestination(this.normalizeEmail(email || ''), 'email');
    }
    return normalizeOtpDestination(this.normalizePhone(phoneNumber || ''), 'phone');
  }

  private assertResendCooldown(attempt: SignupAttemptRow): void {
    const cooldownEnds = this.resendAvailableAt(attempt.last_otp_sent_at);
    if (Date.now() < cooldownEnds.getTime()) {
      throw new HttpException(
        {
          success: false,
          error: 'Please wait before requesting another code',
          resendAvailableAt: cooldownEnds.toISOString(),
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private assertChannelAvailable(
    attempt: SignupAttemptRow,
    channel: SignupOtpChannel
  ): void {
    const available = buildAvailableOtpChannels({
      email: attempt.email,
      phoneNumber: attempt.phone_number,
    });
    if (!available.includes(channel)) {
      throw new HttpException(
        {
          success: false,
          error:
            channel === 'sms'
              ? 'No phone number on this signup attempt for SMS OTP'
              : 'No email on this signup attempt for email OTP',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  async verifyOtpForAuthFlowV2(
    flowId: string,
    otp: string,
    platform: ClientPlatform = 'web'
  ): Promise<{ flowId: string }> {
    const code = String(otp || '').trim();
    if (!code) {
      throw new HttpException(
        { success: false, error: 'OTP is required' },
        HttpStatus.BAD_REQUEST
      );
    }
    const attempt = await this.loadAttempt(flowId);
    if (attempt.status === 'otp_verified') {
      return { flowId };
    }
    // #338: same identifier-keyed lockout (5 failures -> 15 min, same 429 body) as
    // known-account login, checked before the per-attempt cap so unknown identifiers
    // are indistinguishable from existing accounts and cannot restart to keep guessing.
    const lockoutKey = this.identifierLockoutKeyForAttempt(attempt);
    if (lockoutKey) await this.assertIdentifierNotLockedOut(lockoutKey);
    this.assertAttemptVerifiable(attempt);
    let tokens: Auth0TokenResponse;
    try {
      tokens = await this.verifyOtpAgainstAuth0(attempt, code);
    } catch (error: any) {
      await this.incrementVerifyAttempts(attempt);
      if (lockoutKey) await this.lockout.recordFailure(lockoutKey);
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_code_failed',
        platform,
        {
          channel: attempt.channel,
          context: 'signup',
          attempt_n: attempt.verify_attempts + 1,
        },
        serverAuthViewer(),
        attempt.id
      );
      throw error;
    }
    this.assertTokenMatchesAttempt(tokens, attempt);
    if (lockoutKey) await this.lockout.recordSuccess(lockoutKey);
    await this.markOtpVerified(attempt.id, tokens);
    emitAuthSiteEvent(
      this.siteEvents,
      'auth_code_verified',
      platform,
      {
        channel: attempt.channel,
        is_new_account: true,
        context: 'signup',
      },
      serverAuthViewer(),
      attempt.id
    );
    return { flowId };
  }

  async finishSignupAccount(
    input: SignupStartPayload & { flowId: string; accept_terms: boolean },
    platform: ClientPlatform,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{
    sessionId?: string;
    response: {
      success: boolean;
      verified: true;
      flowId: string;
      user: SignupCreatedUser;
      launchPromo: SignupLaunchPromoResult | null;
      access_token?: string;
      id_token?: string;
      refresh_token?: string;
      token_type?: string;
      expires_in?: number;
    };
  }> {
    if (!input.accept_terms) {
      throw new HttpException(
        { success: false, error: 'accept_terms must be true' },
        HttpStatus.BAD_REQUEST
      );
    }
    const attempt = await this.loadAttempt(input.flowId);
    if (attempt.status === 'completed' && attempt.completion_result?.user?.id) {
      // #338: a finished flowId is only replayable briefly (double-submit / network
      // retry of the same finish call). After that it is rejected instead of handing
      // the session out again to anyone holding the flowId.
      this.assertFinishReplayWindow(attempt.completion_result);
      return this.replayFinishedSignup(attempt, input.flowId, platform);
    }
    this.assertAttemptFinishable(attempt);
    const merged = this.mergeFinishPayload(attempt, input);
    await this.persistAttemptPayload(attempt.id, merged);
    const verified: SignupAttemptRow = {
      ...attempt,
      payload: merged,
      status: 'otp_verified',
    };
    const result = await this.provisionFromVerifiedAttempt(verified);
    const anonymousId = signupAnalyticsId(attempt.id);
    if (anonymousId) {
      this.posthog?.alias(result.user.id, anonymousId);
    }
    await this.stripInterimTokens(attempt.id);
    return this.issueFinishSession(
      input.flowId,
      result,
      platform,
      ipAddress,
      userAgent
    );
  }

  async verifySignupOtp(
    body: { attemptId: string; otp: string; preferred_language?: string },
    platform: ClientPlatform,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{
    sessionId?: string;
    response: {
      success: boolean;
      verified: true;
      attemptId: string;
      user: SignupCreatedUser;
      launchPromo: SignupLaunchPromoResult | null;
      access_token: string;
      id_token?: string;
      refresh_token?: string;
      token_type: string;
      expires_in: number;
    };
  }> {
    const otp = String(body.otp || '').trim();
    if (!otp) {
      throw new HttpException(
        { success: false, error: 'OTP is required' },
        HttpStatus.BAD_REQUEST
      );
    }
    const attempt = await this.loadAttempt(body.attemptId);
    if (attempt.status === 'completed' && attempt.completion_result) {
      const result = this.replayCompletion(attempt.completion_result);
      if (platform === 'web') {
        // SECURITY: Always reuse the session ID stored in completion_result
        // Do NOT mint a new session on replay - this would create multiple refresh token bindings
        if (!result.sessionId) {
          this.logger.warn(`Signup replay for attempt ${body.attemptId}: no sessionId in completion_result (pre-fix attempt)`);
          throw new HttpException(
            { 
              success: false, 
              error: 'Signup session expired. Please log in to continue.' 
            },
            HttpStatus.GONE
          );
        }
        
        // Verify the stored session still exists
        const existingSession = await this.sessionStore.getSession(result.sessionId);
        if (!existingSession) {
          this.logger.warn(`Signup replay for attempt ${body.attemptId}: stored session ${result.sessionId.slice(0, 8)}... no longer exists`);
          throw new HttpException(
            { 
              success: false, 
              error: 'Signup session expired. Please log in to continue.' 
            },
            HttpStatus.GONE
          );
        }
        
        return {
          sessionId: result.sessionId,
          response: {
            success: true,
            verified: true,
            attemptId: body.attemptId,
            user: result.user,
            launchPromo: result.launchPromo,
            access_token: result.tokens.access_token,
            id_token: result.tokens.id_token,
            token_type: result.tokens.token_type,
            expires_in: result.tokens.expires_in,
          },
        };
      }
      return {
        response: {
          success: true,
          verified: true,
          attemptId: body.attemptId,
          user: result.user,
          launchPromo: result.launchPromo,
          ...result.tokens,
        },
      };
    }
    this.assertAttemptVerifiable(attempt, platform);
    const verificationLanguage = firstSignupLanguage(
      body.preferred_language,
      attempt.payload.preferred_language
    );
    if (verificationLanguage) {
      attempt.payload = { ...attempt.payload, preferred_language: verificationLanguage };
    }
    if (attempt.status === 'otp_verified' || attempt.status === 'provisioning') {
      const result = await this.provisionFromVerifiedAttempt(attempt);
      if (platform === 'web') {
        const sessionId = this.sessionStore.generateSessionId();
        await this.sessionStore.createSession(sessionId, {
          userId: result.user.id,
          auth0RefreshToken: requireRefreshToken(result.tokens.refresh_token),
          auth0AccessToken: result.tokens.access_token,
          auth0IdToken: result.tokens.id_token,
          createdAt: Date.now(),
          lastRefreshedAt: Date.now(),
          userAgent,
          ipAddress,
        });
        
        // SECURITY: Store sessionId in completion_result so replays reuse the same session
        await this.updateCompletionSessionId(body.attemptId, sessionId);
        
        return {
          sessionId,
          response: {
            success: true,
            verified: true,
            attemptId: body.attemptId,
            user: result.user,
            launchPromo: result.launchPromo,
            access_token: result.tokens.access_token,
            id_token: result.tokens.id_token,
            token_type: result.tokens.token_type,
            expires_in: result.tokens.expires_in,
          },
        };
      }
      return {
        response: {
          success: true,
          verified: true,
          attemptId: body.attemptId,
          user: result.user,
          launchPromo: result.launchPromo,
          ...result.tokens,
        },
      };
    }
    let tokens: Auth0TokenResponse;
    try {
      tokens = await this.verifyOtpAgainstAuth0(attempt, otp);
    } catch (error: any) {
      await this.incrementVerifyAttempts(attempt);
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_code_failed',
        platform,
        {
          channel: attempt.channel,
          context: 'signup',
          attempt_n: attempt.verify_attempts + 1,
        },
        serverAuthViewer(),
        attempt.id
      );
      throw error;
    }
    this.assertTokenMatchesAttempt(tokens, attempt);
    await this.markOtpVerified(attempt.id, tokens);
    const verified: SignupAttemptRow = {
      ...attempt,
      status: 'otp_verified',
      completion_result: {
        user: {
          id: '',
          email: attempt.email,
          first_name: attempt.payload.first_name,
          last_name: attempt.payload.last_name,
          user_type_id: 'client',
          phone_number: attempt.phone_number,
          email_verified: false,
        },
        launchPromo: null,
        tokens,
        completedAt: new Date().toISOString(),
      },
    };
    const result = await this.provisionFromVerifiedAttempt(verified, tokens);
    emitAuthSiteEvent(
      this.siteEvents,
      'auth_code_verified',
      platform,
      {
        channel: attempt.channel,
        is_new_account: true,
        context: 'signup',
      },
      serverAuthViewer(result.user.id),
      attempt.id
    );

    if (platform === 'web') {
      const sessionId = this.sessionStore.generateSessionId();
      await this.sessionStore.createSession(sessionId, {
        userId: result.user.id,
        auth0RefreshToken: requireRefreshToken(result.tokens.refresh_token),
        auth0AccessToken: result.tokens.access_token,
        auth0IdToken: result.tokens.id_token,
        createdAt: Date.now(),
        lastRefreshedAt: Date.now(),
        userAgent,
        ipAddress,
      });
      
      // SECURITY: Store sessionId in completion_result so replays reuse the same session
      await this.updateCompletionSessionId(body.attemptId, sessionId);
      
      return {
        sessionId,
        response: {
          success: true,
          verified: true,
          attemptId: body.attemptId,
          user: result.user,
          launchPromo: result.launchPromo,
          access_token: result.tokens.access_token,
          id_token: result.tokens.id_token,
          token_type: result.tokens.token_type,
          expires_in: result.tokens.expires_in,
        },
      };
    }

    return {
      response: {
        success: true,
        verified: true,
        attemptId: body.attemptId,
        user: result.user,
        launchPromo: result.launchPromo,
        ...result.tokens,
      },
    };
  }

  /** @deprecated Pending-user contact updates are no longer supported. */
  async updateContact(): Promise<never> {
    throw new HttpException(
      {
        success: false,
        error:
          'Contact updates for pending signups are no longer supported. Restart signup with corrected details.',
      },
      HttpStatus.GONE
    );
  }

  /** @deprecated Completion is now part of verify-otp. */
  async completeSignup(): Promise<never> {
    throw new HttpException(
      {
        success: false,
        error: 'Use /auth/signup/verify-otp to complete signup',
      },
      HttpStatus.GONE
    );
  }

  private assertHasContact(email: string, phoneNumber: string): void {
    if (!email && !phoneNumber) {
      throw new HttpException(
        { success: false, error: 'Email or phone number is required' },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async assertContactsAvailable(
    email: string,
    phoneNumber: string
  ): Promise<void> {
    if (email && (await this.isEmailTaken(email))) {
      throw new HttpException(
        { success: false, error: 'Email is already taken' },
        HttpStatus.CONFLICT
      );
    }
    if (phoneNumber && (await this.isPhoneTaken(phoneNumber))) {
      throw new HttpException(
        { success: false, error: 'Phone number is already taken' },
        HttpStatus.CONFLICT
      );
    }
  }

  private assertStoreLocationCountry(payload: SignupStartPayload): void {
    if (
      payload.store_location &&
      !payload.country?.trim() &&
      !payload.address?.country?.trim()
    ) {
      throw new HttpException(
        {
          success: false,
          error: 'country is required when store_location is provided',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private resolveChannel(
    payload: SignupStartPayload,
    email: string,
    phoneNumber: string
  ): SignupOtpChannel {
    try {
      return resolveSignupOtpChannel({
        email,
        phoneNumber,
        country: payload.country || payload.address?.country,
        preferred: payload.verification_channel,
      });
    } catch {
      throw new HttpException(
        { success: false, error: 'Email or phone number is required' },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private toStartResult(
    attempt: SignupAttemptRow,
    timing?: { codeExpiresAt: string; resendAvailableAt: string }
  ): SignupAttemptStartResult {
    const fallbackResend = this.resendAvailableAt(
      attempt.last_otp_sent_at
    ).toISOString();
    return {
      attemptId: attempt.id,
      channel: attempt.channel,
      expiresAt: attempt.expires_at,
      codeExpiresAt: timing?.codeExpiresAt || fallbackResend,
      resendAvailableAt: timing?.resendAvailableAt || fallbackResend,
      availableChannels: buildAvailableOtpChannels({
        email: attempt.email,
        phoneNumber: attempt.phone_number,
      }),
      maskedEmail: maskEmailForOtp(attempt.email),
      maskedPhone: maskPhoneForOtp(attempt.phone_number),
    };
  }

  private resendAvailableAt(lastSentAt: string): Date {
    return new Date(new Date(lastSentAt).getTime() + RESEND_COOLDOWN_MS);
  }

  private async insertAttempt(input: {
    channel: SignupOtpChannel;
    email: string | null;
    phone_number: string | null;
    payload: SignupStartPayload;
    expires_at: string;
  }): Promise<SignupAttemptRow> {
    await this.expireOpenAttemptsForContact(input.email, input.phone_number);
    const result = await this.hasuraSystemService.executeMutation<{
      insert_signup_attempts_one: SignupAttemptRow;
    }>(
      `
      mutation InsertSignupAttempt(
        $channel: String!
        $email: String
        $phone_number: String
        $payload: jsonb!
        $expires_at: timestamptz!
      ) {
        insert_signup_attempts_one(object: {
          channel: $channel
          email: $email
          phone_number: $phone_number
          payload: $payload
          expires_at: $expires_at
          status: "pending"
        }) {
          id
          channel
          email
          phone_number
          payload
          status
          verify_attempts
          last_otp_sent_at
          expires_at
          completed_user_id
          completion_result
        }
      }
    `,
      input
    );
    return result.insert_signup_attempts_one;
  }

  private async expireOpenAttemptsForContact(
    email: string | null,
    phoneNumber: string | null
  ): Promise<void> {
    const where = this.openAttemptContactWhere(email, phoneNumber);
    if (!where) return;
    await this.hasuraSystemService.executeMutation(SUPERSEDE_OPEN_ATTEMPTS, {
      where,
      now: new Date().toISOString(),
    });
  }

  private openAttemptContactWhere(
    email: string | null,
    phoneNumber: string | null
  ): SignupAttemptContactWhere | null {
    const contacts: SignupAttemptContactFilter[] = [];
    if (email) contacts.push({ email: { _eq: email } });
    if (phoneNumber) contacts.push({ phone_number: { _eq: phoneNumber } });
    if (!contacts.length) return null;
    // Only supersede pending starts. Leaving otp_verified intact so a
    // later start-otp cannot invalidate a verified flow before finish.
    return { status: { _in: ['pending'] }, _or: contacts };
  }

  private async loadAttempt(attemptId: string): Promise<SignupAttemptRow> {
    const id = String(attemptId || '').trim();
    if (!id) {
      throw new HttpException(
        { success: false, error: 'attemptId is required' },
        HttpStatus.BAD_REQUEST
      );
    }
    const result = await this.hasuraSystemService.executeQuery<{
      signup_attempts_by_pk: SignupAttemptRow | null;
    }>(
      `
      query SignupAttempt($id: uuid!) {
        signup_attempts_by_pk(id: $id) {
          id
          channel
          email
          phone_number
          payload
          status
          verify_attempts
          last_otp_sent_at
          expires_at
          completed_user_id
          completion_result
        }
      }
    `,
      { id }
    );
    const attempt = result.signup_attempts_by_pk;
    if (!attempt) {
      throw new HttpException(
        { success: false, error: 'Signup attempt not found' },
        HttpStatus.NOT_FOUND
      );
    }
    return attempt;
  }

  private assertAttemptResendable(attempt: SignupAttemptRow): void {
    if (attempt.status === 'completed') {
      throw new HttpException(
        { success: false, error: 'Signup already completed' },
        HttpStatus.CONFLICT
      );
    }
    if (attempt.status === 'failed' || this.isExpired(attempt)) {
      throw new HttpException(
        {
          success: false,
          error: 'Signup attempt expired. Please start again.',
        },
        HttpStatus.GONE
      );
    }
  }

  private assertAttemptVerifiable(
    attempt: SignupAttemptRow,
    platform: ClientPlatform = 'web'
  ): void {
    if (attempt.status === 'failed' || attempt.status === 'expired') {
      throw new HttpException(
        {
          success: false,
          error: 'Signup attempt expired. Please start again.',
        },
        HttpStatus.GONE
      );
    }
    // OTP TTL only applies before Auth0 verification; post-OTP provision can retry.
    if (attempt.status === 'pending' && this.isExpired(attempt)) {
      throw new HttpException(
        {
          success: false,
          error: 'Signup attempt expired. Please start again.',
        },
        HttpStatus.GONE
      );
    }
    if (
      attempt.status === 'pending' &&
      attempt.verify_attempts >= MAX_VERIFY_ATTEMPTS
    ) {
      void this.markAttemptFailed(attempt.id);
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_locked',
        platform,
        { context: 'signup', attempts: MAX_VERIFY_ATTEMPTS },
        serverAuthViewer(),
        attempt.id
      );

      throw new HttpException(
        {
          success: false,
          error: 'Too many invalid codes. Please start signup again.',
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private identifierLockoutKeyForAttempt(attempt: SignupAttemptRow): string | null {
    if (!attempt.email && !attempt.phone_number) return null;
    return buildIdentifierLockoutKey({
      email: attempt.email,
      phone: attempt.phone_number,
    });
  }

  /** Same 429 body as LoginService.throwLockout so known and unknown identifiers match. */
  private async assertIdentifierNotLockedOut(lockoutKey: string): Promise<void> {
    if (!(await this.lockout.isLockedOut(lockoutKey))) return;
    const remainingMs = await this.lockout.getRemainingLockoutMs(lockoutKey);
    const remainingMin = Math.ceil(remainingMs / 60000);
    throw new HttpException(
      {
        success: false,
        error: `Too many failed attempts. Try again in ${remainingMin} minute(s).`,
      },
      HttpStatus.TOO_MANY_REQUESTS
    );
  }

  private assertFinishReplayWindow(snapshot: SignupCompletionSnapshot): void {
    const completedAtMs = new Date(snapshot.completedAt || 0).getTime();
    const age = Date.now() - completedAtMs;
    if (!Number.isFinite(completedAtMs) || age > FINISH_REPLAY_WINDOW_MS) {
      throw new HttpException(
        { success: false, error: 'Signup already completed. Please log in.' },
        HttpStatus.CONFLICT
      );
    }
  }

  private isExpired(attempt: SignupAttemptRow): boolean {
    return (
      attempt.status === 'expired' ||
      new Date(attempt.expires_at).getTime() <= Date.now()
    );
  }

  private assertAttemptFinishable(attempt: SignupAttemptRow): void {
    if (attempt.status !== 'otp_verified') {
      throw new HttpException(
        { success: false, error: 'Verify the code before finishing signup' },
        HttpStatus.CONFLICT
      );
    }
    if (this.isExpired(attempt)) {
      throw new HttpException(
        {
          success: false,
          error: 'Signup attempt expired. Please start again.',
        },
        HttpStatus.GONE
      );
    }
    if (!attempt.completion_result?.tokens?.access_token) {
      throw new HttpException(
        {
          success: false,
          error: 'Verification expired. Please start again.',
        },
        HttpStatus.GONE
      );
    }
  }

  /** Validates and normalizes the optional business website before the attempt is stored. */
  private withNormalizedWebsite(payload: SignupStartPayload): SignupStartPayload {
    if (payload.website === undefined) return payload;
    return { ...payload, website: normalizeBusinessWebsite(payload.website) };
  }

  /** Saves the optional website from signup on the new business. Never blocks account creation. */
  private async saveSignupWebsite(
    payload: SignupStartPayload,
    entities: Array<{ id: string; type: PersonaId }>
  ): Promise<void> {
    const business = entities.find((e) => e.type === 'business');
    if (!business || !payload.website) return;
    try {
      const website = normalizeBusinessWebsite(payload.website);
      if (!website) return;
      await this.hasuraSystemService.executeMutation(
        `
        mutation SaveSignupBusinessWebsite($id: uuid!, $website: String!) {
          update_businesses_by_pk(pk_columns: { id: $id }, _set: { website_url: $website }) {
            id
          }
        }
      `,
        { id: business.id, website }
      );
    } catch (error: unknown) {
      this.logger.warn(`Signup website not saved: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private mergeFinishPayload(
    attempt: SignupAttemptRow,
    input: SignupStartPayload
  ): SignupStartPayload {
    return {
      ...attempt.payload,
      ...input,
      email: attempt.email,
      phone_number: attempt.phone_number,
      preferred_language: firstSignupLanguage(
        input.preferred_language,
        attempt.payload.preferred_language
      ),
      profile: {
        ...(attempt.payload.profile || {}),
        ...(input.profile || {}),
      },
    };
  }

  private async persistAttemptPayload(
    attemptId: string,
    payload: SignupStartPayload
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation UpdateSignupAttemptPayload(
        $id: uuid!
        $payload: jsonb!
        $updatedAt: timestamptz!
      ) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: { payload: $payload, updated_at: $updatedAt }
        ) { id }
      }
    `,
      {
        id: attemptId,
        payload,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  private async stripInterimTokens(attemptId: string): Promise<void> {
    const attempt = await this.loadAttempt(attemptId);
    if (!attempt.completion_result) return;
    const cleared = { ...attempt.completion_result, tokens: null };
    await this.hasuraSystemService.executeMutation(
      `
      mutation ClearSignupInterimTokens(
        $id: uuid!
        $result: jsonb!
        $updatedAt: timestamptz!
      ) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: { completion_result: $result, updated_at: $updatedAt }
        ) { id }
      }
    `,
      {
        id: attemptId,
        result: cleared,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  private async issueFinishSession(
    flowId: string,
    result: {
      tokens: Auth0TokenResponse;
      user: SignupCreatedUser;
      launchPromo: SignupLaunchPromoResult | null;
    },
    platform: ClientPlatform,
    ipAddress?: string,
    userAgent?: string
  ) {
    const base = {
      success: true as const,
      verified: true as const,
      flowId,
      user: result.user,
      launchPromo: result.launchPromo,
    };
    if (platform === 'web') {
      const sessionId = this.sessionStore.generateSessionId();
      await this.sessionStore.createSession(sessionId, {
        userId: result.user.id,
        auth0RefreshToken: requireRefreshToken(result.tokens.refresh_token),
        auth0AccessToken: result.tokens.access_token,
        auth0IdToken: result.tokens.id_token,
        createdAt: Date.now(),
        lastRefreshedAt: Date.now(),
        userAgent,
        ipAddress,
      });
      await this.updateCompletionSessionId(flowId, sessionId);
      return {
        sessionId,
        response: {
          ...base,
          access_token: result.tokens.access_token,
          id_token: result.tokens.id_token,
          token_type: result.tokens.token_type,
          expires_in: result.tokens.expires_in,
        },
      };
    }
    return {
      response: {
        ...base,
        ...result.tokens,
      },
    };
  }

  private async replayFinishedSignup(
    attempt: SignupAttemptRow,
    flowId: string,
    platform: ClientPlatform
  ) {
    const snapshot = attempt.completion_result!;
    const user = snapshot.user;
    const launchPromo = snapshot.launchPromo;
    const base = {
      success: true as const,
      verified: true as const,
      flowId,
      user,
      launchPromo,
    };
    if (platform === 'web') {
      if (!snapshot.sessionId) {
        throw new HttpException(
          {
            success: false,
            error: 'Signup session expired. Please log in to continue.',
          },
          HttpStatus.GONE
        );
      }
      const existing = await this.sessionStore.getSession(snapshot.sessionId);
      if (!existing) {
        throw new HttpException(
          {
            success: false,
            error: 'Signup session expired. Please log in to continue.',
          },
          HttpStatus.GONE
        );
      }
      return {
        sessionId: snapshot.sessionId,
        response: {
          ...base,
          access_token: existing.auth0AccessToken || '',
          id_token: existing.auth0IdToken,
          token_type: 'Bearer',
          expires_in: 3600,
        },
      };
    }
    if (!snapshot.tokens?.access_token) {
      throw new HttpException(
        {
          success: false,
          error: 'Signup already completed. Please log in.',
        },
        HttpStatus.CONFLICT
      );
    }
    return {
      response: {
        ...base,
        ...snapshot.tokens,
      },
    };
  }

  private async sendOtpForAttempt(attempt: SignupAttemptRow): Promise<void> {
    if (attempt.channel === 'email') {
      const email = this.normalizeEmail(attempt.email);
      if (this.isTestUser(email, false)) return;
      await this.auth0Service.startEmailOtp(email);
      return;
    }
    const phone = this.normalizePhone(attempt.phone_number);
    if (this.isTestUser(phone, true)) return;
    await this.auth0Service.startSmsOtp(phone);
  }

  private async sendSignupOtpWithTracking(
    attempt: SignupAttemptRow,
    platform: ClientPlatform,
    flags: { is_resend: boolean; is_channel_switch: boolean }
  ): Promise<void> {
    try {
      await this.sendOtpForAttempt(attempt);
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_code_sent',
        platform,
        {
          channel: attempt.channel,
          context: 'signup',
          ...flags,
        },
        serverAuthViewer(),
        attempt.id
      );
    } catch (error: any) {
      emitAuthSiteEvent(
        this.siteEvents,
        'auth_code_send_failed',
        platform,
        {
          channel: attempt.channel,
          context: 'signup',
          fail_reason: authSendFailReason(error),
          ...flags,
        },
        serverAuthViewer(),
        attempt.id
      );
      throw error;
    }
  }

  private async touchOtpSent(attemptId: string): Promise<SignupAttemptRow> {
    const result = await this.hasuraSystemService.executeMutation<{
      update_signup_attempts_by_pk: SignupAttemptRow;
    }>(
      `
      mutation TouchSignupOtp($id: uuid!, $sentAt: timestamptz!) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: { last_otp_sent_at: $sentAt, updated_at: $sentAt }
        ) {
          id
          channel
          email
          phone_number
          payload
          status
          verify_attempts
          last_otp_sent_at
          expires_at
          completed_user_id
          completion_result
        }
      }
    `,
      { id: attemptId, sentAt: new Date().toISOString() }
    );
    return result.update_signup_attempts_by_pk;
  }

  private async updateAttemptChannel(
    attemptId: string,
    channel: SignupOtpChannel
  ): Promise<SignupAttemptRow> {
    const result = await this.hasuraSystemService.executeMutation<{
      update_signup_attempts_by_pk: SignupAttemptRow;
    }>(
      `
      mutation UpdateSignupAttemptChannel(
        $id: uuid!
        $channel: String!
        $updatedAt: timestamptz!
      ) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: { channel: $channel, updated_at: $updatedAt }
        ) {
          id
          channel
          email
          phone_number
          payload
          status
          verify_attempts
          last_otp_sent_at
          expires_at
          completed_user_id
          completion_result
        }
      }
    `,
      {
        id: attemptId,
        channel,
        updatedAt: new Date().toISOString(),
      }
    );
    return result.update_signup_attempts_by_pk;
  }

  private async incrementVerifyAttempts(
    attempt: SignupAttemptRow
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation IncSignupVerifyAttempts($id: uuid!, $n: Int!, $updatedAt: timestamptz!) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: { verify_attempts: $n, updated_at: $updatedAt }
        ) { id }
      }
    `,
      {
        id: attempt.id,
        n: attempt.verify_attempts + 1,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  private async markOtpVerified(
    attemptId: string,
    tokens: Auth0TokenResponse
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation MarkSignupOtpVerified(
        $id: uuid!
        $updatedAt: timestamptz!
        $result: jsonb!
      ) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: {
            status: "otp_verified"
            updated_at: $updatedAt
            completion_result: $result
          }
        ) { id }
      }
    `,
      {
        id: attemptId,
        updatedAt: new Date().toISOString(),
        result: {
          tokens,
          completedAt: new Date().toISOString(),
          pendingProvision: true,
        },
      }
    );
  }

  private async markAttemptFailed(attemptId: string): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `
        mutation FailSignupAttempt($id: uuid!, $updatedAt: timestamptz!) {
          update_signup_attempts_by_pk(
            pk_columns: { id: $id }
            _set: { status: "failed", updated_at: $updatedAt, payload: {}, email: null, phone_number: null }
          ) { id }
        }
      `,
        { id: attemptId, updatedAt: new Date().toISOString() }
      );
    } catch (error: any) {
      this.logger.warn(`Failed to mark signup attempt failed: ${error?.message}`);
    }
  }

  private async verifyOtpAgainstAuth0(
    attempt: SignupAttemptRow,
    otp: string
  ): Promise<Auth0TokenResponse> {
    if (attempt.channel === 'email') {
      const email = this.normalizeEmail(attempt.email);
      if (this.isTestUser(email, false)) {
        return this.auth0Service.verifyTestUserEmail(email, otp);
      }
      return this.auth0Service.verifyEmailOtp(email, otp);
    }
    const phone = this.normalizePhone(attempt.phone_number);
    if (this.isTestUser(phone, true)) {
      return this.auth0Service.verifyTestUserPhone(phone, otp);
    }
    return this.auth0Service.verifySmsOtp(phone, otp);
  }

  private assertTokenMatchesAttempt(
    tokens: Auth0TokenResponse,
    attempt: SignupAttemptRow
  ): void {
    if (!tokens?.access_token) {
      throw new HttpException(
        { success: false, error: 'Auth0 did not return an access token' },
        HttpStatus.BAD_GATEWAY
      );
    }
    if (!tokens.id_token) return;
    const claims = jwt.decode(tokens.id_token) as Auth0IdTokenClaims | null;
    if (!claims?.sub) {
      throw new HttpException(
        { success: false, error: 'Invalid id_token returned by Auth0' },
        HttpStatus.BAD_GATEWAY
      );
    }
    if (attempt.channel === 'email') {
      const claimed = this.normalizeEmail(claims.email);
      const expected = this.normalizeEmail(attempt.email);
      if (claimed && expected && claimed !== expected) {
        throw new HttpException(
          { success: false, error: 'Verified identity does not match signup' },
          HttpStatus.CONFLICT
        );
      }
      return;
    }
    const claimedPhone = this.normalizePhone(claims.phone_number);
    const expectedPhone = this.normalizePhone(attempt.phone_number);
    if (claimedPhone && expectedPhone && claimedPhone !== expectedPhone) {
      throw new HttpException(
        { success: false, error: 'Verified identity does not match signup' },
        HttpStatus.CONFLICT
      );
    }
  }

  private replayCompletion(snapshot: SignupCompletionSnapshot): {
    tokens: Auth0TokenResponse;
    user: SignupCreatedUser;
    launchPromo: SignupLaunchPromoResult | null;
    sessionId?: string;
  } {
    const age = Date.now() - new Date(snapshot.completedAt).getTime();
    if (age > COMPLETION_TOKEN_TTL_MS) {
      throw new HttpException(
        {
          success: false,
          error: 'Signup already completed. Please log in.',
        },
        HttpStatus.CONFLICT
      );
    }
    if (!snapshot.user?.id) {
      throw new HttpException(
        {
          success: false,
          error: 'Signup already completed. Please log in.',
        },
        HttpStatus.CONFLICT
      );
    }
    if (!snapshot.tokens?.access_token) {
      return {
        tokens: {
          access_token: '',
          token_type: 'Bearer',
          expires_in: 0,
        },
        user: snapshot.user,
        launchPromo: snapshot.launchPromo,
        sessionId: snapshot.sessionId,
      };
    }
    return {
      tokens: snapshot.tokens,
      user: snapshot.user,
      launchPromo: snapshot.launchPromo,
      sessionId: snapshot.sessionId,
    };
  }

  private async provisionFromVerifiedAttempt(
    attempt: SignupAttemptRow,
    tokens?: Auth0TokenResponse
  ): Promise<{
    tokens: Auth0TokenResponse;
    user: SignupCreatedUser;
    launchPromo: SignupLaunchPromoResult | null;
  }> {
    if (attempt.status === 'completed' && attempt.completion_result?.user?.id) {
      return this.replayCompletion(attempt.completion_result);
    }
    const authTokens = tokens || attempt.completion_result?.tokens;
    if (!authTokens?.access_token) {
      throw new HttpException(
        {
          success: false,
          error:
            'Verification succeeded earlier but provisioning is incomplete. Please retry.',
        },
        HttpStatus.CONFLICT
      );
    }
    const claimed = await this.claimAttemptForProvisioning(attempt.id);
    if (!claimed) {
      const latest = await this.loadAttempt(attempt.id);
      if (latest.status === 'completed' && latest.completion_result?.user?.id) {
        return this.replayCompletion(latest.completion_result);
      }
      const staleClaimed = await this.claimStaleProvisioningAttempt(attempt.id);
      if (!staleClaimed) {
        throw new HttpException(
          {
            success: false,
            error: 'Signup is already being completed. Please retry shortly.',
          },
          HttpStatus.CONFLICT
        );
      }
    }
    try {
      return await this.finishProvisioning(attempt, authTokens);
    } catch (error: any) {
      await this.releaseProvisioningClaim(attempt.id, authTokens);
      throw error;
    }
  }

  private async finishProvisioning(
    attempt: SignupAttemptRow,
    authTokens: Auth0TokenResponse
  ): Promise<{
    tokens: Auth0TokenResponse;
    user: SignupCreatedUser;
    launchPromo: SignupLaunchPromoResult | null;
  }> {
    const payload = attempt.payload;
    const email = this.normalizeEmail(payload.email || attempt.email);
    const phoneNumber = this.normalizePhone(
      payload.phone_number || attempt.phone_number
    );
    const existing = await this.findExistingUserByContacts(email, phoneNumber);
    const provisioned = existing
      ? await this.createVerifiedUser({
          payload,
          personas: this.normalizeSignupPersonas(payload),
          email,
          phoneNumber,
          channel: attempt.channel,
          resumeUserId: existing.id,
        })
      : await this.createFreshProvisionedUser(
          attempt,
          email,
          phoneNumber,
          payload
        );

    // Set Auth0 app_metadata with user UUID and refresh tokens for proper JWT claims
    let finalTokens = authTokens;
    if (authTokens.id_token && authTokens.refresh_token) {
      const idClaims = jwt.decode(authTokens.id_token) as Auth0IdTokenClaims | null;
      if (!idClaims?.sub) {
        // Missing sub means we can't set metadata, tokens will lack UUID claims
        this.logger.error(
          `No Auth0 sub in id_token for user ${provisioned.user.id} - cannot set metadata`
        );
        throw new HttpException(
          {
            success: false,
            error: 'Account created but authentication setup failed. Please contact support.',
          },
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
      
      try {
        // Derive roles from payload.personas (preferred) or user_type_id (fallback)
        const personas = this.normalizeSignupPersonas(payload);
        const defaultRole = this.deriveDefaultRole(personas, provisioned.user.user_type_id);
        const allowedRoles = this.deriveAllowedRoles(personas);

        await this.auth0Service.setRendasuaUserMetadata({
          auth0Sub: idClaims.sub,
          userId: provisioned.user.id,
          defaultRole,
          allowedRoles,
        });

        // Refresh tokens to get JWT with proper x-hasura-user-id claims
        // Auth0 refresh typically omits refresh_token in response - preserve original
        const refreshed = await this.auth0Service.refreshTokensForNewUser(
          authTokens.refresh_token
        );
        finalTokens = {
          ...authTokens,
          ...refreshed,
          refresh_token: refreshed.refresh_token ?? authTokens.refresh_token,
        };
        this.logger.log(
          `Refreshed tokens for new user ${provisioned.user.id} with Auth0 metadata`
        );
      } catch (error: any) {
        this.logger.error(
          `Failed to set Auth0 metadata or refresh tokens for user ${provisioned.user.id}: ${error?.message}`,
          error?.stack
        );
        // NOTE: Metadata/refresh failure leaves orphaned DB user - acceptable trade-off
        // User can contact support to fix. Alternative would be complex rollback saga.
        throw new HttpException(
          {
            success: false,
            error: 'Account created but authentication setup failed. Please contact support.',
          },
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
    }

    const snapshot: SignupCompletionSnapshot = {
      user: provisioned.user,
      launchPromo: provisioned.launchPromo,
      tokens: finalTokens,
      completedAt: new Date().toISOString(),
      sessionId: undefined, // Will be set in verifySignupOtp for web clients
    };
    await this.markAttemptCompleted(attempt.id, provisioned.user.id, snapshot);
    return {
      tokens: finalTokens,
      user: provisioned.user,
      launchPromo: provisioned.launchPromo,
    };
  }

  private deriveDefaultRole(personas: PersonaId[], userTypeId: string): string {
    // Prefer personas array, fall back to user_type_id
    if (personas.length === 1) {
      return personas[0];
    }
    // Multiple personas: use user_type_id as tie-breaker
    if (userTypeId === 'client' && personas.includes('client')) return 'client';
    if (userTypeId === 'agent' && personas.includes('agent')) return 'agent';
    if (userTypeId === 'business' && personas.includes('business')) return 'business';
    // Fallback: first persona or 'user'
    return personas[0] || 'user';
  }

  private deriveAllowedRoles(personas: PersonaId[]): string[] {
    const roles: string[] = ['user'];
    for (const persona of personas) {
      if (!roles.includes(persona)) {
        roles.push(persona);
      }
    }
    return roles;
  }

  private async createFreshProvisionedUser(
    attempt: SignupAttemptRow,
    email: string,
    phoneNumber: string,
    payload: SignupStartPayload
  ): Promise<{
    user: SignupCreatedUser;
    launchPromo: SignupLaunchPromoResult | null;
  }> {
    await this.assertContactsAvailable(email, phoneNumber);
    return this.createVerifiedUser({
      payload,
      personas: this.normalizeSignupPersonas(payload),
      email,
      phoneNumber,
      channel: attempt.channel,
    });
  }

  private async findExistingUserByContacts(
    email: string,
    phoneNumber: string
  ): Promise<SignupCreatedUser | null> {
    if (email) {
      const byEmail = await this.loadUserByContact('email', email);
      if (byEmail) return byEmail;
    }
    if (phoneNumber) {
      return this.loadUserByContact('phone_number', phoneNumber);
    }
    return null;
  }

  private async loadUserByContact(
    field: 'email' | 'phone_number',
    value: string
  ): Promise<SignupCreatedUser | null> {
    const result = await this.hasuraSystemService.executeQuery<{
      users: SignupCreatedUser[];
    }>(
      `
      query LoadSignupUserByContact($value: String!) {
        users(where: { ${field}: { _eq: $value } }, limit: 1) {
          id
          email
          first_name
          last_name
          user_type_id
          phone_number
          email_verified
        }
      }
    `,
      { value }
    );
    return result.users?.[0] || null;
  }

  /**
   * Atomically claim an attempt for provisioning so concurrent verify calls
   * cannot create duplicate users.
   */
  private async claimAttemptForProvisioning(attemptId: string): Promise<boolean> {
    const result = await this.hasuraSystemService.executeMutation<{
      update_signup_attempts: { affected_rows: number };
    }>(
      `
      mutation ClaimSignupAttempt($id: uuid!, $updatedAt: timestamptz!) {
        update_signup_attempts(
          where: {
            id: { _eq: $id }
            status: { _in: ["pending", "otp_verified"] }
            completed_user_id: { _is_null: true }
          }
          _set: { status: "provisioning", updated_at: $updatedAt }
        ) {
          affected_rows
        }
      }
    `,
      { id: attemptId, updatedAt: new Date().toISOString() }
    );
    return (result.update_signup_attempts?.affected_rows || 0) === 1;
  }

  /** Reclaim attempts stuck in provisioning after a crashed worker (2+ minutes). */
  private async claimStaleProvisioningAttempt(
    attemptId: string
  ): Promise<boolean> {
    const staleBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const result = await this.hasuraSystemService.executeMutation<{
      update_signup_attempts: { affected_rows: number };
    }>(
      `
      mutation ClaimStaleSignupProvision(
        $id: uuid!
        $updatedAt: timestamptz!
        $staleBefore: timestamptz!
      ) {
        update_signup_attempts(
          where: {
            id: { _eq: $id }
            status: { _eq: "provisioning" }
            completed_user_id: { _is_null: true }
            updated_at: { _lt: $staleBefore }
          }
          _set: { status: "provisioning", updated_at: $updatedAt }
        ) {
          affected_rows
        }
      }
    `,
      {
        id: attemptId,
        updatedAt: new Date().toISOString(),
        staleBefore,
      }
    );
    return (result.update_signup_attempts?.affected_rows || 0) === 1;
  }

  private async releaseProvisioningClaim(
    attemptId: string,
    tokens: Auth0TokenResponse
  ): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `
        mutation ReleaseSignupProvisionClaim(
          $id: uuid!
          $updatedAt: timestamptz!
          $result: jsonb!
        ) {
          update_signup_attempts(
            where: {
              id: { _eq: $id }
              status: { _eq: "provisioning" }
              completed_user_id: { _is_null: true }
            }
            _set: {
              status: "otp_verified"
              updated_at: $updatedAt
              completion_result: $result
            }
          ) {
            affected_rows
          }
        }
      `,
        {
          id: attemptId,
          updatedAt: new Date().toISOString(),
          result: {
            tokens,
            completedAt: new Date().toISOString(),
            pendingProvision: true,
          },
        }
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to release signup provisioning claim: ${error?.message}`
      );
    }
  }

  private async publishSignupCampaign(
    userId: string,
    personas: PersonaId[],
    country: string | undefined,
    referral: ResolvedBusinessReferral | null
  ): Promise<void> {
    const market = country?.trim().toUpperCase();
    if (!this.campaigns || !market) return;
    try {
      await this.campaigns.publishSignup({
        userId,
        personas,
        country: market,
        referrerUserId: this.referralProvisioning.referrerUserId(referral),
      });
    } catch (error: any) {
      this.logger.warn(`Signup campaign failed: ${error?.message ?? error}`);
    }
  }

  private async createVerifiedUser(input: {
    payload: SignupStartPayload;
    personas: PersonaId[];
    email: string;
    phoneNumber: string;
    channel: SignupOtpChannel;
    resumeUserId?: string;
  }): Promise<{
    user: SignupCreatedUser;
    launchPromo: SignupLaunchPromoResult | null;
  }> {
    const { payload, personas, email, phoneNumber, channel } = input;
    const normalizedAddress = normalizeSignupAddress({
      country: payload.country,
      store_location: payload.store_location,
      address: payload.address,
    });
    const signupReferral =
      await this.referralProvisioning.resolveSignupReferral(
        personas,
        payload.referral_agent_code
      );
    const businessReferralFields =
      this.referralProvisioning.getBusinessInsertReferralFields(signupReferral);
    const agentReferralFields =
      this.referralProvisioning.getAgentInsertReferralFields(signupReferral);
    const businessName =
      payload.profile?.name !== undefined
        ? payload.profile.name.trim()
        : `${payload.first_name}'s Business`;
    const nestStoreAddress =
      personas.includes('business') &&
      normalizedAddress &&
      !normalizedAddress.countryOnly
        ? normalizedAddress
        : undefined;
    const { user, entities, businessLocation } = input.resumeUserId
      ? await this.loadProvisionedUserContext(input.resumeUserId)
      : await this.userProvisioning.createPendingUser({
          email: email || null,
          first_name: payload.first_name,
          last_name: payload.last_name,
          phone_number: phoneNumber || null,
          email_verified: channel === 'email',
          country: normalizedAddress?.country ?? null,
          preferred_language: normalizeSignupLanguage(payload.preferred_language),
          personas,
          vehicle_type_id: payload.profile?.vehicle_type_id,
          agent_focus: payload.profile?.agent_focus,
          business_name: businessName,
          main_interest:
            payload.profile?.main_interest ??
            (normalizeBusinessActivities(payload.profile?.signup_activities)
              ? mainInterestFromActivities(
                  normalizeBusinessActivities(
                    payload.profile?.signup_activities
                  ) as BusinessActivity[]
                )
              : 'sell_items'),
          main_interest_confirmed:
            isBusinessMainInterest(payload.profile?.main_interest) ||
            !!normalizeBusinessActivities(payload.profile?.signup_activities),
          ...businessReferralFields,
          ...agentReferralFields,
          ...this.referralProvisioning.clientInsertFields(
            personas.includes('client') ? signupReferral : null
          ),
          storeAddress: nestStoreAddress,
        });
    await this.markPhoneVerifiedIfNeeded(user.id, channel === 'sms');
    if (normalizedAddress && !input.resumeUserId) {
      await this.seedLegacyAddresses(
        user.id,
        entities,
        normalizedAddress,
        Boolean(businessLocation)
      );
    }
    const { launchPromo } = await this.businessProvisioning.runPostCommitEffects({
      userId: user.id,
      entities,
      businessLocation,
      storeAddress: nestStoreAddress ?? normalizedAddress,
      phoneNumber: phoneNumber || payload.phone_number,
      businessName,
      countryCode: normalizedAddress?.country,
    });
    await this.referralProvisioning.runPostCommitEffects({
      entities,
      referral: signupReferral,
      referralAgentCode: payload.referral_agent_code,
      country: normalizedAddress?.country,
      businessName,
      ownerName: `${payload.first_name} ${payload.last_name}`.trim(),
    });
    await this.publishSignupCampaign(user.id, personas, normalizedAddress?.country, signupReferral);
    await this.saveSignupWebsite(payload, entities);
    await saveBusinessSignupActivities(
      this.hasuraSystemService,
      entities.find((e) => e.type === 'business')?.id,
      normalizeBusinessActivities(payload.profile?.signup_activities),
      (message) =>
        this.logger.warn('signup activities not saved: ' + message)
    );
    await this.businessProvisioning.scheduleEnsureContractForUser(user.id);
    this.agentContracts?.scheduleForUser(user.id);
    this.emitCompleteRegistration(user, payload);
    try {
      const createdBusiness = entities.find((e) => e.type === 'business');
      if (createdBusiness) {
        this.posthog?.capture({
          distinctId: user.id,
          event: 'business_created',
          properties: {
            business_id: createdBusiness.id,
            country_code: normalizedAddress?.country ?? null,
            main_interest: payload.profile?.main_interest ?? 'sell_items',
            creation_source: 'signup',
            has_referral: Boolean(signupReferral),
          },
        });
      }
      if (signupReferral) {
        this.posthog?.capture({
          distinctId: user.id,
          event: 'referral_signup',
          properties: {
            referrer_user_id: signupReferral.userId,
            referrer_type: signupReferral.kind,
            personas,
            business_id: createdBusiness?.id ?? null,
            country_code: normalizedAddress?.country ?? null,
            attribution_source: 'signup',
          },
        });
      }
    } catch {
      this.logger.warn('PostHog signup analytics failed');
    }
    return {
      user: {
        ...user,
        email_verified: channel === 'email' ? true : user.email_verified,
      },
      launchPromo: launchPromo
        ? {
            status: launchPromo.status,
            ordersRemaining: launchPromo.ordersRemaining,
            businessLimit: launchPromo.businessLimit,
            zeroCommissionOrders: launchPromo.zeroCommissionOrders,
            identificationWindowDays: launchPromo.identificationWindowDays,
          }
        : null,
    };
  }

  private async loadProvisionedUserContext(userId: string): Promise<{
    user: SignupCreatedUser;
    entities: Array<{ id: string; type: PersonaId }>;
    businessLocation?: {
      id: string;
      addressId: string;
      country: string;
      city: string;
    };
  }> {
    const result = await this.hasuraSystemService.executeQuery<{
      users_by_pk: {
        id: string;
        email: string | null;
        first_name: string;
        last_name: string;
        user_type_id: string;
        phone_number: string | null;
        email_verified: boolean;
        client?: { id: string } | null;
        agent?: { id: string } | null;
        business?: {
          id: string;
          business_locations?: Array<{
            id: string;
            address_id: string;
            address?: { country: string; city: string };
          }>;
        } | null;
      } | null;
    }>(
      `
      query LoadProvisionedSignupUser($id: uuid!) {
        users_by_pk(id: $id) {
          id
          email
          first_name
          last_name
          user_type_id
          phone_number
          email_verified
          client { id }
          agent { id }
          business {
            id
            business_locations(limit: 1) {
              id
              address_id
              address { country city }
            }
          }
        }
      }
    `,
      { id: userId }
    );
    const row = result.users_by_pk;
    if (!row) {
      throw new HttpException(
        { success: false, error: 'Signup user not found for resume' },
        HttpStatus.CONFLICT
      );
    }
    const entities: Array<{ id: string; type: PersonaId }> = [];
    if (row.client?.id) entities.push({ id: row.client.id, type: 'client' });
    if (row.agent?.id) entities.push({ id: row.agent.id, type: 'agent' });
    if (row.business?.id) {
      entities.push({ id: row.business.id, type: 'business' });
    }
    const loc = row.business?.business_locations?.[0];
    return {
      user: {
        id: row.id,
        email: row.email,
        first_name: row.first_name,
        last_name: row.last_name,
        user_type_id: row.user_type_id,
        phone_number: row.phone_number,
        email_verified: row.email_verified,
      },
      entities,
      businessLocation: loc?.id
        ? {
            id: loc.id,
            addressId: loc.address_id,
            country: loc.address?.country ?? '',
            city: loc.address?.city ?? '',
          }
        : undefined,
    };
  }

  private async markPhoneVerifiedIfNeeded(
    userId: string,
    shouldVerify: boolean
  ): Promise<void> {
    if (!shouldVerify) return;
    await this.hasuraSystemService.executeMutation(
      `
      mutation MarkSignupPhoneVerified($id: uuid!) {
        update_users_by_pk(
          pk_columns: { id: $id }
          _set: { phone_number_verified: true }
        ) { id }
      }
    `,
      { id: userId }
    );
  }

  private async markAttemptCompleted(
    attemptId: string,
    userId: string,
    snapshot: SignupCompletionSnapshot
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation CompleteSignupAttempt(
        $id: uuid!
        $userId: uuid!
        $result: jsonb!
        $updatedAt: timestamptz!
      ) {
        update_signup_attempts_by_pk(
          pk_columns: { id: $id }
          _set: {
            status: "completed"
            completed_user_id: $userId
            completion_result: $result
            updated_at: $updatedAt
            payload: {}
            email: null
            phone_number: null
          }
        ) { id }
      }
    `,
      {
        id: attemptId,
        userId,
        result: snapshot,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  /**
   * Update the completion_result.sessionId after creating a web session.
   * This ensures replays reuse the same session instead of minting new ones.
   */
  private async updateCompletionSessionId(
    attemptId: string,
    sessionId: string
  ): Promise<void> {
    const attempt = await this.loadAttempt(attemptId);
    if (attempt.completion_result) {
      const updated = {
        ...attempt.completion_result,
        sessionId,
      };
      await this.hasuraSystemService.executeMutation(
        `
        mutation UpdateCompletionSessionId($id: uuid!, $result: jsonb!, $updatedAt: timestamptz!) {
          update_signup_attempts_by_pk(
            pk_columns: { id: $id }
            _set: {
              completion_result: $result
              updated_at: $updatedAt
            }
          ) { id }
        }
      `,
        {
          id: attemptId,
          result: updated,
          updatedAt: new Date().toISOString(),
        }
      );
    }
  }

  private emitCompleteRegistration(
    user: SignupCreatedUser,
    payload: SignupStartPayload
  ): void {
    void this.metaConversionsService.trackCompleteRegistrationSafe({
      eventId: metaRegistrationEventId(user.id),
      actionSource: payload.actionSource ?? 'website',
      userType: metaUserTypeFromPersona(user.user_type_id),
      externalId: user.id,
      email: user.email,
      phone: user.phone_number,
      firstName: user.first_name,
      lastName: user.last_name,
      clientIpAddress: payload.clientIpAddress,
      clientUserAgent: payload.clientUserAgent,
      fbc: payload.fbc,
      fbp: payload.fbp,
      eventSourceUrl: payload.eventSourceUrl,
    });
  }

  private async seedLegacyAddresses(
    userId: string,
    entities: Array<{ id: string; type: PersonaId }>,
    address: NonNullable<ReturnType<typeof normalizeSignupAddress>>,
    businessLocationAlreadyCreated = false
  ): Promise<void> {
    for (const entity of entities) {
      if (entity.type === 'business') {
        if (businessLocationAlreadyCreated) continue;
        if (address.countryOnly) continue;
      }
      await this.addressesService.createAddressForSignup(
        userId,
        entity.id,
        entity.type,
        {
          address_line_1: address.address_line_1,
          country: address.country,
          city: address.city,
          state: address.state,
          postal_code: address.postal_code,
          latitude: address.latitude,
          longitude: address.longitude,
        }
      );
    }
  }

  async purgeExpiredAttempts(): Promise<number> {
    return this.cleanupExpiredAttempts();
  }

  private async cleanupExpiredAttempts(): Promise<number> {
    try {
      const result = await this.hasuraSystemService.executeMutation<{
        update_signup_attempts: { affected_rows: number };
      }>(
        `
        mutation CleanupExpiredSignupAttempts($now: timestamptz!) {
          update_signup_attempts(
            where: {
              status: { _in: ["pending", "otp_verified"] }
              expires_at: { _lt: $now }
            }
            _set: {
              status: "expired"
              payload: {}
              email: null
              phone_number: null
              completion_result: null
              updated_at: $now
            }
          ) { affected_rows }
        }
      `,
        { now: new Date().toISOString() }
      );
      return result.update_signup_attempts?.affected_rows || 0;
    } catch (error: any) {
      this.logger.warn(`Signup attempt cleanup failed: ${error?.message}`);
      return 0;
    }
  }

  private isTestUser(identifier: string, isPhone: boolean): boolean {
    if (!this.auth0Service.isTestUsersEnabled()) return false;
    return isPhone
      ? this.auth0Service.isTestPhone(identifier)
      : this.auth0Service.isTestEmail(identifier);
  }

  private normalizeSignupPersonas(payload: SignupStartPayload): PersonaId[] {
    if (payload.personas?.length) {
      const unique = [...new Set(payload.personas)];
      if (!unique.every(isPersonaId)) {
        throw new HttpException(
          { success: false, error: 'Invalid personas' },
          HttpStatus.BAD_REQUEST
        );
      }
      return unique;
    }
    if (payload.user_type_id && isPersonaId(payload.user_type_id)) {
      return [payload.user_type_id];
    }
    throw new HttpException(
      { success: false, error: 'personas or user_type_id is required' },
      HttpStatus.BAD_REQUEST
    );
  }
}
