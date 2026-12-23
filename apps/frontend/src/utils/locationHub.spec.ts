import {
  isLocationSettingId,
  locationSettingPath,
  locationSettingTitle,
  matchesLocationSearch,
  sortLocations,
} from './locationHub';

describe('locationHub', () => {
  it('sorts the primary location first', () => {
    const sorted = sortLocations([
      { is_primary: false, name: 'Bonanjo' },
      { is_primary: true, name: 'Akwa' },
    ]);
    expect(sorted.map((row) => row.name)).toEqual(['Akwa', 'Bonanjo']);
  });

  it('matches name or city', () => {
    const location = {
      name: 'Akwa shop',
      address: { address_line_1: 'Rue Joss', city: 'Douala' },
    };
    expect(matchesLocationSearch(location as never, 'douala')).toBe(true);
    expect(matchesLocationSearch(location as never, 'yaounde')).toBe(false);
  });

  it('names each setting for the editor heading', () => {
    const t = (_key: string, fallback: string) => fallback;
    expect(locationSettingTitle('hours', t)).toBe('Opening hours');
    expect(locationSettingTitle('address', t)).toBe('Address');
  });

  it('builds a focused setting path', () => {
    expect(isLocationSettingId('hours')).toBe(true);
    expect(locationSettingPath('loc-1', 'hours')).toBe(
      '/business/locations/loc-1/hours'
    );
  });
});
