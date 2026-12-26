import { afterEach, describe, expect, it, vi } from 'vitest';
import { locationInitials, matchesLocationSearch, todayHoursLabel } from './locationHub';

describe('locationHub', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('filters by city or street and treats a blank query as all', () => {
    const location = {
      name: 'Akwa',
      address: { city: 'Douala', address_line_1: 'Rue Joss' },
    } as never;
    expect(matchesLocationSearch(location, 'douala')).toBe(true);
    expect(matchesLocationSearch(location, 'rue joss')).toBe(true);
    expect(matchesLocationSearch(location, '  ')).toBe(true);
    expect(matchesLocationSearch(location, 'yaounde')).toBe(false);
  });

  it('summarizes today as closed on Sunday and open on Monday', () => {
    const t = (_key: string, fallback: string) => fallback;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00'));
    expect(todayHoursLabel(null, t)).toBe('Today closed');
    vi.setSystemTime(new Date('2026-12-21T12:00:00'));
    expect(todayHoursLabel(null, t)).toBe('Today 08:00–20:00');
  });

  it('builds initials from one or two words', () => {
    expect(locationInitials('')).toBe('?');
    expect(locationInitials('Akwa')).toBe('AK');
    expect(locationInitials('Chez Amina')).toBe('CA');
  });
});
