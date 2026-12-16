import { Injectable, HttpException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  DEFAULT_PHONE_VERIFY_CHANNEL,
  PhoneVerifyChannel,
  PhoneVerifyErrorInfo,
  TwilioErrorLike,
  extractTwilioError,
  mapCheckError,
  mapStartError,
  shouldFallbackToSms,
} from './twilio-verify.errors';

export interface StartVerificationResponse {
  account_sid: string;
  service_sid: string;
  sid: string;
  status: string;
  to: string;
  valid: boolean;
  channel: string;
  date_created: string;
  date_updated: string;
  send_code_attempts: Array<{
    attempt_sid: string;
    channel: string;
    time: string;
  }>;
}

export interface StartVerificationResult extends StartVerificationResponse {
  /** Channel the code was actually sent on (after any fallback). */
  channel: string;
  requested_channel: PhoneVerifyChannel;
  fallback_used: boolean;
  /** Stable code of the WhatsApp failure that triggered the SMS fallback. */
  fallback_reason?: string;
}

export interface VerifyCodeResponse {
  account_sid: string;
  service_sid: string;
  sid: string;
  status: string;
  to: string;
  valid: boolean;
  channel: string;
  date_created: string;
  date_updated: string;
}

@Injectable()
export class TwilioVerifyService {
  private readonly logger = new Logger(TwilioVerifyService.name);
  /** One send per phone+channel at a time: concurrent taps share one request. */
  private readonly inFlightStarts = new Map<
    string,
    Promise<StartVerificationResult>
  >();
  private readonly client: AxiosInstance;
  private readonly accountSid: string;
  private readonly authToken: string;
  private readonly serviceSid: string;
  private readonly baseUrl = 'https://verify.twilio.com/v2';

  constructor(
    private readonly configService: ConfigService,
    private readonly hasuraSystemService: HasuraSystemService
  ) {
    this.accountSid = this.configService.get<string>('TWILIO_ACCOUNT_SID', '');
    this.authToken = this.configService.get<string>('TWILIO_ACCOUNT_TOKEN', '');
    this.serviceSid = this.configService.get<string>(
      'TWILIO_VERIFY_SERVICE_SID',
      ''
    );

    if (!this.accountSid || !this.authToken || !this.serviceSid) {
      throw new Error(
        'Missing required Twilio configuration: TWILIO_ACCOUNT_SID, TWILIO_ACCOUNT_TOKEN, or TWILIO_VERIFY_SERVICE_SID'
      );
    }

    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString(
      'base64'
    );

    this.client = axios.create({
      baseURL: this.baseUrl,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
  }

  startVerification(
    phoneNumber: string,
    channel: PhoneVerifyChannel = DEFAULT_PHONE_VERIFY_CHANNEL
  ): Promise<StartVerificationResult> {
    const key = `${phoneNumber}|${channel}`;
    const existing = this.inFlightStarts.get(key);
    if (existing) return existing;
    const pending = this.sendWithFallback(phoneNumber, channel).finally(() => {
      this.inFlightStarts.delete(key);
    });
    this.inFlightStarts.set(key, pending);
    return pending;
  }

  private async sendWithFallback(
    phoneNumber: string,
    requested: PhoneVerifyChannel
  ): Promise<StartVerificationResult> {
    try {
      const data = await this.createVerification(phoneNumber, requested);
      return this.toResult(data, requested, requested);
    } catch (error: any) {
      const twilioError = extractTwilioError(error);
      if (requested !== 'whatsapp' || !shouldFallbackToSms(twilioError)) {
        throw this.toHttpException(mapStartError(twilioError), twilioError);
      }
      this.logger.warn(
        `WhatsApp verification failed (twilio ${
          twilioError.twilioCode ?? 'n/a'
        }, http ${twilioError.httpStatus ?? 'n/a'}); retrying once over SMS`
      );
      return this.sendSmsFallback(phoneNumber, twilioError);
    }
  }

  private async sendSmsFallback(
    phoneNumber: string,
    whatsappError: TwilioErrorLike
  ): Promise<StartVerificationResult> {
    try {
      const data = await this.createVerification(phoneNumber, 'sms');
      return {
        ...this.toResult(data, 'whatsapp', 'sms'),
        fallback_used: true,
        fallback_reason: `TWILIO_${
          whatsappError.twilioCode ?? whatsappError.httpStatus ?? 'UNKNOWN'
        }`,
      };
    } catch (error: any) {
      const twilioError = extractTwilioError(error);
      throw this.toHttpException(mapStartError(twilioError), twilioError);
    }
  }

  private async createVerification(
    phoneNumber: string,
    channel: PhoneVerifyChannel
  ): Promise<StartVerificationResponse> {
    const response = await this.client.post<StartVerificationResponse>(
      `/Services/${this.serviceSid}/Verifications`,
      new URLSearchParams({ To: phoneNumber, Channel: channel })
    );
    return response.data;
  }

  private toResult(
    data: StartVerificationResponse,
    requested: PhoneVerifyChannel,
    used: PhoneVerifyChannel
  ): StartVerificationResult {
    return {
      ...data,
      channel: used,
      requested_channel: requested,
      fallback_used: false,
    };
  }

  private toHttpException(
    info: PhoneVerifyErrorInfo,
    twilioError: TwilioErrorLike
  ): HttpException {
    this.logger.warn(
      `Twilio Verify error mapped to ${info.code} (twilio ${
        twilioError.twilioCode ?? 'n/a'
      }, http ${twilioError.httpStatus ?? 'n/a'})`
    );
    return new HttpException(
      {
        success: false,
        error: info.message,
        code: info.code,
        ...(info.retryAfterSeconds !== undefined
          ? { retry_after_seconds: info.retryAfterSeconds }
          : {}),
      },
      info.status
    );
  }

  async verifyCode(
    phoneNumber: string,
    code: string,
    userId?: string
  ): Promise<VerifyCodeResponse> {
    try {
      const response = await this.client.post<VerifyCodeResponse>(
        `/Services/${this.serviceSid}/VerificationCheck`,
        new URLSearchParams({
          To: phoneNumber,
          Code: code,
        })
      );

      if (response.data.valid && userId) {
        await this.markPhoneNumberVerified(userId, phoneNumber);
      }

      return response.data;
    } catch (error: any) {
      const twilioError = extractTwilioError(error);
      throw this.toHttpException(mapCheckError(twilioError), twilioError);
    }
  }

  /**
   * Marks the account phone verified only when the code was checked against that same
   * number. A code for a different number never makes the stored phone sign-in capable.
   */
  private async markPhoneNumberVerified(userId: string, phoneNumber: string): Promise<void> {
    const checked = String(phoneNumber || '').trim();
    if (!checked) return;
    const digits = checked.replace(/^\+/, '');
    await this.hasuraSystemService.executeMutation(
      `
      mutation MarkPhoneVerified($id: uuid!, $a: String!, $b: String!) {
        update_users(
          where: {
            id: { _eq: $id }
            _or: [{ phone_number: { _eq: $a } }, { phone_number: { _eq: $b } }]
          }
          _set: { phone_number_verified: true }
        ) {
          affected_rows
        }
      }
    `,
      { id: userId, a: digits, b: `+${digits}` }
    );
  }

}
