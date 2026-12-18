import { City } from 'country-state-city';
import { normalizeCountryCode } from '../country-currency/country-currency.util';

const countryCityCache = new Map<string, Map<string, string>>();

/** Accent- and case-insensitive key for matching city names (e.g. "Montréal" === "montreal"). */
export function normalizeCityMatchKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getCountryCityIndex(countryCode: string): Map<string, string> {
  const cached = countryCityCache.get(countryCode);
  if (cached) return cached;
  const index = new Map<string, string>();
  const cities = City.getCitiesOfCountry(countryCode) ?? [];
  for (const c of cities) {
    const key = normalizeCityMatchKey(c.name);
    if (key && !index.has(key)) {
      index.set(key, c.name);
    }
  }
  countryCityCache.set(countryCode, index);
  return index;
}

/**
 * Validates that `cityName` belongs to `countryCode` (ISO-2) using the shared country-state-city
 * dataset and returns its canonical name, or null when it is not in that country.
 */
export function resolveCountryCity(countryCode: string | null | undefined, cityName: string | null | undefined): string | null {
  const cc = normalizeCountryCode(countryCode);
  if (!cc || !cityName) return null;
  const key = normalizeCityMatchKey(cityName);
  if (!key) return null;
  return getCountryCityIndex(cc).get(key) ?? null;
}
