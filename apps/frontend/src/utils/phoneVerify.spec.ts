import {
  formatCountdown,
  isPhoneVerifyCooldownCode,
  normalizeUsedChannel,
  parsePhoneVerifyError,
  phoneVerifyErrorText,
  resendChannel,
} from './phoneVerify';

describe('parsePhoneVerifyError', () => {
  it('reads code and retry-after from the apiClient error', () => {
    const err = Object.assign(
      new Error('Request failed with status code 429'),
      {
        response: {
          status: 429,
          data: {
            success: false,
            error: 'Too many code requests for this number. Try again later.',
            code: 'PHONE_VERIFY_MAX_ATTEMPTS',
            retry_after_seconds: 600,
          },
        },
      }
    );
    expect(parsePhoneVerifyError(err)).toEqual({
      code: 'PHONE_VERIFY_MAX_ATTEMPTS',
      message: 'Request failed with status code 429',
      retryAfterSeconds: 600,
    });
  });

  it('falls back to the response code and ignores a non-phone-verify code', () => {
    expect(
      parsePhoneVerifyError({
        response: { data: { code: 'PHONE_VERIFY_BLOCKED' } },
      }).code
    ).toBe('PHONE_VERIFY_BLOCKED');
    expect(
      parsePhoneVerifyError({ code: 'SOMETHING_ELSE', message: 'x' }).code
    ).toBeNull();
  });

  it('returns no retry-after without a code or for invalid values', () => {
    expect(
      parsePhoneVerifyError(new Error('boom')).retryAfterSeconds
    ).toBeNull();
    expect(
      parsePhoneVerifyError({
        response: {
          data: { code: 'PHONE_VERIFY_RATE_LIMITED', retry_after_seconds: -3 },
        },
      }).retryAfterSeconds
    ).toBeNull();
    expect(
      parsePhoneVerifyError({
        response: {
          data: {
            code: 'PHONE_VERIFY_RATE_LIMITED',
            retry_after_seconds: '42.2',
          },
        },
      }).retryAfterSeconds
    ).toBe(43);
  });

  it('survives null and undefined', () => {
    expect(parsePhoneVerifyError(null).code).toBeNull();
    expect(parsePhoneVerifyError(undefined).message).toBe('');
  });
});

describe('phoneVerifyErrorText', () => {
  it('maps known codes and defaults to the generic message', () => {
    expect(phoneVerifyErrorText('PHONE_VERIFY_MAX_ATTEMPTS').key).toBe(
      'profile.phoneVerifyErrorMaxAttempts'
    );
    expect(phoneVerifyErrorText('PHONE_VERIFY_SEND_FAILED').key).toBe(
      'profile.phoneVerifyErrorGeneric'
    );
    expect(phoneVerifyErrorText(null).key).toBe(
      'profile.phoneVerifyErrorGeneric'
    );
  });

  it('never contains the raw provider wording', () => {
    expect(
      phoneVerifyErrorText('PHONE_VERIFY_MAX_ATTEMPTS').fallback
    ).not.toMatch(/Max send attempts/i);
  });
});

describe('cooldowns and channels', () => {
  it('flags only rate-limit style codes as cooldowns', () => {
    expect(isPhoneVerifyCooldownCode('PHONE_VERIFY_MAX_ATTEMPTS')).toBe(true);
    expect(isPhoneVerifyCooldownCode('PHONE_VERIFY_RATE_LIMITED')).toBe(true);
    expect(isPhoneVerifyCooldownCode('PHONE_VERIFY_INVALID_NUMBER')).toBe(
      false
    );
    expect(isPhoneVerifyCooldownCode(null)).toBe(false);
  });

  it('formats m:ss', () => {
    expect(formatCountdown(599)).toBe('9:59');
    expect(formatCountdown(600)).toBe('10:00');
    expect(formatCountdown(61)).toBe('1:01');
    expect(formatCountdown(5)).toBe('0:05');
    expect(formatCountdown(-4)).toBe('0:00');
  });

  it('resends by SMS only after an SMS send, otherwise WhatsApp first', () => {
    expect(resendChannel('sms')).toBe('sms');
    expect(resendChannel('whatsapp')).toBe('whatsapp');
    expect(resendChannel(null)).toBe('whatsapp');
  });

  it('normalizes the channel the backend reports', () => {
    expect(normalizeUsedChannel('whatsapp')).toBe('whatsapp');
    expect(normalizeUsedChannel('sms')).toBe('sms');
    expect(normalizeUsedChannel(undefined)).toBe('sms');
  });
});
