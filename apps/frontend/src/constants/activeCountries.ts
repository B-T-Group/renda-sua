export const ACTIVE_PHONE_COUNTRY_ISO_CODES = [
  'CM',
  'GA',
  'TG',
  'BJ',
  'CI',
  'CG',
  'CD',
  'SN',
  'KE',
  'GH',
  'CA',
  'US',
  'PH',
  'GB',
] as const;

export type ActivePhoneCountryIsoCode = (typeof ACTIVE_PHONE_COUNTRY_ISO_CODES)[number];

export interface ActivePhoneCountryOption {
  isoCode: string;
  dialCode: string;
  flag: string;
}

const ACTIVE_PHONE_COUNTRY_DIAL_CODES: Record<ActivePhoneCountryIsoCode, string> = {
  CM: '237',
  GA: '241',
  TG: '228',
  BJ: '229',
  CI: '225',
  CG: '242',
  CD: '243',
  SN: '221',
  KE: '254',
  GH: '233',
  CA: '1',
  US: '1',
  PH: '63',
  GB: '44',
};

function iso2ToFlag(iso2: string): string {
  return iso2
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

export function isActivePhoneCountry(countryCode: string | null | undefined): boolean {
  const normalized = String(countryCode || '').trim().toUpperCase();
  return ACTIVE_PHONE_COUNTRY_ISO_CODES.some((code) => code === normalized);
}

export function getDialCodeForActiveCountry(
  countryCode: string | null | undefined
): string | null {
  const normalized = String(countryCode || '').trim().toUpperCase();
  if (!isActivePhoneCountry(normalized)) return null;
  return ACTIVE_PHONE_COUNTRY_DIAL_CODES[normalized as ActivePhoneCountryIsoCode];
}

export const ACTIVE_PHONE_COUNTRY_OPTIONS: ActivePhoneCountryOption[] =
  ACTIVE_PHONE_COUNTRY_ISO_CODES.map((isoCode) => ({
    isoCode,
    dialCode: ACTIVE_PHONE_COUNTRY_DIAL_CODES[isoCode],
    flag: iso2ToFlag(isoCode),
  }));

export function buildPhoneCountryOptionsFromSupported(
  countries: Array<{ code?: string | null; dialCode?: string | null }>
): ActivePhoneCountryOption[] {
  const map = new Map<string, ActivePhoneCountryOption>();
  for (const opt of ACTIVE_PHONE_COUNTRY_OPTIONS) {
    map.set(opt.isoCode, opt);
  }
  for (const c of countries) {
    const code = String(c.code || '').trim().toUpperCase();
    const dial = String(c.dialCode || '').replace(/^\+/, '').trim();
    if (/^[A-Z]{2}$/.test(code) && /^[0-9]{1,4}$/.test(dial)) {
      map.set(code, { isoCode: code, dialCode: dial, flag: iso2ToFlag(code) });
    }
  }
  return Array.from(map.values());
}
