/**
 * Lock / resend timing helpers for the code-entry screen.
 * The server's lock message carries the wait ("… Try again in 15 minute(s)."),
 * and start-otp responses carry `resendAvailableAt` (ISO).
 */

const LOCK_MINUTES_RE = /try again in\s+(\d+)\s*minute/i;

/** Minutes from a server lock message, or null when the error is not a timed lock. */
export function parseLockMinutes(error: string | null | undefined): number | null {
  if (!error) return null;
  const m = LOCK_MINUTES_RE.exec(error);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Epoch ms when a lock parsed from `error` ends, or null when it is not a lock. */
export function lockUntilFromError(
  error: string | null | undefined,
  now: number = Date.now()
): number | null {
  const minutes = parseLockMinutes(error);
  return minutes == null ? null : now + minutes * 60_000;
}

/** Whole seconds left until `until` (never negative). */
export function secondsLeft(until: number | null | undefined, now: number = Date.now()): number {
  if (until == null) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/**
 * Seconds until Resend is allowed: from the server's `resendAvailableAt` when it is a
 * valid ISO time (capped at `maxSec` against clock skew), otherwise `fallbackSec`.
 */
export function resendSecondsFromServer(
  resendAvailableAt: string | null | undefined,
  fallbackSec: number,
  now: number = Date.now(),
  maxSec: number = 15 * 60
): number {
  if (!resendAvailableAt) return fallbackSec;
  const at = Date.parse(resendAvailableAt);
  if (!Number.isFinite(at)) return fallbackSec;
  return Math.min(maxSec, secondsLeft(at, now));
}

/** m:ss for countdowns. */
export function formatCountdownMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
