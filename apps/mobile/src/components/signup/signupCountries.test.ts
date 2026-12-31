import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import { filterSignupCountries, initialSignupCountry } from './signupCountries';

describe('signup countries', () => {
  it('preselects only supported countries', () => {
    expect(initialSignupCountry('ca')).toBe('CA');
    expect(initialSignupCountry('JP')).toBe('');
    expect(initialSignupCountry(null)).toBe('');
  });

  it('searches by English or French name, ignoring accents, or by code', () => {
    expect(filterSignupCountries('cote').map((c) => c.code)).toEqual(['CI']);
    expect(filterSignupCountries('etats').map((c) => c.code)).toEqual(['US']);
    expect(filterSignupCountries('US').map((c) => c.code)).toEqual(['US']);
    expect(filterSignupCountries('')).toHaveLength(8);
  });

  it('has English and French translations for every pre-signup key', () => {
    const e = en.presignup as Record<string, string>;
    const f = fr.presignup as Record<string, string>;
    expect(e.haveAccount).toBe('Already have an account?');
    expect(e.logIn).toBe('Log in');
    expect(f.haveAccount).toBe('Vous avez déjà un compte' + String.fromCharCode(160) + '?');
    expect(f.logIn).toBe('Se connecter');
    expect(Object.keys(f).filter((k) => !(k in e))).toEqual([]);
    expect(Object.keys(e).filter((k) => !(k in f))).toEqual([]);
  });
});
