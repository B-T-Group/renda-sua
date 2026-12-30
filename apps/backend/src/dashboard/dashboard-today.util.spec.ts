import {
  HANDOVER_BOOKING_STATUSES,
  NON_SALE_ORDER_STATUSES,
  RETURN_BOOKING_STATUSES,
  finiteAggregate,
  todayWindow,
  last7DaysWindow,
} from './dashboard-today.util';

describe('finiteAggregate', () => {
  it('keeps decimal strings and turns missing or junk totals into 0', () => {
    expect(finiteAggregate('15000.50')).toBe(15000.5);
    expect(finiteAggregate(7500)).toBe(7500);
    expect(finiteAggregate(null)).toBe(0);
    expect(finiteAggregate(undefined)).toBe(0);
    expect(finiteAggregate('nope')).toBe(0);
    expect(finiteAggregate(Number.NaN)).toBe(0);
  });
});

describe('todayWindow', () => {
  it('uses the owner calendar day in Douala, half-open at local midnight', () => {
    const late = todayWindow(
      'Africa/Douala',
      new Date('2026-12-04T22:59:59.999Z')
    );
    expect(late).toMatchObject({
      startIso: '2026-12-03T23:00:00.000Z',
      endIso: '2026-12-04T23:00:00.000Z',
      zone: 'Africa/Douala',
    });
    const midnight = todayWindow(
      'Africa/Douala',
      new Date('2026-12-04T23:00:00.000Z')
    );
    expect(midnight.startIso).toBe(late.endIso);
    expect(midnight.endIso).toBe('2026-12-05T23:00:00.000Z');
  });

  it('honors a padded zone and falls back to Douala otherwise', () => {
    const padded = todayWindow(
      ' Africa/Douala ',
      new Date('2026-12-04T12:00:00.000Z')
    );
    const plain = todayWindow(
      'Africa/Douala',
      new Date('2026-12-04T12:00:00.000Z')
    );
    expect(padded).toEqual(plain);
    for (const zone of [null, undefined, '', '   ', 'Not/AZone']) {
      expect(todayWindow(zone, new Date('2026-12-04T12:00:00.000Z')).zone).toBe(
        'Africa/Douala'
      );
    }
  });

  it('keeps a 23-hour Toronto day when clocks spring forward', () => {
    const window = todayWindow(
      'America/Toronto',
      new Date('2026-03-08T15:00:00.000Z')
    );
    expect(window).toMatchObject({
      startIso: '2026-03-08T05:00:00.000Z',
      endIso: '2026-03-09T04:00:00.000Z',
      zone: 'America/Toronto',
    });
    const hours =
      (Date.parse(window.endIso) - Date.parse(window.startIso)) / 36e5;
    expect(hours).toBe(23);
  });

  it('keeps a 25-hour Toronto day when clocks fall back', () => {
    const window = todayWindow(
      'America/Toronto',
      new Date('2026-11-01T15:00:00.000Z')
    );
    expect(window).toMatchObject({
      startIso: '2026-11-01T04:00:00.000Z',
      endIso: '2026-11-02T05:00:00.000Z',
      zone: 'America/Toronto',
    });
    const hours =
      (Date.parse(window.endIso) - Date.parse(window.startIso)) / 36e5;
    expect(hours).toBe(25);
  });
});

describe('today sale and rental status sets', () => {
  it('excludes unpaid, cancelled, failed and refunded orders from Today sales', () => {
    expect([...NON_SALE_ORDER_STATUSES]).toEqual([
      'pending_payment',
      'cancelled',
      'failed',
      'refunded',
      'refund_approved_full',
    ]);
    for (const sale of ['confirmed', 'delivered', 'ready_for_pickup']) {
      expect(NON_SALE_ORDER_STATUSES).not.toContain(sale);
    }
  });

  it('counts hand-overs and returns on different booking statuses', () => {
    expect(HANDOVER_BOOKING_STATUSES).toEqual(['confirmed', 'reserved']);
    expect(RETURN_BOOKING_STATUSES).toEqual(['active', 'awaiting_return']);
  });
});

describe('last7DaysWindow', () => {
  it('starts 6 calendar days before today in the owner zone and ends at the end of today', () => {
    const w = last7DaysWindow('America/Toronto', new Date('2026-12-30T03:30:00.000Z'));
    expect(w.todayStartIso).toBe('2026-12-29T05:00:00.000Z');
    expect(w.startIso).toBe('2026-12-23T05:00:00.000Z');
    expect(w.endIso).toBe('2026-12-30T05:00:00.000Z');
  });

  it('keeps calendar days across a DST change', () => {
    // DST ends Nov 1 2026 in Toronto: Nov 2 00:00 is EST (UTC-5), Oct 27 00:00 is EDT (UTC-4).
    const w = last7DaysWindow('America/Toronto', new Date('2026-11-02T15:00:00.000Z'));
    expect(w.todayStartIso).toBe('2026-11-02T05:00:00.000Z');
    expect(w.startIso).toBe('2026-10-27T04:00:00.000Z');
  });

  it('falls back to Douala for a missing zone', () => {
    const w = last7DaysWindow(null, new Date('2026-12-29T10:00:00.000Z'));
    expect(w.startIso).toBe('2026-12-22T23:00:00.000Z');
  });
});
