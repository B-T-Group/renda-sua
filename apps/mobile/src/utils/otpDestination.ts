import {
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

/** Display destination for a verification code. Emails and masked values stay as provided. */
export function formatOtpDestination(
  raw: string | null | undefined,
  defaultCountry?: string | null
): string {
  const value = String(raw ?? '');
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  if (/[•*●]/.test(trimmed)) return value;
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return value;

  const international = trimmed.startsWith('00')
    ? '+' + trimmed.slice(2)
    : trimmed;
  const country = (defaultCountry || 'CM').toUpperCase() as CountryCode;
  try {
    const parsed = parsePhoneNumberFromString(international, country);
    if (parsed && parsed.isPossible()) return parsed.formatInternational();
    if (!international.startsWith('+')) {
      const withPlus = parsePhoneNumberFromString('+' + international);
      if (withPlus && withPlus.isValid()) return withPlus.formatInternational();
    }
  } catch {
    // Unknown country: try the international form only.
    try {
      const parsed = parsePhoneNumberFromString(
        international.startsWith('+') ? international : '+' + international
      );
      if (parsed && parsed.isPossible()) return parsed.formatInternational();
    } catch {
      // Keep the original value below.
    }
  }
  return value;
}
