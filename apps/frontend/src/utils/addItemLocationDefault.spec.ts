import { pickDefaultLocationId } from './addItemLocationDefault';

const older = { id: 'a', created_at: '2026-01-01T00:00:00Z' };
const newest = { id: 'c', created_at: '2026-12-01T00:00:00Z' };

describe('pickDefaultLocationId (web)', () => {
  it('auto-selects the only location', () => {
    expect(pickDefaultLocationId({ locations: [older] })).toBe('a');
  });

  it('uses last-used, else the newest, with several locations', () => {
    expect(
      pickDefaultLocationId({ locations: [older, newest], lastUsedLocationId: 'a' })
    ).toBe('a');
    expect(
      pickDefaultLocationId({ locations: [older, newest], lastUsedLocationId: 'gone' })
    ).toBe('c');
  });

  it('replaces a stale current location and honours initialLocationId', () => {
    expect(
      pickDefaultLocationId({ locations: [older, newest], currentLocationId: 'deleted' })
    ).toBe('c');
    expect(
      pickDefaultLocationId({ locations: [older, newest], initialLocationId: 'a' })
    ).toBe('a');
  });
});
