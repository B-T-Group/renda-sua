import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { validatePhoneNumber } from '../mobile-payments/phone-validation.util';
import { Auth0Service } from './auth0.service';
import { AuthFlowV2StoreService } from './auth-flow-v2-store.service';
import { LockoutService } from './lockout.service';
import { maskPhoneForOtp } from './otp-channel.util';
import {
  normalizeOtpDestination,
  OtpSendLimiterService,
} from './otp-send-limiter.service';

/** Redis key (via the auth flow v2 store) binding a pending add-phone code to one user + number. */
const PENDING_PREFIX = 'add-phone:';

type PhoneUserRow = {
  id: string;
  phone_number: string | null;
  phone_number_verified: boolean | null;
};

const GQL_USER = `
  query PhoneVerifyUser($id: uuid!) {
    users_by_pk(id: $id) { id phone_number phone_number_verified }
  }
`;

const GQL_PHONE_TAKEN = `
  query PhoneVerifyTaken($phone: String!, $excludeId: uuid!) {
    users(
      where: { _and: [{ phone_number: { _eq: $phone } }, { id: { _neq: $excludeId } }] }
      limit: 1
    ) { id }
  }
`;

const GQL_SAVE_PHONE = `
  mutation PhoneVerifySavePhone($id: uuid!, $phone: String!) {
    update_users_by_pk(
      pk_columns: { id: $id }
      _set: { phone_number: $phone }
    ) { id phone_number }
  }
`;

const GQL_MARK_VERIFIED = `
  mutation PhoneVerifyMark($id: uuid!, $phone: String!) {
    update_users(
      where: { id: { _eq: $id }, phone_number: { _eq: $phone } }
      _set: { phone_number_verified: true }
    ) { affected_rows }
  }
`;

export interface PhoneVerificationStartResult {
  success: true;
  alreadyVerified: boolean;
  maskedPhone: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
}

/**
 * Add-phone with proof of ownership: a code is texted to the number and the number is
 * only saved (as verified) once the code matches. Reuses the login OTP stack: Auth0
 * passwordless SMS, OtpSendLimiterService (cooldown + caps) and LockoutService
 * (5 wrong codes → 15 min lock).
 */
@Injectable()
export class PhoneVerificationService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly auth0: Auth0Service,
    private readonly lockout: LockoutService,
    private readonly sendLimiter: OtpSendLimiterService,
    private readonly pending: AuthFlowV2StoreService
  ) {}

  async start(
    userId: string,
    rawPhone: string | undefined,
    ip?: string
  ): Promise<PhoneVerificationStartResult> {
    const phone = this.parsePhone(rawPhone);
    const user = await this.loadUser(userId);
    if (this.isCurrentVerified(user, phone)) {
      return { success: true, alreadyVerified: true, maskedPhone: maskPhoneForOtp(phone) || '' };
    }
    this.assertNotLockedNumber(user, phone);
    await this.assertNotTaken(phone, userId);
    const keys = this.lockoutKeys(userId, phone);
    await this.assertNotLockedOut(keys);
    const limiterInput = {
      destination: normalizeOtpDestination(phone, 'phone'),
      identifier: `${PENDING_PREFIX}${userId}`,
      ip,
      isChannelSwitch: false,
    };
    await this.sendLimiter.assertCanSend(limiterInput);
    if (!this.isTestPhone(phone)) await this.auth0.startSmsOtp(phone);
    const timing = await this.sendLimiter.recordSend(limiterInput);
    await this.pending.save(`${PENDING_PREFIX}${userId}`, {
      userId,
      channel: 'sms',
      email: '',
      phone,
    });
    return {
      success: true,
      alreadyVerified: false,
      maskedPhone: maskPhoneForOtp(phone) || '',
      codeExpiresAt: timing.codeExpiresAt,
      resendAvailableAt: timing.resendAvailableAt,
    };
  }

  async confirm(userId: string, rawPhone: string | undefined, rawCode: string | undefined) {
    const phone = this.parsePhone(rawPhone);
    const code = String(rawCode || '').trim();
    if (!/^\d{4,8}$/.test(code)) {
      this.fail(HttpStatus.BAD_REQUEST, 'INVALID_CODE', 'Invalid or expired code');
    }
    const pendingKey = `${PENDING_PREFIX}${userId}`;
    const record = await this.pending.get(pendingKey);
    if (!record || record.userId !== userId || record.phone !== phone) {
      this.fail(HttpStatus.BAD_REQUEST, 'NO_PENDING_VERIFICATION', 'Request a new code first');
    }
    const keys = this.lockoutKeys(userId, phone);
    await this.assertNotLockedOut(keys);
    try {
      await this.verifyCode(phone, code);
    } catch {
      for (const key of keys) await this.lockout.recordFailure(key);
      await this.assertNotLockedOut(keys);
      this.fail(HttpStatus.BAD_REQUEST, 'INVALID_CODE', 'Invalid or expired code');
    }
    for (const key of keys) await this.lockout.recordSuccess(key);
    await this.pending.delete(pendingKey);
    const user = await this.loadUser(userId);
    this.assertNotLockedNumber(user, phone);
    await this.assertNotTaken(phone, userId);
    return { success: true, user: await this.saveVerifiedPhone(userId, phone) };
  }

  /**
   * Phone change and the verified flag are two updates. The DB trigger clears
   * phone_number_verified whenever phone_number changes, so a single update
   * that sets both would save the number and immediately un-verify it.
   */
  private async saveVerifiedPhone(userId: string, phone: string) {
    await this.hasura.executeMutation(GQL_SAVE_PHONE, { id: userId, phone });
    const marked = await this.hasura.executeMutation<{
      update_users: { affected_rows: number };
    }>(GQL_MARK_VERIFIED, { id: userId, phone });
    if (!marked.update_users?.affected_rows) {
      this.fail(HttpStatus.CONFLICT, 'PHONE_NOT_SAVED', 'Phone number could not be saved');
    }
    return this.loadUser(userId);
  }

  private parsePhone(raw: string | undefined): string {
    const phone = String(raw || '').trim();
    if (!phone || !validatePhoneNumber(phone).isValid) {
      this.fail(HttpStatus.BAD_REQUEST, 'PHONE_INVALID', 'Please enter a valid phone number');
    }
    return phone;
  }

  private async loadUser(userId: string): Promise<PhoneUserRow> {
    const result = await this.hasura.executeQuery<{ users_by_pk: PhoneUserRow | null }>(
      GQL_USER,
      { id: userId }
    );
    if (!result.users_by_pk) {
      this.fail(HttpStatus.UNAUTHORIZED, 'USER_NOT_FOUND', 'Unauthorized');
    }
    return result.users_by_pk;
  }

  private isCurrentVerified(user: PhoneUserRow, phone: string): boolean {
    return user.phone_number_verified === true && (user.phone_number || '').trim() === phone;
  }

  /** A verified number is a sign-in identifier; it is not swapped from this endpoint. */
  private assertNotLockedNumber(user: PhoneUserRow, phone: string): void {
    const current = (user.phone_number || '').trim();
    if (user.phone_number_verified === true && current && current !== phone) {
      this.fail(
        HttpStatus.BAD_REQUEST,
        'PHONE_LOCKED',
        'Phone number is verified and cannot be changed from profile settings.'
      );
    }
  }

  private async assertNotTaken(phone: string, userId: string): Promise<void> {
    const result = await this.hasura.executeQuery<{ users: Array<{ id: string }> }>(
      GQL_PHONE_TAKEN,
      { phone, excludeId: userId }
    );
    if (result.users?.length) {
      this.fail(HttpStatus.CONFLICT, 'PHONE_TAKEN', 'Phone number is already in use');
    }
  }

  private lockoutKeys(userId: string, phone: string): string[] {
    return [`user:${userId}`, normalizeOtpDestination(phone, 'phone')];
  }

  private async assertNotLockedOut(keys: string[]): Promise<void> {
    for (const key of keys) {
      if (!(await this.lockout.isLockedOut(key))) continue;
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
  }

  private isTestPhone(phone: string): boolean {
    return this.auth0.isTestUsersEnabled() && this.auth0.isTestPhone(phone);
  }

  private async verifyCode(phone: string, code: string): Promise<void> {
    if (this.isTestPhone(phone)) {
      await this.auth0.verifyTestUserPhone(phone, code);
      return;
    }
    await this.auth0.verifySmsOtp(phone, code);
  }

  private fail(status: HttpStatus, code: string, error: string): never {
    throw new HttpException({ success: false, code, error }, status);
  }
}
