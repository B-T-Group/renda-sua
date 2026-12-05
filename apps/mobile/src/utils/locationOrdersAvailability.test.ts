import { describe, expect, it } from 'vitest';
import { formatPauseEnd, ordersAvailabilityState } from './locationOrdersAvailability';

const now = Date.parse('2026-12-04T15:00:00');

describe('ordersAvailabilityState', () => {
  it('is accepting unless the business says otherwise', () => {
    expect(ordersAvailabilityState(null, now)).toEqual({ kind: 'accepting' });
    expect(ordersAvailabilityState({ accepting_orders: true }, now)).toEqual({ kind: 'accepting' });
  });
  it('shows when a timed pause ends', () => {
    const s = ordersAvailabilityState({ accepting_orders: false, paused_until: '2026-12-04T18:30:00' }, now);
    expect(s.kind).toBe('paused_until');
  });
  it('treats an ended pause as accepting and an open-ended one as paused', () => {
    expect(
      ordersAvailabilityState({ accepting_orders: false, paused_until: '2026-12-04T14:00:00' }, now)
    ).toEqual({ kind: 'accepting' });
    expect(ordersAvailabilityState({ accepting_orders: false, paused_until: null }, now)).toEqual({ kind: 'paused' });
  });
});

describe('formatPauseEnd', () => {
  it('shows only the time today and adds the day otherwise', () => {
    expect(formatPauseEnd(new Date('2026-12-04T18:30:00'), 'fr', now)).toBe('18:30');
    expect(formatPauseEnd(new Date('2026-12-05T09:00:00'), 'en', now)).toMatch(/^Sat 09:00$/);
  });
});
