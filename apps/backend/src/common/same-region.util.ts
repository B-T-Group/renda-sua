export interface RegionRef {
  country?: string | null;
  state?: string | null;
  city?: string | null;
}

/** Compare country and state across address rows and reverse-geocode labels. */
function normalizeRegionPart(value: string | null | undefined): string {
  const stripped = (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(region|province|state|county)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return stripped.replace(/^(du|de|des|of|the)\s+/, '').trim();
}

/** City for comparisons: accents, case, punctuation and a trailing "city" ignored ("Douala " = "douala"). */
export function normalizeCity(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bcity\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function sameCountryAndState(a: RegionRef, b: RegionRef): boolean {
  const countryA = normalizeRegionPart(a.country);
  const countryB = normalizeRegionPart(b.country);
  const stateA = normalizeRegionPart(a.state);
  const stateB = normalizeRegionPart(b.state);
  return (
    countryA !== '' &&
    stateA !== '' &&
    countryA === countryB &&
    stateA === stateB
  );
}

/** Catalog distance is shown only inside the same city, state, and country. */
export function sameCityStateAndCountry(a: RegionRef, b: RegionRef): boolean {
  if (!sameCountryAndState(a, b)) return false;
  const cityA = normalizeCity(a.city);
  const cityB = normalizeCity(b.city);
  return cityA !== '' && cityA === cityB;
}

/**
 * Cameroon city areas whose stores get the same-city distance bonus.
 * Google often labels a point in Douala or Yaoundé with its neighbourhood (Akwa, Bastos,
 * "Centre ville"...), and many stores save the neighbourhood as their city, so plain city
 * text misses them. Mirrored in SQL by catalog_city_area (catalog migrations).
 */
export interface CityArea {
  key: 'douala' | 'yaounde';
  country: 'CM';
  lat: number;
  lng: number;
  radiusM: number;
}

export const CITY_AREAS: readonly CityArea[] = [
  { key: 'douala', country: 'CM', lat: 4.0511, lng: 9.7679, radiusM: 25000 },
  { key: 'yaounde', country: 'CM', lat: 3.8667, lng: 11.5167, radiusM: 25000 },
];

const DOUALA_NEIGHBOURHOODS = [
  'akwa',
  'akwa nord',
  'akwa sud',
  'deido',
  'new deido',
  'bonapriso',
  'bonanjo',
  'bali',
  'makepe',
  'missoke',
  'bonamoussadi',
  'logbaba',
  'ndokoti',
  'bepanda',
  'bonaberi',
  'bassa',
  'new bell',
  'cite des palmiers',
  'yassa',
  'japoma',
  'ndogpassi',
  'logpom',
  'kotto',
  'nyalla',
  'madagascar',
];

const YAOUNDE_NEIGHBOURHOODS = [
  'bastos',
  'mvan',
  'biyem assi',
  'essos',
  'mvog mbi',
  'mvog ada',
  'mvog atangana mballa',
  'nlongkak',
  'etoudi',
  'omnisport',
  'omnisports',
  'emana',
  'ngousso',
  'mimboman',
  'kondengui',
  'odza',
  'nsam',
  'mvolye',
  'melen',
  'nkolbisson',
  'nkol ewe',
  'ekounou',
  'elig essono',
  'tsinga',
  'mokolo',
  'briqueterie',
  'damas',
  'nkoldongo',
  'essomba',
  'mendong',
  'simbock',
  'obili',
  'quartier du lac',
  'lac',
  'ngola',
  'ekele',
  'elig belibi',
  'mfoundi',
  'acacias',
  'ahala',
  'olezoa',
  'nkol eton',
  'centre administratif',
];

/** Names used in both cities (or too generic): only the state tells them apart. */
const AMBIGUOUS_NEIGHBOURHOODS = [
  'centre ville',
  'downtown',
  'i',
  'ii',
  'iii',
  'iv',
  'ive',
  'v',
  'vi',
  'vii',
];

const hasPhrase = (city: string, phrase: string) =>
  city === phrase ||
  city.startsWith(phrase + ' ') ||
  city.endsWith(' ' + phrase) ||
  city.includes(' ' + phrase + ' ');

function areaFromText(
  country: string,
  state: string,
  city: string
): CityArea['key'] | null {
  if (country !== 'cm' || city === '') return null;
  if (hasPhrase(city, 'douala')) return 'douala';
  if (/^pk ?\d/.test(city) && state === 'littoral') return 'douala';
  if (hasPhrase(city, 'yaounde')) return 'yaounde';
  const littoral = state === 'littoral';
  const centre = state === 'centre';
  if (
    DOUALA_NEIGHBOURHOODS.some((n) => hasPhrase(city, n)) &&
    (littoral || !YAOUNDE_NEIGHBOURHOODS.some((n) => hasPhrase(city, n)))
  ) {
    return littoral || state === '' ? 'douala' : null;
  }
  if (YAOUNDE_NEIGHBOURHOODS.some((n) => hasPhrase(city, n))) {
    return centre || state === '' ? 'yaounde' : null;
  }
  if (AMBIGUOUS_NEIGHBOURHOODS.some((n) => hasPhrase(city, n))) {
    if (littoral) return 'douala';
    if (centre) return 'yaounde';
  }
  return null;
}

function areaFromPoint(lat: unknown, lng: unknown): CityArea['key'] | null {
  if (lat == null || lng == null || lat === '' || lng === '') return null;
  const a = Number(lat);
  const o = Number(lng);
  // 0,0 is the "not set" placeholder seen on some stores.
  if (!Number.isFinite(a) || !Number.isFinite(o) || (a === 0 && o === 0))
    return null;
  for (const area of CITY_AREAS) {
    if (haversine(area.lat, area.lng, a, o) <= area.radiusM) return area.key;
  }
  return null;
}

function haversine(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) *
      Math.cos(rad(lat2)) *
      Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export interface PlacedRegion extends RegionRef {
  latitude?: number | string | null;
  longitude?: number | string | null;
}

/**
 * Douala or Yaoundé area of a place: its coordinates when it has usable ones (a point
 * outside both areas is not in either), otherwise its city text with neighbourhoods
 * mapped to their city. Null when neither places it.
 */
export function cityAreaOf(place: PlacedRegion): CityArea['key'] | null {
  const country = normalizeRegionPart(place.country);
  if (country !== 'cm') return null;
  // Coordinates win when they put the place inside an area; otherwise the text decides,
  // so a store just outside the radius keeps the match its city text gives it today.
  return (
    areaFromPoint(place.latitude, place.longitude) ??
    areaFromText(
      country,
      normalizeRegionPart(place.state),
      normalizeCity(place.city)
    )
  );
}

/**
 * Same city for catalog distance. Inside Douala or Yaoundé the city area decides, so a
 * neighbourhood label on either side still matches. Everywhere else the old rule applies:
 * same country, state and normalized city text.
 */
export function sameCatalogCity(
  shopper: PlacedRegion,
  shopperPoint: { lat: number; lng: number } | null,
  store: PlacedRegion
): boolean {
  const shopperArea = cityAreaOf({
    ...shopper,
    latitude: shopperPoint?.lat,
    longitude: shopperPoint?.lng,
  });
  const storeArea = cityAreaOf(store);
  if (shopperArea || storeArea) {
    if (
      normalizeRegionPart(shopper.country) !==
      normalizeRegionPart(store.country)
    )
      return false;
    return shopperArea !== null && shopperArea === storeArea;
  }
  return sameCityStateAndCountry(shopper, store);
}
