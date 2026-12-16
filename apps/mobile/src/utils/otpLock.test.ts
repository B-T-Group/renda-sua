import { describe, expect, it } from 'vitest';
import {
  formatCountdownMmSs,
  lockUntilFromError,
  parseLockMinutes,
  resendSecondsFromServer,
  secondsLeft,
} from './otpLock';

describe('parseLockMinutes', () => {
  it('reads the minutes from the server lock message', () => {
    expect(parseLockMinutes('Too many failed attempts. Try again in 15 minute(s).')).toBe(15);
    expect(parseLockMinutes('try again in 1 minute')).toBe(1);
  });

  it('returns null for other errors', () => {
    expect(parseLockMinutes('invalid_grant')).toBeNull();
    expect(parseLockMinutes('Too many attempts')).toBeNull();
    expect(parseLockMinutes(null)).toBeNull();
    expect(parseLockMinutes('Try again in 0 minute(s).')).toBeNull();
  });
});

describe('lock countdown', () => {
  const now = 1_000_000;

  it('ends the lock N minutes from now', () => {
    expect(lockUntilFromError('Try again in 15 minute(s).', now)).toBe(now + 15 * 60_000);
    expect(lockUntilFromError('invalid_grant', now)).toBeNull();
  });

  it('counts down whole seconds and stops at zero', () => {
    const until = now + 15 * 60_000;
    expect(secondsLeft(until, now)).toBe(900);
    expect(secondsLeft(until, now + 8_000)).toBe(892);
    expect(secondsLeft(until, now + 899_500)).toBe(1);
    expect(secondsLeft(until, until + 5_000)).toBe(0);
    expect(secondsLeft(null, now)).toBe(0);
  });

  it('formats m:ss', () => {
    expect(formatCountdownMmSs(892)).toBe('14:52');
    expect(formatCountdownMmSs(5)).toBe('0:05');
    expect(formatCountdownMmSs(-3)).toBe('0:00');
  });
});

describe('resendSecondsFromServer', () => {
  const now = Date.parse('2026-01-01T12:00:00.000Z');

  it('uses the server resendAvailableAt when valid', () => {
    expect(resendSecondsFromServer('2026-01-01T12:01:30.000Z', 120, now)).toBe(90);
    expect(resendSecondsFromServer('2026-01-01T11:59:00.000Z', 120, now)).toBe(0);
  });

  it('falls back when missing or invalid, and caps clock skew', () => {
    expect(resendSecondsFromServer(undefined, 120, now)).toBe(120);
    expect(resendSecondsFromServer('nope', 120, now)).toBe(120);
    expect(resendSecondsFromServer('2026-01-01T14:00:00.000Z', 120, now)).toBe(900);
  });
});
