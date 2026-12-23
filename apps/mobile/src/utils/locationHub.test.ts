import { describe, expect, it } from 'vitest';
import { matchesLocationSearch, todayHoursLabel } from './locationHub';

describe('locationHub', () => {
  it('filters by city', () => {
    expect(
      matchesLocationSearch(
        { name: 'Akwa', address: { city: 'Douala', address_line_1: 'Rue' } } as never,
        'douala'
      )
    ).toBe(true);
  });

  it('summarizes today from the fallback week', () => {
    const label = todayHoursLabel(null, (_key, fallback) => fallback);
    expect(label === 'Today closed' || label.startsWith('Today ')).toBe(true);
  });
});
