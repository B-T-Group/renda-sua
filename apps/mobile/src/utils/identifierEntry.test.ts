import { describe, expect, it } from 'vitest';
import {
  defaultIdentifierMethod,
  formatNationalPhone,
  identifierError,
  normalizeNationalPhone,
  resolveIdentifier,
  updateNationalPhone,
} from './identifierEntry';
import { formatOtpDestination } from './otpDestination';

describe('identifier entry', () => {
  it('defaults by the selected country payment rail', () => {
    expect(defaultIdentifierMethod('CM')).toBe('phone');
    expect(defaultIdentifierMethod('GA')).toBe('phone');
    expect(defaultIdentifierMethod('CA')).toBe('email');
    expect(defaultIdentifierMethod('ca')).toBe('email');
    expect(defaultIdentifierMethod('US')).toBe('email');
    expect(defaultIdentifierMethod('FR')).toBe('email');
  });

  it.each([
    '698700000',
    '0698700000',
    '+237 6 98 70 00 00',
    '00237698700000',
    '698-70-00-00',
  ])('normalizes Cameroon phone %s to E.164', (input) => {
    expect(normalizeNationalPhone(input, 'CM')).toBe('698700000');
    expect(resolveIdentifier('phone', input, 'CM')).toBe('+237698700000');
  });

  it('handles national trunk prefixes and other country codes', () => {
    expect(resolveIdentifier('phone', '416 832 1234', 'CA')).toBe(
      '+14168321234'
    );
    expect(resolveIdentifier('phone', '+1 416 832 1234', 'CA')).toBe(
      '+14168321234'
    );
    expect(resolveIdentifier('phone', '06 12 34 56 78', 'FR')).toBe(
      '+33612345678'
    );
    expect(resolveIdentifier('phone', '0033 6 12 34 56 78', 'FR')).toBe(
      '+33612345678'
    );
    expect(resolveIdentifier('phone', '07 08 09 10 11', 'CI')).toBe(
      '+2250708091011'
    );
  });

  it.each([
    '',
    '69870',
    '69870000000',
    '+1 416 832 1234',
    '0014168321234',
    'abcdefgh',
    '000000000',
  ])('rejects invalid Cameroon phone %s', (input) => {
    expect(resolveIdentifier('phone', input, 'CM')).toBeNull();
  });

  it('keeps countries that share a dial code distinct', () => {
    expect(resolveIdentifier('phone', '202 456 1111', 'CA')).toBeNull();
    expect(resolveIdentifier('phone', '202 456 1111', 'US')).toBe(
      '+12024561111'
    );
  });

  it('formats while typing and supports backspace', () => {
    expect(formatNationalPhone('6', 'CM')).toBe('6');
    expect(formatNationalPhone('698700000', 'CM')).toBe('6 98 70 00 00');
    expect(updateNationalPhone('6', '69', 'CM')).toBe('69');
    expect(updateNationalPhone('69', '6 9', 'CM')).toBe('69');
    expect(updateNationalPhone('69', '6 ', 'CM')).toBe('6');
    expect(updateNationalPhone('6', '', 'CM')).toBe('');
  });

  it('trims and validates email addresses', () => {
    expect(resolveIdentifier('email', '  user+shop@example.com  ', 'CM')).toBe(
      'user+shop@example.com'
    );
    for (const email of [
      '',
      '   ',
      'user',
      'user@',
      '@example.com',
      'user@example',
      'a b@example.com',
      'a@b@example.com',
      'a..b@example.com',
    ]) {
      expect(resolveIdentifier('email', email, 'CA')).toBeNull();
    }
  });

  it('provides English and French errors and a formatted OTP destination', () => {
    expect(identifierError('email', 'bad', 'CA', false)).toBe(
      'Enter a valid email address.'
    );
    expect(identifierError('phone', '123', 'CM', true)).toBe(
      'Saisissez un numéro de téléphone valide pour le pays sélectionné.'
    );
    expect(identifierError('phone', '698700000', 'CM', true)).toBeNull();
    expect(
      formatOtpDestination(resolveIdentifier('phone', '0698700000', 'CM'), 'CM')
    ).toBe('+237 6 98 70 00 00');
    expect(formatOtpDestination('user@example.com', 'CM')).toBe(
      'user@example.com'
    );
  });
});
