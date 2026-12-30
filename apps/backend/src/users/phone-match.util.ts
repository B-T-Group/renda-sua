import * as libphonenumber from 'google-libphonenumber';

const phoneUtil = libphonenumber.PhoneNumberUtil.getInstance();

/**
 * Digits of a phone number in international form, or null when it cannot be read.
 * Accepts "+237...", "00237...", "237..." and spaced or dashed variants.
 */
export function phoneDigitsInternational(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('00') ? `+${trimmed.slice(2)}` : trimmed;
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 8) return null;
  try {
    const parsed = phoneUtil.parse(
      candidate.startsWith('+') ? candidate : `+${digits}`,
      undefined
    );
    if (!phoneUtil.isValidNumber(parsed)) return null;
    return `${parsed.getCountryCode()}${parsed.getNationalNumber()}`;
  } catch {
    return null;
  }
}

/** True when both numbers are valid and denote the same international number. */
export function sameInternationalPhone(
  a?: string | null,
  b?: string | null
): boolean {
  const da = phoneDigitsInternational(a);
  const db = phoneDigitsInternational(b);
  return Boolean(da && db && da === db);
}
