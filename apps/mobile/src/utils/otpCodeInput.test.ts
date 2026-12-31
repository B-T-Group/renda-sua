import { describe, expect, it } from 'vitest';
import { normalizeOtpChange, normalizePastedOtp } from './otpCodeInput';
import { formatOtpDestination } from './otpDestination';

describe('OTP input and destination', () => {
  it('accepts typed digits, ignores other characters and supports deletion', () => {
    expect(normalizeOtpChange('', '0', 4)).toBe('0');
    expect(normalizeOtpChange('01', '012', 4)).toBe('012');
    expect(normalizeOtpChange('012', '012a', 4)).toBe('012');
    expect(normalizeOtpChange('012', '01', 4)).toBe('01');
    expect(normalizeOtpChange('0123', '01234', 4)).toBe('0123');
  });

  it('accepts autofill and full pasted codes', () => {
    expect(normalizeOtpChange('', '12 34', 4)).toBe('1234');
    expect(normalizeOtpChange('98', '981234', 4)).toBe('1234');
    expect(normalizeOtpChange('9876', '98761234', 4)).toBe('1234');
    expect(
      normalizeOtpChange('', 'Your code is 4821. Expires in 3 minutes.', 4)
    ).toBe('4821');
    expect(normalizePastedOtp('9', '01-34', 4)).toBe('0134');
    expect(normalizePastedOtp('9', 'abc', 4)).toBe('9');
    expect(normalizeOtpChange('', '123456', 6)).toBe('123456');
  });

  it('formats phone destinations and leaves emails and masked values unchanged', () => {
    expect(formatOtpDestination('698700000', 'CM')).toBe('+237 6 98 70 00 00');
    expect(formatOtpDestination('+237698700000', 'CA')).toBe(
      '+237 6 98 70 00 00'
    );
    expect(formatOtpDestination('00237698700000')).toBe('+237 6 98 70 00 00');
    expect(formatOtpDestination('5145551234', 'CA')).toBe('+1 514 555 1234');
    expect(formatOtpDestination('  User+tag@Example.com ', 'CM')).toBe(
      'User+tag@Example.com'
    );
    expect(formatOtpDestination('••••••0000')).toBe('••••••0000');
    expect(formatOtpDestination('unknown')).toBe('unknown');
  });
});
