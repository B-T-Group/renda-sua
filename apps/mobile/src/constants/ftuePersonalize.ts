import type { PersonaIntent } from './onboarding';

/**
 * The one-question personalisation step shown right after the role pick (pre-signup).
 * Pure helpers only: no storage, no network.
 */
export type PersonalizeKind = 'storeName' | 'city' | 'firstName';

export type PersonalizeIntent = Extract<
  PersonaIntent,
  'buy' | 'sell' | 'rent' | 'restaurant' | 'deliver'
>;

export const PERSONALIZE_MAX_LENGTH = 40;

export function personalizeKindFor(intent: PersonaIntent): PersonalizeKind | null {
  switch (intent) {
    case 'sell':
    case 'rent':
    case 'restaurant':
      return 'storeName';
    case 'buy':
      return 'city';
    case 'deliver':
      return 'firstName';
    default:
      return null;
  }
}

/** Store name and first name are asked for; city is optional (shoppers can skip). */
export function personalizeRequiresValue(kind: PersonalizeKind): boolean {
  return kind !== 'city';
}

/** Trim, collapse inner whitespace, cap the length. */
export function cleanPersonalValue(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PERSONALIZE_MAX_LENGTH)
    .trim();
}

/**
 * Store name shown after "Chez": a leading "Chez" typed by the user is dropped so we
 * never show "Chez Chez Mama Ngono".
 */
export function storeDisplayName(raw: string | null | undefined): string {
  return cleanPersonalValue(raw).replace(/^chez\s+/i, '').trim();
}

/** First letter for the round avatar, upper-cased, with a fallback. */
export function initialOf(raw: string | null | undefined, fallback: string): string {
  const v = cleanPersonalValue(raw);
  const first = Array.from(v)[0];
  return first ? first.toLocaleUpperCase() : fallback;
}

/** Illustrative city chips per market. Static on purpose: the FTUE makes no network calls. */
export const CITY_SUGGESTIONS: Record<string, readonly string[]> = {
  CM: ['Douala', 'Yaoundé', 'Bafoussam'],
  GA: ['Libreville', 'Port-Gentil', 'Franceville'],
  TG: ['Lomé', 'Kara', 'Sokodé'],
  BJ: ['Cotonou', 'Porto-Novo', 'Parakou'],
  CI: ['Abidjan', 'Bouaké', 'Yamoussoukro'],
  CG: ['Brazzaville', 'Pointe-Noire', 'Dolisie'],
  CD: ['Kinshasa', 'Lubumbashi', 'Goma'],
  CA: ['Toronto', 'Montréal', 'Ottawa'],
  US: ['New York', 'Houston', 'Atlanta'],
  PH: ['Manila', 'Cebu', 'Davao'],
};

const FALLBACK_SUGGESTION_COUNTRY = 'CM';

export function citySuggestionsFor(countryCode: string | null | undefined): readonly string[] {
  const iso = String(countryCode ?? '').toUpperCase();
  return CITY_SUGGESTIONS[iso] ?? CITY_SUGGESTIONS[FALLBACK_SUGGESTION_COUNTRY];
}

/** Extra well-known cities that should still map to a market when typed by hand. */
const EXTRA_CITIES: Record<string, string> = {
  bamenda: 'CM',
  garoua: 'CM',
  buea: 'CM',
  limbe: 'CM',
  kribi: 'CM',
  maroua: 'CM',
  ngaoundere: 'CM',
  bertoua: 'CM',
  ebolowa: 'CM',
  atakpame: 'TG',
  kpalime: 'TG',
  abomey: 'BJ',
  'abomey-calavi': 'BJ',
  'san-pedro': 'CI',
  korhogo: 'CI',
  daloa: 'CI',
  oyem: 'GA',
  'mbuji-mayi': 'CD',
  kisangani: 'CD',
  bukavu: 'CD',
  montreal: 'CA',
  vancouver: 'CA',
  calgary: 'CA',
  quebec: 'CA',
};

function cityKey(raw: string): string {
  return cleanPersonalValue(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-');
}

let cityIndex: Map<string, string> | null = null;

function index(): Map<string, string> {
  if (cityIndex) return cityIndex;
  const m = new Map<string, string>();
  for (const [iso, cities] of Object.entries(CITY_SUGGESTIONS)) {
    for (const c of cities) m.set(cityKey(c), iso);
  }
  for (const [c, iso] of Object.entries(EXTRA_CITIES)) m.set(cityKey(c), iso);
  cityIndex = m;
  return m;
}

/** ISO country for a known city name (accents and case ignored), else null. */
export function countryForCity(raw: string | null | undefined): string | null {
  const key = cityKey(String(raw ?? ''));
  if (!key) return null;
  return index().get(key) ?? null;
}

/**
 * Illustrative FCFA amounts in the intro moments: "15,000 FCFA" (EN) and "15 000 FCFA" (FR),
 * always with the currency after the amount and a non-breaking space before it.
 */
export function formatSampleFcfa(amount: number, language: string): string {
  const fr = language.toLowerCase().startsWith('fr');
  const digits = String(Math.round(Math.abs(amount))).replace(/\B(?=(\d{3})+(?!\d))/g, fr ? '\u00a0' : ',');
  return `${amount < 0 ? '-' : ''}${digits}\u00a0FCFA`;
}
