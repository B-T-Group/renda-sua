import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { CountryCode } from 'libphonenumber-js';
import { isActivePhoneCountry } from '../constants/activeCountries';
import { readStoredMarket } from './marketStorage';
import { getBrowserDefaultCountryCode } from './authDefaults';

/**
 * Default country for phone entry: the selected market (read from storage, no request),
 * then the browser region, then Cameroon. Only active phone countries are returned,
 * so there is never a US fallback for a market we don't serve.
 */
export function defaultPhoneCountry(marketCountry?: string | null): string {
  const candidates = [
    marketCountry,
    readStoredMarket()?.countryCode,
    getBrowserDefaultCountryCode(),
  ];
  for (const raw of candidates) {
    const code = String(raw || '').trim().toUpperCase();
    if (code && isActivePhoneCountry(code)) return code;
  }
  return 'CM';
}

/** National digits (or a full +number) → E.164 when libphonenumber says it is valid. */
export function toValidE164(countryCode: string, national: string): string | null {
  const raw = String(national || '').trim();
  if (!raw) return null;
  try {
    const parsed = raw.startsWith('+')
      ? parsePhoneNumberFromString(raw)
      : parsePhoneNumberFromString(raw, countryCode.toUpperCase() as CountryCode);
    return parsed && parsed.isValid() ? parsed.number : null;
  } catch {
    return null;
  }
}
