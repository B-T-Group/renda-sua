/**
 * Phone verification (Twilio Verify via the backend): channel + error helpers.
 * The backend returns stable codes (PHONE_VERIFY_*) and an optional
 * `retry_after_seconds`; the UI translates them (never shows raw provider text).
 */

export type PhoneVerifyChannel = 'whatsapp' | 'sms' | 'call';

export interface PhoneVerifyError {
  code: string | null;
  message: string;
  retryAfterSeconds: number | null;
}

const ERROR_KEYS: Record<string, { key: string; fallback: string }> = {
  PHONE_VERIFY_MAX_ATTEMPTS: {
    key: 'profile.phoneVerifyErrorMaxAttempts',
    fallback:
      'You’ve requested too many codes for this number. Please wait before trying again.',
  },
  PHONE_VERIFY_RATE_LIMITED: {
    key: 'profile.phoneVerifyErrorRateLimited',
    fallback: 'Too many attempts. Please wait a moment and try again.',
  },
  PHONE_VERIFY_INVALID_NUMBER: {
    key: 'profile.phoneVerifyErrorInvalidNumber',
    fallback: 'This phone number doesn’t look valid. Check it in your profile.',
  },
  PHONE_VERIFY_NOT_MOBILE: {
    key: 'profile.phoneVerifyErrorNotMobile',
    fallback: 'This number can’t receive text messages. Use a mobile number.',
  },
  PHONE_VERIFY_BLOCKED: {
    key: 'profile.phoneVerifyErrorBlocked',
    fallback:
      'We couldn’t send a code to this number. Try again later or use another number.',
  },
  PHONE_VERIFY_MAX_CHECKS: {
    key: 'profile.phoneVerifyErrorMaxChecks',
    fallback: 'Too many wrong codes. Request a new code in a little while.',
  },
  PHONE_VERIFY_CODE_EXPIRED: {
    key: 'profile.phoneVerifyErrorCodeExpired',
    fallback: 'This code has expired. Request a new one.',
  },
};

const GENERIC_ERROR = {
  key: 'profile.phoneVerifyErrorGeneric',
  fallback: 'We couldn’t send the code. Please try again.',
};

/** i18n key + English fallback for a backend code (generic when unknown). */
export function phoneVerifyErrorText(code: string | null | undefined): {
  key: string;
  fallback: string;
} {
  return (code && ERROR_KEYS[code]) || GENERIC_ERROR;
}

/** Whether an error code is a cooldown that the UI should count down. */
export function isPhoneVerifyCooldownCode(
  code: string | null | undefined
): boolean {
  return (
    code === 'PHONE_VERIFY_MAX_ATTEMPTS' ||
    code === 'PHONE_VERIFY_RATE_LIMITED' ||
    code === 'PHONE_VERIFY_MAX_CHECKS'
  );
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : (value as number);
  return typeof n === 'number' && Number.isFinite(n) && n > 0
    ? Math.ceil(n)
    : null;
}

/** Reads the structured error from an axios error (`response.data`) or a plain Error. */
export function parsePhoneVerifyError(err: unknown): PhoneVerifyError {
  const e = (err ?? {}) as {
    code?: unknown;
    message?: unknown;
    response?: { data?: { code?: unknown; retry_after_seconds?: unknown } };
  };
  const data = e.response?.data;
  const rawCode = data?.code ?? e.code;
  const code =
    typeof rawCode === 'string' && rawCode.startsWith('PHONE_VERIFY_')
      ? rawCode
      : null;
  return {
    code,
    message: typeof e.message === 'string' ? e.message : '',
    retryAfterSeconds: code ? positiveInt(data?.retry_after_seconds) : null,
  };
}

/** m:ss, e.g. 599 -> "9:59". */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** After a fallback to SMS, resend by SMS directly instead of failing on WhatsApp again. */
export function resendChannel(
  lastUsed: PhoneVerifyChannel | null
): PhoneVerifyChannel {
  return lastUsed === 'sms' ? 'sms' : 'whatsapp';
}

export function normalizeUsedChannel(channel: unknown): PhoneVerifyChannel {
  return channel === 'whatsapp' || channel === 'call' ? channel : 'sms';
}
