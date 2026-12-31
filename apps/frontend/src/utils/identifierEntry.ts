import { useState } from 'react';
import {
  AsYouType,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

export type IdentifierMethod = 'email' | 'phone';

// Matches the backend STRIPE_CONNECT_COUNTRIES defaults.
const STRIPE_DEFAULT_COUNTRIES = new Set([
  'US',
  'CA',
  'GB',
  'IE',
  'FR',
  'DE',
  'ES',
  'IT',
  'NL',
  'BE',
  'LU',
  'AT',
  'PT',
  'CH',
  'SE',
  'NO',
  'DK',
  'FI',
  'PL',
  'CZ',
  'EE',
  'LV',
  'LT',
  'SI',
  'SK',
  'GR',
  'MT',
  'CY',
  'HU',
  'RO',
  'BG',
  'HR',
  'AU',
  'NZ',
  'JP',
  'SG',
  'HK',
  'PH',
  'MX',
  'AE',
]);

export function identifierCountry(country?: string | null): CountryCode {
  const code = (country || '').trim().toUpperCase();
  return isSupportedCountry(code) ? code : 'CM';
}

export function defaultIdentifierMethod(
  country?: string | null
): IdentifierMethod {
  return STRIPE_DEFAULT_COUNTRIES.has((country || 'CM').trim().toUpperCase())
    ? 'email'
    : 'phone';
}

export function identifierDialCode(country?: string | null): string {
  return getCountryCallingCode(identifierCountry(country));
}

export function normalizeNationalPhone(raw: string, country: string): string {
  const c = identifierCountry(country);
  const dial = getCountryCallingCode(c);
  const text = raw.trim();
  if (!text) return '';
  let digits = text.replace(/\D/g, '');

  const withoutTrunk = (value: string) =>
    // Côte d’Ivoire numbers keep the leading zero as part of the E.164 number.
    c === 'CI' ? value : value.replace(/^0+/, '');

  if (text.startsWith('+') || text.startsWith('00')) {
    const international = text.startsWith('+') ? digits : digits.slice(2);
    if (international.startsWith(dial)) {
      digits = international.slice(dial.length);
    } else {
      // Keep a different country's number visibly invalid; never convert it silently.
      return '+' + international;
    }
  } else if (digits.startsWith(dial)) {
    const current = parsePhoneNumberFromString(digits, c);
    const rest = withoutTrunk(digits.slice(dial.length));
    const stripped = rest ? parsePhoneNumberFromString(rest, c) : undefined;
    if (!current?.isValid() && stripped?.isValid()) digits = rest;
  }

  digits = withoutTrunk(digits);

  // +237 0 6... and similar trunk prefixes after the country code.
  return digits;
}

export function formatNationalPhone(national: string, country: string): string {
  if (!national || national.startsWith('+')) return national;
  const c = identifierCountry(country);
  // Group Cameroon numbers consistently with the OTP destination.
  if (c === 'CM') {
    const groups = [national.slice(0, 1)];
    for (let i = 1; i < national.length; i += 2)
      groups.push(national.slice(i, i + 2));
    return groups.join(' ');
  }
  return new AsYouType(c).input(national);
}

export function updateNationalPhone(
  previous: string,
  text: string,
  country: string
): string {
  const shown = formatNationalPhone(previous, country);
  // Backspacing over a formatting separator removes the preceding digit.
  if (
    text.length < shown.length &&
    shown.startsWith(text) &&
    text.replace(/\D/g, '') === previous &&
    previous.length > 0
  ) {
    return previous.slice(0, -1);
  }
  return normalizeNationalPhone(text, country);
}

export function isValidIdentifierEmail(value: string): boolean {
  const email = value.trim();
  if (!email || email.length > 254) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (
    !local ||
    local.length > 64 ||
    /\s/.test(local) ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..')
  ) {
    return false;
  }
  return /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(
    domain
  );
}

export function resolveIdentifier(
  method: IdentifierMethod,
  value: string,
  country: string
): string | null {
  if (method === 'email') {
    const email = value.trim();
    return isValidIdentifierEmail(email) ? email : null;
  }
  const national = normalizeNationalPhone(value, country);
  if (!national || national.startsWith('+')) return null;
  const c = identifierCountry(country);
  const parsed = parsePhoneNumberFromString(
    '+' + getCountryCallingCode(c) + national
  );
  if (
    !parsed?.isValid() ||
    parsed.country !== c ||
    parsed.nationalNumber !== national
  )
    return null;
  return parsed.number;
}

export function identifierError(
  method: IdentifierMethod,
  value: string,
  country: string,
  isFr: boolean
): string | null {
  if (resolveIdentifier(method, value, country)) return null;
  if (method === 'email') {
    if (!value.trim())
      return isFr
        ? 'Saisissez votre adresse e-mail.'
        : 'Enter your email address.';
    return isFr
      ? 'Saisissez une adresse e-mail valide.'
      : 'Enter a valid email address.';
  }
  if (!value.trim())
    return isFr
      ? 'Saisissez votre numéro de téléphone.'
      : 'Enter your phone number.';
  return isFr
    ? 'Saisissez un numéro de téléphone valide pour le pays sélectionné.'
    : 'Enter a valid phone number for the selected country.';
}

let sessionMethod: IdentifierMethod | null = null;

function readSessionMethod(): IdentifierMethod | null {
  if (sessionMethod) return sessionMethod;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const saved = sessionStorage.getItem('rendasua.identifierMethod');
      if (saved === 'email' || saved === 'phone') sessionMethod = saved;
    }
  } catch {
    // Storage may be unavailable; the in-memory choice still applies.
  }
  return sessionMethod;
}

export function useIdentifierEntry(country: string, initialEmail = '') {
  const [chosen, setChosen] = useState<IdentifierMethod | null>(() =>
    readSessionMethod()
  );
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState('');
  const [touched, setTouched] = useState({ email: false, phone: false });
  const method = chosen ?? defaultIdentifierMethod(country);
  const value = method === 'email' ? email : phone;
  const resolved = resolveIdentifier(method, value, country);

  return {
    country,
    method,
    value,
    resolved,
    isValid: !!resolved,
    showError: touched[method],
    displayValue:
      method === 'email' ? email : formatNationalPhone(phone, country),
    choose(next: IdentifierMethod) {
      sessionMethod = next;
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('rendasua.identifierMethod', next);
        }
      } catch {
        // Keep the in-memory choice.
      }
      setChosen(next);
    },
    change(next: string) {
      if (method === 'email') setEmail(next);
      else setPhone(updateNationalPhone(phone, next, country));
    },
    blur() {
      if (method === 'email') setEmail((v) => v.trim());
      setTouched((v) => ({ ...v, [method]: true }));
    },
    markSubmitted() {
      setTouched((v) => ({ ...v, [method]: true }));
    },
  };
}

export type IdentifierEntry = ReturnType<typeof useIdentifierEntry>;
