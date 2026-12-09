import { HttpStatus } from '@nestjs/common';

export type PhoneVerifyChannel = 'whatsapp' | 'sms' | 'call';

export const PHONE_VERIFY_CHANNELS: readonly PhoneVerifyChannel[] = [
  'whatsapp',
  'sms',
  'call',
];

export const DEFAULT_PHONE_VERIFY_CHANNEL: PhoneVerifyChannel = 'whatsapp';

/** Stable, client-facing error codes. Clients translate these (EN/FR). */
export type PhoneVerifyErrorCode =
  | 'PHONE_VERIFY_MAX_ATTEMPTS'
  | 'PHONE_VERIFY_RATE_LIMITED'
  | 'PHONE_VERIFY_INVALID_NUMBER'
  | 'PHONE_VERIFY_NOT_MOBILE'
  | 'PHONE_VERIFY_BLOCKED'
  | 'PHONE_VERIFY_INVALID_CHANNEL'
  | 'PHONE_VERIFY_MAX_CHECKS'
  | 'PHONE_VERIFY_CODE_EXPIRED'
  | 'PHONE_VERIFY_SEND_FAILED';

export interface PhoneVerifyErrorInfo {
  code: PhoneVerifyErrorCode;
  status: number;
  message: string;
  retryAfterSeconds?: number;
}

/** Twilio's send-attempt window is 10 minutes per verification. */
const MAX_ATTEMPTS_RETRY_AFTER_SECONDS = 600;
const CONCURRENT_RETRY_AFTER_SECONDS = 30;
const GENERIC_RATE_LIMIT_RETRY_AFTER_SECONDS = 60;

/**
 * Twilio errors that mean "this channel can't deliver to this user / isn't
 * set up", for which retrying once over SMS is worthwhile.
 * 60200 is included because an unconfigured WhatsApp sender can surface as an
 * invalid parameter; for a truly bad number SMS fails the same way and the
 * caller gets the SMS error.
 */
const WHATSAPP_FALLBACK_TWILIO_CODES = new Set<number>([
  60200, 60204, 60223, 60238, 60410, 60428, 68008, 63003, 63007, 63016, 63024,
]);

export interface TwilioErrorLike {
  twilioCode?: number;
  httpStatus?: number;
  retryAfterHeader?: number;
  message?: string;
}

export function extractTwilioError(error: any): TwilioErrorLike {
  const data = error?.response?.data;
  const rawCode = Number(data?.code);
  const rawRetry = Number(error?.response?.headers?.['retry-after']);
  return {
    twilioCode: Number.isFinite(rawCode) ? rawCode : undefined,
    httpStatus: error?.response?.status,
    retryAfterHeader:
      Number.isFinite(rawRetry) && rawRetry > 0
        ? Math.ceil(rawRetry)
        : undefined,
    message: data?.message || error?.message,
  };
}

/** True when the failure came back from Twilio (so nothing was sent). */
export function shouldFallbackToSms(err: TwilioErrorLike): boolean {
  if (err.httpStatus === undefined) return false;
  if (err.httpStatus >= 500) return true;
  return (
    err.twilioCode !== undefined &&
    WHATSAPP_FALLBACK_TWILIO_CODES.has(err.twilioCode)
  );
}

export function mapStartError(err: TwilioErrorLike): PhoneVerifyErrorInfo {
  const { twilioCode: code, httpStatus, retryAfterHeader } = err;
  if (code === 60203) {
    return {
      code: 'PHONE_VERIFY_MAX_ATTEMPTS',
      status: HttpStatus.TOO_MANY_REQUESTS,
      message: 'Too many code requests for this number. Try again later.',
      retryAfterSeconds: retryAfterHeader ?? MAX_ATTEMPTS_RETRY_AFTER_SECONDS,
    };
  }
  if (code === 60212) {
    return {
      code: 'PHONE_VERIFY_RATE_LIMITED',
      status: HttpStatus.TOO_MANY_REQUESTS,
      message: 'A code request is already in progress. Try again shortly.',
      retryAfterSeconds: retryAfterHeader ?? CONCURRENT_RETRY_AFTER_SECONDS,
    };
  }
  if (code === 20429 || code === 60207 || httpStatus === 429) {
    return {
      code: 'PHONE_VERIFY_RATE_LIMITED',
      status: HttpStatus.TOO_MANY_REQUESTS,
      message: 'Too many requests. Try again shortly.',
      retryAfterSeconds:
        retryAfterHeader ?? GENERIC_RATE_LIMIT_RETRY_AFTER_SECONDS,
    };
  }
  if (code === 60200 || code === 21211 || code === 21614) {
    return {
      code: 'PHONE_VERIFY_INVALID_NUMBER',
      status: HttpStatus.BAD_REQUEST,
      message: 'Invalid phone number.',
    };
  }
  if (code === 60205) {
    return {
      code: 'PHONE_VERIFY_NOT_MOBILE',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: 'This number cannot receive text messages.',
    };
  }
  if (code === 60410 || code === 60238) {
    return {
      code: 'PHONE_VERIFY_BLOCKED',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: 'We could not send a code to this number.',
    };
  }
  return {
    code: 'PHONE_VERIFY_SEND_FAILED',
    status: HttpStatus.BAD_GATEWAY,
    message: 'We could not send the code. Try again.',
  };
}

export function mapCheckError(err: TwilioErrorLike): PhoneVerifyErrorInfo {
  const { twilioCode: code, httpStatus, retryAfterHeader } = err;
  if (code === 60202) {
    return {
      code: 'PHONE_VERIFY_MAX_CHECKS',
      status: HttpStatus.TOO_MANY_REQUESTS,
      message: 'Too many incorrect codes. Request a new code later.',
      retryAfterSeconds: retryAfterHeader ?? MAX_ATTEMPTS_RETRY_AFTER_SECONDS,
    };
  }
  if (code === 20404 || httpStatus === 404) {
    return {
      code: 'PHONE_VERIFY_CODE_EXPIRED',
      status: HttpStatus.BAD_REQUEST,
      message: 'This code has expired. Request a new one.',
    };
  }
  if (code === 20429 || httpStatus === 429) {
    return {
      code: 'PHONE_VERIFY_RATE_LIMITED',
      status: HttpStatus.TOO_MANY_REQUESTS,
      message: 'Too many requests. Try again shortly.',
      retryAfterSeconds:
        retryAfterHeader ?? GENERIC_RATE_LIMIT_RETRY_AFTER_SECONDS,
    };
  }
  if (code === 60200 || code === 21211) {
    return {
      code: 'PHONE_VERIFY_INVALID_NUMBER',
      status: HttpStatus.BAD_REQUEST,
      message: 'Invalid phone number.',
    };
  }
  return {
    code: 'PHONE_VERIFY_SEND_FAILED',
    status: HttpStatus.BAD_GATEWAY,
    message: 'We could not verify the code. Try again.',
  };
}

export function isPhoneVerifyChannel(
  value: unknown
): value is PhoneVerifyChannel {
  return (
    typeof value === 'string' &&
    (PHONE_VERIFY_CHANNELS as readonly string[]).includes(value)
  );
}
