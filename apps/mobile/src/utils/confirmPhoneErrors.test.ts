import { describe, expect, it } from 'vitest';
import { classifyConfirmPhoneError } from './confirmPhoneErrors';

function apiError(message: string, extra: { code?: string; status?: number; data?: unknown }) {
  return Object.assign(new Error(message), extra);
}

describe('classifyConfirmPhoneError', () => {
  it('maps a number used by another account', () => {
    expect(
      classifyConfirmPhoneError(apiError('Phone number is already in use', { code: 'PHONE_TAKEN', status: 409 }), 'start').kind
    ).toBe('taken');
    expect(classifyConfirmPhoneError(apiError('Phone number is already in use', { status: 409 }), 'start').kind).toBe('taken');
  });

  it('maps a wrong code on confirm', () => {
    expect(
      classifyConfirmPhoneError(apiError('Invalid or expired code', { code: 'INVALID_CODE', status: 400 }), 'confirm').kind
    ).toBe('wrongCode');
  });

  it('maps no pending code to expired (ask for a new code)', () => {
    expect(
      classifyConfirmPhoneError(apiError('Request a new code first', { code: 'NO_PENDING_VERIFICATION', status: 400 }), 'confirm').kind
    ).toBe('expired');
  });

  it('maps lockout and reads retryAfterSeconds', () => {
    const info = classifyConfirmPhoneError(
      apiError('Too many failed attempts. Try again in 15 minute(s).', {
        code: 'LOCKED',
        status: 429,
        data: { retryAfterSeconds: 870 },
      }),
      'confirm'
    );
    expect(info).toEqual({ kind: 'locked', retryAfterSeconds: 870 });
  });

  it('falls back to the minutes in the lock message', () => {
    const info = classifyConfirmPhoneError(
      apiError('Too many failed attempts. Try again in 12 minute(s).', { status: 429 }),
      'confirm'
    );
    expect(info).toEqual({ kind: 'locked', retryAfterSeconds: 720 });
  });

  it('maps send cooldown and caps', () => {
    expect(
      classifyConfirmPhoneError(
        apiError('Please wait', { code: 'OTP_RESEND_COOLDOWN', status: 429, data: { retryAfterSeconds: 30 } }),
        'start'
      )
    ).toEqual({ kind: 'cooldown', retryAfterSeconds: 30 });
    expect(
      classifyConfirmPhoneError(apiError('Too many', { code: 'OTP_SEND_RATE_LIMITED', status: 429 }), 'start').kind
    ).toBe('rateLimited');
  });

  it('maps locked verified number and invalid number', () => {
    expect(classifyConfirmPhoneError(apiError('x', { code: 'PHONE_LOCKED', status: 400 }), 'start').kind).toBe('phoneLocked');
    expect(classifyConfirmPhoneError(apiError('x', { code: 'PHONE_INVALID', status: 400 }), 'start').kind).toBe('invalidPhone');
  });

  it('maps network failures and unknown errors', () => {
    expect(classifyConfirmPhoneError(new Error('Network request failed'), 'start').kind).toBe('network');
    expect(classifyConfirmPhoneError(apiError('boom', { status: 500 }), 'start').kind).toBe('generic');
  });
});
