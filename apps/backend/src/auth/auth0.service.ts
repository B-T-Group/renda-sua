import { Logger, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { ManagementClient } from 'auth0';
import { Auth0TestUsersConfig, Configuration } from '../config/configuration';
import {
  isProductionRuntime,
  isValidTestOtp,
  matchesTestEmail,
  matchesTestPhone,
} from './test-user-bypass.util';

export interface Auth0TokenResponse {
  access_token: string;
  id_token?: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
}

const PERSONA_ROLES: ReadonlySet<string> = new Set(['client', 'agent', 'business']);
const ROLE_SYNC_MIN_INTERVAL_MS = 10 * 60 * 1000;

@Injectable()
export class Auth0Service {
  private managementClient: ManagementClient | null = null;
  /** Auth0 sub -> last time we tried to sync that account's allowed roles. */
  private readonly roleSyncAttempts = new Map<string, number>();

  constructor(private readonly configService: ConfigService<Configuration>) {}

  private getManagementClient(): ManagementClient {
    if (this.managementClient) return this.managementClient;

    const auth0 = this.configService.get('auth0');

    this.managementClient = new ManagementClient({
      domain: auth0?.domain || '',
      clientId: auth0?.managementClientId,
      clientSecret: auth0?.managementClientSecret,
      audience: auth0?.audience,
    });

    return this.managementClient;
  }

  async resendVerificationEmail(userId: string): Promise<void> {
    const client = this.getManagementClient();
    await client.jobs.verifyEmail({ user_id: userId });
  }

  private getPasswordlessApp(): {
    domain: string;
    clientId: string;
    clientSecret?: string;
  } {
    const auth0 = this.configService.get('auth0');
    const domain = auth0?.domain;
    const clientId = auth0?.clientId || auth0?.managementClientId;
    const clientSecret = auth0?.clientSecret || auth0?.managementClientSecret;
    if (!domain || !clientId) {
      throw new Error('Auth0 passwordless configuration is missing');
    }
    return { domain, clientId, clientSecret };
  }

  private throwMappedAuth0Error(error: any, fallbackMessage: string): never {
    const status = Number(error?.response?.status);
    const body = this.mappedAuth0Body(error, fallbackMessage);
    if (status >= 400 && status < 500) {
      throw new HttpException(
        body,
        status === 429 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_REQUEST
      );
    }
    if (status >= 500) {
      throw new HttpException(body, HttpStatus.BAD_GATEWAY);
    }
    throw error;
  }

  private mappedAuth0Body(error: any, fallbackMessage: string) {
    const code = error?.response?.data?.error;
    if (typeof code !== 'string' || !code) {
      return { success: false, error: fallbackMessage };
    }
    return { success: false, error: fallbackMessage, code };
  }

  private async postPasswordlessStart(
    connection: 'email' | 'sms',
    recipient: { email: string } | { phone_number: string }
  ): Promise<void> {
    const { domain, clientId, clientSecret } = this.getPasswordlessApp();
    const body: Record<string, unknown> = {
      client_id: clientId,
      connection,
      send: 'code',
      ...recipient,
    };
    if (clientSecret) {
      body.client_secret = clientSecret;
    }
    try {
      await axios.post(`https://${domain}/passwordless/start`, body);
    } catch (error: any) {
      this.throwMappedAuth0Error(error, 'Unable to send login code');
    }
  }

  async startEmailOtp(email: string): Promise<void> {
    await this.postPasswordlessStart('email', { email });
  }

  async startSmsOtp(phoneNumber: string): Promise<void> {
    await this.postPasswordlessStart('sms', { phone_number: phoneNumber });
  }

  private async postPasswordlessToken(
    username: string,
    otp: string,
    realm: 'email' | 'sms',
    activePersona?: string
  ): Promise<Auth0TokenResponse> {
    const { domain, clientId, clientSecret } = this.getPasswordlessApp();
    if (!clientSecret) {
      throw new Error('Auth0 OTP verification configuration is missing');
    }
    const { data } = await axios.post(
      `https://${domain}/oauth/token`,
      this.passwordlessTokenBody(clientId, clientSecret, username, otp, realm, activePersona)
    );
    return data;
  }

  private passwordlessTokenBody(
    clientId: string,
    clientSecret: string,
    username: string,
    otp: string,
    realm: 'email' | 'sms',
    activePersona?: string
  ): Record<string, string> {
    const body: Record<string, string> = {
      grant_type: 'http://auth0.com/oauth/grant-type/passwordless/otp',
      client_id: clientId,
      client_secret: clientSecret,
      username,
      otp,
      realm,
      scope: 'openid profile email offline_access',
    };
    const audience = this.configService.get('auth0')?.audience;
    if (audience) body.audience = audience;
    if (activePersona) body.active_persona = activePersona;
    return body;
  }

  private async exchangePasswordlessOtp(
    username: string,
    otp: string,
    realm: 'email' | 'sms',
    activePersona?: string
  ): Promise<Auth0TokenResponse> {
    try {
      return await this.postPasswordlessToken(username, otp, realm, activePersona);
    } catch (error: any) {
      this.throwMappedAuth0Error(error, 'Invalid or expired code');
    }
  }

  async verifyEmailOtp(email: string, otp: string, activePersona?: string) {
    return this.exchangePasswordlessOtp(email, otp, 'email', activePersona);
  }

  async verifySmsOtp(phoneNumber: string, otp: string, activePersona?: string) {
    return this.exchangePasswordlessOtp(phoneNumber, otp, 'sms', activePersona);
  }

  async refreshAccessToken(
    refreshToken: string,
    options?: { activePersona?: string }
  ): Promise<Auth0TokenResponse> {
    const { domain, clientId, clientSecret } = this.getPasswordlessApp();
    if (!clientSecret) {
      throw new Error('Auth0 refresh token configuration is missing');
    }

    const body: Record<string, string> = {
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    };
    if (options?.activePersona) {
      body.active_persona = options.activePersona;
    }

    try {
      const { data } = await axios.post(`https://${domain}/oauth/token`, body);
      return data;
    } catch (error: any) {
      this.throwMappedAuth0Error(error, 'Failed to refresh access token');
    }
  }

  private getTestUsersConfig(): Auth0TestUsersConfig | undefined {
    return this.configService.get('auth0')?.testUsers;
  }

  /** Never true in production (NODE_ENV or DEPLOYMENT_ENV), re-checked at call time. */
  isTestUsersEnabled(): boolean {
    if (isProductionRuntime()) return false;
    return this.getTestUsersConfig()?.enabled === true;
  }

  /** Exact test domain or explicit email allowlist entry. */
  isTestEmail(email: string): boolean {
    const config = this.getTestUsersConfig();
    if (!config) return false;
    return matchesTestEmail(email, this.matchConfig(config));
  }

  /** Suffix match (default 0000) or explicit phone allowlist. */
  isTestPhone(phoneNumber: string): boolean {
    const config = this.getTestUsersConfig();
    if (!config) return false;
    return matchesTestPhone(phoneNumber, this.matchConfig(config));
  }

  private matchConfig(config: Auth0TestUsersConfig) {
    return {
      emailDomain: config.emailDomain || '',
      emailAllowlist: config.emailAllowlist ?? [],
      phoneAllowlist: config.phoneAllowlist ?? [],
      phoneSuffix: config.phoneSuffix || '',
    };
  }

  /**
   * Defence in depth for the bypass: the feature must be on (never in prod),
   * the identifier must match the narrow rules, and the code must be 0000.
   */
  private assertTestBypassAllowed(isTestIdentifier: boolean, otp: string): void {
    if (!this.isTestUsersEnabled() || !isTestIdentifier) {
      throw new HttpException(
        { success: false, error: 'Test user login is not available' },
        HttpStatus.FORBIDDEN
      );
    }
    if (!isValidTestOtp(otp)) {
      throw new HttpException(
        { success: false, error: 'Invalid or expired code' },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async ensureTestUser(
    connection: string,
    recipient: { email: string } | { phone_number: string }
  ): Promise<void> {
    const config = this.getTestUsersConfig();
    if (!config) {
      throw new Error('Auth0 test user configuration is missing');
    }
    const client = this.getManagementClient();
    const verified =
      'email' in recipient
        ? { email_verified: true }
        : { phone_verified: true };
    try {
      await client.users.create({
        connection,
        password: config.password,
        ...verified,
        ...recipient,
      });
    } catch (error: any) {
      const status = error?.statusCode || error?.response?.status;
      if (status === 400) {
        throw new HttpException(
          { success: false, error: error?.message || 'Invalid user data' },
          HttpStatus.BAD_REQUEST,
        );
      }
      if (status !== 409) {
        throw error;
      }
    }
  }

  private async passwordRealmLogin(
    connection: string,
    username: string,
    activePersona?: string
  ): Promise<Auth0TokenResponse> {
    const auth0 = this.configService.get('auth0');
    const config = this.getTestUsersConfig();
    const clientId = auth0?.clientId || auth0?.managementClientId;
    const clientSecret = auth0?.clientSecret || auth0?.managementClientSecret;
    if (!auth0?.domain || !clientId || !clientSecret || !config) {
      throw new Error('Auth0 test user configuration is missing');
    }
    const body: Record<string, string> = {
      grant_type: 'http://auth0.com/oauth/grant-type/password-realm',
      client_id: clientId,
      client_secret: clientSecret,
      username,
      password: config.password,
      realm: connection,
      scope: 'openid profile email offline_access',
    };
    if (auth0.audience) body.audience = auth0.audience;
    if (activePersona) body.active_persona = activePersona;
    const { data } = await axios.post(`https://${auth0.domain}/oauth/token`, body);
    return data;
  }

  async verifyTestUserEmail(
    email: string,
    otp: string,
    activePersona?: string
  ): Promise<Auth0TokenResponse> {
    this.assertTestBypassAllowed(this.isTestEmail(email), otp);
    const connection = this.getTestUsersConfig()?.emailConnection || '';
    const username = email.trim().toLowerCase();
    await this.ensureTestUser(connection, { email: username });
    return this.passwordRealmLogin(connection, username, activePersona);
  }

  async verifyTestUserPhone(
    phoneNumber: string,
    otp: string,
    activePersona?: string
  ): Promise<Auth0TokenResponse> {
    this.assertTestBypassAllowed(this.isTestPhone(phoneNumber), otp);
    const connection = this.getTestUsersConfig()?.phoneConnection || '';
    const username = phoneNumber.trim();
    await this.ensureTestUser(connection, { phone_number: username });
    return this.passwordRealmLogin(connection, username, activePersona);
  }

  async deleteAuth0User(sub: string): Promise<void> {
    if (!sub?.trim()) {
      throw new Error('Auth0 user id (sub) is required');
    }
    const client = this.getManagementClient();
    await client.users.delete({ id: sub });
  }

  /** Whether another Auth0 identity proves verification of the existing account's email. */
  async isExistingAccountEmailVerified(input: {
    email: string;
    userId: string;
    incomingAuth0UserId: string;
  }): Promise<boolean> {
    const client = this.getManagementClient();
    const { data } = await client.usersByEmail.getByEmail({
      email: input.email,
      fields: 'user_id,email,email_verified,app_metadata',
      include_fields: true,
    });
    const email = input.email.trim().toLowerCase();
    return (data || []).some((user) => {
      if (!user || user.user_id === input.incomingAuth0UserId) return false;
      if ((user.email || '').trim().toLowerCase() !== email) return false;
      if (user.email_verified !== true) return false;
      const meta = (user.app_metadata || {}) as Record<string, unknown>;
      return !meta.rendasua_user_id || meta.rendasua_user_id === input.userId;
    });
  }

  /**
   * Set Rendasua user metadata in Auth0 app_metadata for JWT claim generation.
   * Auth0 Action reads this to set x-hasura-user-id and persona claims.
   */
  async setRendasuaUserMetadata(input: {
    auth0Sub: string;
    userId: string;
    defaultRole?: string;
    allowedRoles?: string[];
  }): Promise<void> {
    const client = this.getManagementClient();
    await client.users.update(
      { id: input.auth0Sub },
      {
        app_metadata: {
          rendasua_user_id: input.userId,
          ...(input.defaultRole ? { rendasua_default_role: input.defaultRole } : {}),
          ...(input.allowedRoles ? { rendasua_allowed_roles: input.allowedRoles } : {}),
        },
      }
    );
  }

  /**
   * Make sure the Hasura allowed roles in Auth0 `app_metadata` cover the profiles
   * the user really has. Those roles are stamped at signup and (as the refresh
   * grant reads them) never updated afterwards, so an account that added a
   * business later keeps a token that cannot use the `business` role until it
   * logs in again.
   *
   * Security: additive and database-driven only.
   * - `personas` must come from the authenticated user's own profile rows in the
   *   database, never from request input.
   * - Roles are only ever added (existing roles, including any the tenant
   *   grants for other purposes, are kept) and only the three persona roles plus
   *   `user` can be added.
   * - Hasura row permissions for each role still filter by `X-Hasura-User-Id`.
   *
   * Returns the roles that were added (empty when nothing was needed or the
   * attempt was throttled). Attempts for one account are limited to one per
   * `ROLE_SYNC_MIN_INTERVAL_MS` unless `force` is set, so calling this from a
   * frequent endpoint stays cheap.
   */
  async ensureAllowedRolesForPersonas(input: {
    auth0Sub: string;
    personas: readonly string[];
    force?: boolean;
  }): Promise<string[]> {
    const sub = input.auth0Sub?.trim();
    if (!sub) return [];
    const wanted = Array.from(
      new Set(['user', ...input.personas.filter((p) => PERSONA_ROLES.has(p))])
    );
    const now = Date.now();
    const last = this.roleSyncAttempts.get(sub);
    if (!input.force && last !== undefined && now - last < ROLE_SYNC_MIN_INTERVAL_MS) {
      return [];
    }
    this.roleSyncAttempts.set(sub, now);
    if (this.roleSyncAttempts.size > 5000) {
      for (const [key, at] of this.roleSyncAttempts) {
        if (now - at >= ROLE_SYNC_MIN_INTERVAL_MS) this.roleSyncAttempts.delete(key);
      }
    }
    const client = this.getManagementClient();
    const { data } = await client.users.get({ id: sub });
    const metadata = (data?.app_metadata ?? {}) as Record<string, unknown>;
    const current = Array.isArray(metadata.rendasua_allowed_roles)
      ? (metadata.rendasua_allowed_roles as unknown[]).filter(
          (r): r is string => typeof r === 'string'
        )
      : [];
    const added = wanted.filter((role) => !current.includes(role));
    if (added.length === 0) return [];
    await client.users.update(
      { id: sub },
      { app_metadata: { rendasua_allowed_roles: [...current, ...added] } }
    );
    return added;
  }

  /**
   * Refresh access token using refresh_token.
   * Returns new tokens with updated JWT claims (after app_metadata was set).
   */
  async refreshTokensForNewUser(refreshToken: string): Promise<Auth0TokenResponse> {
    return this.refreshAccessToken(refreshToken);
  }

  /**
   * Exchange an Auth0 OAuth authorization code + PKCE verifier for tokens (Web Social).
   */
  async exchangeAuthorizationCode(input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<Auth0TokenResponse> {
    const auth0 = this.configService.get('auth0', { infer: true });
    if (!auth0?.domain || !auth0.clientId) {
      throw new HttpException(
        { success: false, error: 'Auth0 is not configured' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    const body: Record<string, string> = {
      grant_type: 'authorization_code',
      client_id: auth0.clientId,
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    };
    if (auth0.clientSecret) {
      body.client_secret = auth0.clientSecret;
    }
    const response = await fetch(`https://${auth0.domain}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, any>;
    if (!response.ok || !data.access_token) {
      Logger.warn(
        `Auth0 authorization_code exchange failed (${response.status}): ${data.error || 'unknown'}`
      );
      throw new HttpException(
        {
          success: false,
          code: 'SOCIAL_TOKEN_EXCHANGE_FAILED',
          error: data.error_description || data.error || 'Social sign-in failed',
        },
        HttpStatus.UNAUTHORIZED
      );
    }
    return data as Auth0TokenResponse;
  }

  private getNativeSocialApp(): { domain: string; clientId: string } {
    const auth0 = this.configService.get('auth0', { infer: true });
    if (!auth0?.domain) {
      throw new HttpException(
        { success: false, error: 'Auth0 is not configured' },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    const clientId = auth0.nativeClientId?.trim();
    if (!clientId) {
      Logger.error(
        'AUTH0_NATIVE_CLIENT_ID is missing; native social sign-in is unavailable',
        'Auth0Service'
      );
      throw new HttpException(
        {
          success: false,
          code: 'SOCIAL_NATIVE_CLIENT_NOT_CONFIGURED',
          error:
            'Native social sign-in is not configured: AUTH0_NATIVE_CLIENT_ID is missing',
        },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }
    return { domain: auth0.domain, clientId };
  }

  /**
   * Refresh tokens issued to the public Native application.
   * Auth0 binds refresh tokens to the client that requested them.
   */
  async refreshNativeSocialTokens(
    refreshToken: string,
    options?: { activePersona?: string }
  ): Promise<Auth0TokenResponse> {
    const { domain, clientId } = this.getNativeSocialApp();
    const body: Record<string, string> = {
      grant_type: 'refresh_token',
      client_id: clientId,
      refresh_token: refreshToken,
    };
    if (options?.activePersona) {
      body.active_persona = options.activePersona;
    }
    try {
      const { data } = await axios.post(`https://${domain}/oauth/token`, body);
      return data;
    } catch (error: any) {
      this.throwMappedAuth0Error(error, 'Failed to refresh access token');
    }
  }

  /**
   * Exchange a native Google ID token or Apple authorization code with Auth0
   * Token Exchange for Native Social (RFC 8693).
   */
  async exchangeNativeSocialToken(input: {
    provider: 'google' | 'apple';
    subjectToken: string;
    userProfile?: string;
  }): Promise<Auth0TokenResponse> {
    const { domain, clientId } = this.getNativeSocialApp();
    const auth0 = this.configService.get('auth0', { infer: true })!;
    const subjectTokenType =
      input.provider === 'google'
        ? 'http://auth0.com/oauth/token-type/google-id-token'
        : 'http://auth0.com/oauth/token-type/apple-authz-code';
    const body: Record<string, string> = {
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      client_id: clientId,
      subject_token: input.subjectToken,
      subject_token_type: subjectTokenType,
      scope: 'openid profile email offline_access',
      audience: auth0.audience,
    };
    if (input.userProfile) {
      body.user_profile = input.userProfile;
    }
    const response = await fetch(`https://${domain}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, any>;
    if (!response.ok || !data.access_token) {
      const detail =
        typeof data.error_description === 'string'
          ? data.error_description.replace(/[\r\n\t]+/g, ' ').slice(0, 200)
          : '';
      Logger.warn(
        `Auth0 native social exchange failed (${input.provider}, ${response.status}): ${data.error || 'unknown'}` +
          (detail ? ' - ' + detail : '')
      );
      if (input.provider === 'google' && /nonce required/i.test(detail)) {
        throw new HttpException(
          {
            success: false,
            code: 'SOCIAL_GOOGLE_NONCE_REQUIRED',
            error:
              'Google sign-in failed. Please update the app or try another sign-in method.',
          },
          HttpStatus.UNAUTHORIZED
        );
      }
      throw new HttpException(
        {
          success: false,
          code: 'SOCIAL_TOKEN_EXCHANGE_FAILED',
          error: data.error_description || data.error || 'Social sign-in failed',
        },
        HttpStatus.UNAUTHORIZED
      );
    }
    return data as Auth0TokenResponse;
  }

  /**
   * Decodes claims from an ID token just returned directly by Auth0 over TLS.
   */
  decodeIdTokenClaims(idToken?: string): {
    sub: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    given_name?: string;
    family_name?: string;
    is_private_email?: boolean | string;
    aud?: string | string[];
    azp?: string;
  } | null {
    if (!idToken) return null;
    const parts = idToken.split('.');
    if (parts.length < 2) return null;
    try {
      const json = Buffer.from(parts[1], 'base64url').toString('utf8');
      return JSON.parse(json);
    } catch {
      return null;
    }
  }
}
