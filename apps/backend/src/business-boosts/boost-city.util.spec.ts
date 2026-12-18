import { normalizeCityMatchKey, resolveCountryCity } from './boost-city.util';

describe('boost city helpers', () => {
  it('normalizes accents, casing, and whitespace', () => {
    expect(normalizeCityMatchKey('  Montréal  ')).toBe('montreal');
    expect(normalizeCityMatchKey('Yaoundé')).toBe('yaounde');
    expect(normalizeCityMatchKey('Port-Gentil')).toBe('port-gentil');
  });

  it('resolves valid cities in the merchant country and returns canonical names', () => {
    expect(resolveCountryCity('CM', 'douala')).toBe('Douala');
    expect(resolveCountryCity('cm', 'Yaounde')).toBe('Yaoundé');
    expect(resolveCountryCity('CA', 'Montreal')).toBe('Montréal');
    expect(resolveCountryCity('GA', 'Libreville')).toBe('Libreville');
  });

  it('rejects cities from another country or unknown names', () => {
    expect(resolveCountryCity('CM', 'Toronto')).toBeNull();
    expect(resolveCountryCity('CA', 'Douala')).toBeNull();
    expect(resolveCountryCity('CM', 'NotARealCityXYZ')).toBeNull();
    expect(resolveCountryCity(null, 'Douala')).toBeNull();
    expect(resolveCountryCity('CM', '   ')).toBeNull();
  });
});
