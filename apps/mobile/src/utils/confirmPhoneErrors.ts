/**
 * Error mapping for the confirm-phone-by-code flow
 * (`POST /users/me/phone/verification/start` and `/confirm`, backend PR #1131).
 *
 * The API client puts the backend's business `code` on `error.code`, the HTTP status on
 * `error.status`, and the parsed body (with `retryAfterSeconds`) on `error.data`.
 */

export type ConfirmPhoneErrorKind =
  | 'taken'
  | 'locked'
  | 'phoneLocked'
  | 'invalidPhone'
  | 'wrongCode'
  | 'expired'
  | 'cooldown'
  | 'rateLimited'
  | 'network'
  | 'generic';

export interface ConfirmPhoneErrorInfo {
  kind: ConfirmPhoneErrorKind;
  /** Seconds to wait, when the server sent one (lock, cooldown, rate limit). */
  retryAfterSeconds: number | null;
}

type ApiLikeError = Error & { code?: string; status?: number; data?: unknown };

function readRetryAfter(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null;
  const raw = (data as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.ceil(n) : null;
}

/** The backend lockout message ("Too many failed attempts. Try again in 15 minute(s)."). */
const LOCK_MINUTES_RE = /try again in\s+(\d+)\s*minute/i;

export function classifyConfirmPhoneError(
  err: unknown,
  step: 'start' | 'confirm'
): ConfirmPhoneErrorInfo {
  const e = (err ?? {}) as Partial<ApiLikeError>;
  const code = typeof e.code === 'string' ? e.code : '';
  const status = typeof e.status === 'number' ? e.status : undefined;
  const message = typeof e.message === 'string' ? e.message : '';
  const lower = message.toLowerCase();
  const retryAfterSeconds = readRetryAfter(e.data);

  if (code === 'PHONE_TAKEN' || status === 409 || lower.includes('already in use')) {
    return { kind: 'taken', retryAfterSeconds: null };
  }
  if (code === 'PHONE_LOCKED' || lower.includes('verified and cannot be changed')) {
    return { kind: 'phoneLocked', retryAfterSeconds: null };
  }
  if (code === 'PHONE_INVALID') return { kind: 'invalidPhone', retryAfterSeconds: null };
  if (code === 'LOCKED' || LOCK_MINUTES_RE.test(message)) {
    const m = LOCK_MINUTES_RE.exec(message);
    const fromMessage = m ? parseInt(m[1], 10) * 60 : null;
    return { kind: 'locked', retryAfterSeconds: retryAfterSeconds ?? fromMessage };
  }
  if (code === 'OTP_RESEND_COOLDOWN') return { kind: 'cooldown', retryAfterSeconds };
  if (code === 'OTP_SEND_RATE_LIMITED' || status === 429) {
    return { kind: 'rateLimited', retryAfterSeconds };
  }
  if (code === 'NO_PENDING_VERIFICATION') return { kind: 'expired', retryAfterSeconds: null };
  if (code === 'INVALID_CODE' || (step === 'confirm' && status === 400 && lower.includes('code'))) {
    return { kind: 'wrongCode', retryAfterSeconds: null };
  }
  if (status === undefined && /network|fetch|connection|timeout/i.test(message)) {
    return { kind: 'network', retryAfterSeconds: null };
  }
  return { kind: 'generic', retryAfterSeconds: null };
}

/** True when the new endpoints are not deployed yet (backend #1131 not on this environment). */
