import { storeOpeningStatus } from './store-opening-status.util';

const HOURS = {
  monday: { open: '08:00', close: '21:00' },
  tuesday: { open: '08:00', close: '21:00' },
  wednesday: { open: '08:00', close: '21:00' },
  thursday: { open: '08:00', close: '21:00' },
  friday: { open: '08:00', close: '21:00' },
  saturday: { closed: true },
  sunday: { closed: true },
};

describe('storeOpeningStatus', () => {
  it('is open with the closing time in the store zone (Douala, UTC+1)', () => {
    // Thursday 2026-12-10 12:30 UTC = 13:30 in Douala.
    const s = storeOpeningStatus(HOURS, 'Africa/Douala', new Date('2026-12-10T12:30:00Z'));
    expect(s.is_open_now).toBe(true);
    expect(s.next_change).toEqual(
      expect.objectContaining({ type: 'closes', local_time: '21:00', day: 'thursday', is_today: true })
    );
    expect(s.next_change?.at).toBe('2026-12-10T20:00:00.000Z');
  });

  it('uses the store zone, not UTC, around the boundary', () => {
    // 20:30 UTC = 21:30 Douala: closed although UTC time is before 21:00.
    const s = storeOpeningStatus(HOURS, 'Africa/Douala', new Date('2026-12-10T20:30:00Z'));
    expect(s.is_open_now).toBe(false);
    expect(s.next_change).toEqual(
      expect.objectContaining({ type: 'opens', local_time: '08:00', day: 'friday', is_today: false })
    );
  });

  it('skips closed days to find the next opening', () => {
    // Saturday 10:00 Douala.
    const s = storeOpeningStatus(HOURS, 'Africa/Douala', new Date('2026-12-12T09:00:00Z'));
    expect(s.is_open_now).toBe(false);
    expect(s.next_change).toEqual(expect.objectContaining({ type: 'opens', day: 'monday' }));
  });

  it('opens later today before opening time', () => {
    const s = storeOpeningStatus(HOURS, 'Africa/Douala', new Date('2026-12-10T05:00:00Z'));
    expect(s.is_open_now).toBe(false);
    expect(s.next_change).toEqual(
      expect.objectContaining({ type: 'opens', local_time: '08:00', is_today: true })
    );
  });

  it('returns unknown when hours are missing', () => {
    expect(storeOpeningStatus(null, 'Africa/Douala')).toEqual({
      is_open_now: null,
      next_change: null,
      timezone: 'Africa/Douala',
    });
  });
});
