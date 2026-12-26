import {
  isLocationSettingId,
  locationSettingPath,
  locationSettingTitle,
  matchesLocationSearch,
  sortLocations,
  todayHoursLabel,
} from './locationHub';

describe('locationHub', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sorts the primary location first', () => {
    const sorted = sortLocations([
      { is_primary: false, name: 'Bonanjo' },
      { is_primary: true, name: 'Akwa' },
    ]);
    expect(sorted.map((row) => row.name)).toEqual(['Akwa', 'Bonanjo']);
  });

  it('sorts non-primary stores by name', () => {
    const sorted = sortLocations([
      { is_primary: false, name: 'Bonanjo' },
      { is_primary: false, name: 'Akwa' },
    ]);
    expect(sorted.map((row) => row.name)).toEqual(['Akwa', 'Bonanjo']);
  });

  it('matches name, city, or street and treats a blank query as all', () => {
    const location = {
      name: 'Akwa shop',
      address: { address_line_1: 'Rue Joss', city: 'Douala' },
    };
    expect(matchesLocationSearch(location as never, 'douala')).toBe(true);
    expect(matchesLocationSearch(location as never, 'rue joss')).toBe(true);
    expect(matchesLocationSearch(location as never, '  ')).toBe(true);
    expect(matchesLocationSearch(location as never, 'yaounde')).toBe(false);
  });

  it('names each setting for the editor heading', () => {
    const t = (_key: string, fallback: string) => fallback;
    expect(locationSettingTitle('hours', t)).toBe('Opening hours');
    expect(locationSettingTitle('address', t)).toBe('Address');
  });

  it('builds a focused setting path and rejects an unknown section', () => {
    expect(isLocationSettingId('hours')).toBe(true);
    expect(isLocationSettingId('hours/../admin')).toBe(false);
    expect(isLocationSettingId(undefined)).toBe(false);
    expect(locationSettingPath('loc-1', 'hours')).toBe(
      '/business/locations/loc-1/hours'
    );
  });

  it('summarizes today as closed on Sunday and open on Monday', () => {
    const t = (_key: string, fallback: string) => fallback;
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T12:00:00'));
    expect(todayHoursLabel(null, t)).toBe('Today closed');
    jest.setSystemTime(new Date('2026-12-21T12:00:00'));
    expect(todayHoursLabel(null, t)).toBe('Today 08:00–20:00');
  });
});
