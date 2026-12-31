export const SIGNUP_COUNTRIES = [
  { code: 'CM', labelEn: 'Cameroon', labelFr: 'Cameroun' },
  { code: 'GA', labelEn: 'Gabon', labelFr: 'Gabon' },
  { code: 'CA', labelEn: 'Canada', labelFr: 'Canada' },
  { code: 'US', labelEn: 'United States', labelFr: 'États-Unis' },
  { code: 'FR', labelEn: 'France', labelFr: 'France' },
  { code: 'CD', labelEn: 'DR Congo', labelFr: 'RD Congo' },
  { code: 'CI', labelEn: 'Côte d’Ivoire', labelFr: 'Côte d’Ivoire' },
  { code: 'SN', labelEn: 'Senegal', labelFr: 'Sénégal' },
];

/** Preselect only a supported country; otherwise leave the field empty. */
export function initialSignupCountry(preferred?: string | null): string {
  const code = preferred?.trim().toUpperCase();
  return code && SIGNUP_COUNTRIES.some((c) => c.code === code) ? code : '';
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').toLowerCase().trim();
}

export function filterSignupCountries(query: string) {
  const q = normalize(query);
  if (!q) return SIGNUP_COUNTRIES;
  return SIGNUP_COUNTRIES.filter((c) =>
    [c.code, c.labelEn, c.labelFr].some((v) => normalize(v).includes(q))
  );
}
