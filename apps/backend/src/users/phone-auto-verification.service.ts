import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { sameInternationalPhone } from './phone-match.util';

export interface SuccessfulMobileMoneyPayment {
  id: string;
  status?: string | null;
  provider?: string | null;
  transaction_type?: string | null;
  account_id?: string | null;
  customer_phone?: string | null;
}

/**
 * Marks users.phone_number_verified when the phone is proven another way
 * (Samuel, 2026-12-30): a successful Mobile Money payment from that number,
 * or a successful SMS OTP to it. Never throws into the calling flow.
 */
@Injectable()
export class PhoneAutoVerificationService {
  private readonly logger = new Logger(PhoneAutoVerificationService.name);

  constructor(private readonly hasura: HasuraSystemService) {}

  async markVerifiedFromMobileMoneyPayment(
    tx: SuccessfulMobileMoneyPayment | null | undefined
  ): Promise<boolean> {
    try {
      if (!tx || tx.status !== 'success') return false;
      if ((tx.transaction_type || 'PAYMENT') !== 'PAYMENT') return false;
      if ((tx.provider || '').toLowerCase() === 'stripe') return false;
      if (!tx.account_id || !tx.customer_phone) return false;

      const res = await this.hasura.executeQuery<{
        accounts_by_pk: {
          user_id: string | null;
          user: {
            id: string;
            phone_number: string | null;
            phone_number_verified: boolean | null;
            account_status: string | null;
          } | null;
        } | null;
      }>(
        `query PhoneAutoVerifyPaymentAccount($id: uuid!) {
          accounts_by_pk(id: $id) {
            user_id
            user { id phone_number phone_number_verified account_status }
          }
        }`,
        { id: tx.account_id }
      );
      const user = res.accounts_by_pk?.user;
      if (!user || user.account_status === 'deleted') return false;
      if (user.phone_number_verified === true) return false;
      if (!sameInternationalPhone(user.phone_number, tx.customer_phone)) {
        return false;
      }
      return this.markVerified(user.id, user.phone_number!);
    } catch (error: any) {
      this.logger.warn(
        `Phone auto-verification after payment skipped: ${error?.message || error}`
      );
      return false;
    }
  }

  /** SMS OTP to the account's own phone proves ownership of that phone. */
  async markVerifiedFromSmsOtp(
    userId: string,
    otpPhone: string | null | undefined
  ): Promise<boolean> {
    try {
      if (!userId || !otpPhone) return false;
      const res = await this.hasura.executeQuery<{
        users_by_pk: {
          id: string;
          phone_number: string | null;
          phone_number_verified: boolean | null;
        } | null;
      }>(
        `query PhoneAutoVerifyUser($id: uuid!) {
          users_by_pk(id: $id) { id phone_number phone_number_verified }
        }`,
        { id: userId }
      );
      const user = res.users_by_pk;
      if (!user || user.phone_number_verified === true) return false;
      if (!sameInternationalPhone(user.phone_number, otpPhone)) return false;
      return this.markVerified(user.id, user.phone_number!);
    } catch (error: any) {
      this.logger.warn(
        `Phone auto-verification after SMS OTP skipped: ${error?.message || error}`
      );
      return false;
    }
  }

  private async markVerified(userId: string, phone: string): Promise<boolean> {
    // Match the stored phone so a concurrent phone change is not marked verified.
    const res = await this.hasura.executeMutation<{
      update_users: { affected_rows: number };
    }>(
      `mutation PhoneAutoVerifyMark($id: uuid!, $phone: String!) {
        update_users(
          where: {
            id: { _eq: $id }
            phone_number: { _eq: $phone }
            _or: [
              { phone_number_verified: { _eq: false } }
              { phone_number_verified: { _is_null: true } }
            ]
          }
          _set: { phone_number_verified: true }
        ) { affected_rows }
      }`,
      { id: userId, phone }
    );
    return (res.update_users?.affected_rows ?? 0) > 0;
  }
}
