import {
  isLocalDaytime,
  overdueStep,
  planDeliveryOverdue,
} from './order-delivery-overdue.util';

const H = 60 * 60 * 1000;
const at = '2026-08-03T10:00:00.000Z';
const state = (sent: number, escalated: string | null = null) => ({
  delivery_overdue_at: at,
  delivery_overdue_notices_sent: sent,
  delivery_overdue_escalated_at: escalated,
});
const t = (hours: number) => new Date(new Date(at).getTime() + hours * H);

describe('order-delivery-overdue.util', () => {
  it('counts whole 24 h steps', () => {
    expect(overdueStep(new Date(at), t(0))).toBe(0);
    expect(overdueStep(new Date(at), t(23.9))).toBe(0);
    expect(overdueStep(new Date(at), t(24))).toBe(1);
    expect(overdueStep(new Date(at), t(-5))).toBe(0);
  });

  it('daytime is 08:00 to 20:59 local', () => {
    // 07:00 UTC = 08:00 in Africa/Douala (UTC+1)
    expect(isLocalDaytime(new Date('2026-08-03T07:00:00Z'), 'Africa/Douala')).toBe(true);
    expect(isLocalDaytime(new Date('2026-08-03T06:59:00Z'), 'Africa/Douala')).toBe(false);
    expect(isLocalDaytime(new Date('2026-08-03T19:59:00Z'), 'Africa/Douala')).toBe(true);
    expect(isLocalDaytime(new Date('2026-08-03T20:00:00Z'), 'Africa/Douala')).toBe(false);
  });

  it('first notice at step 0, once', () => {
    expect(planDeliveryOverdue(state(0), t(1), 'UTC')).toEqual({ kind: 'notice', step: 0, fromSent: 0 });
    expect(planDeliveryOverdue(state(1), t(2), 'UTC')).toEqual({ kind: 'none' });
  });

  it('daily reminders at steps 1 and 2', () => {
    expect(planDeliveryOverdue(state(1), t(25), 'UTC')).toEqual({ kind: 'notice', step: 1, fromSent: 1 });
    expect(planDeliveryOverdue(state(2), t(49), 'UTC')).toEqual({ kind: 'notice', step: 2, fromSent: 2 });
    expect(planDeliveryOverdue(state(3), t(50), 'UTC')).toEqual({ kind: 'none' });
  });

  it('skips missed steps instead of replaying them', () => {
    expect(planDeliveryOverdue(state(0), t(49), 'UTC')).toEqual({ kind: 'notice', step: 2, fromSent: 0 });
  });

  it('escalates at step 3 and stops once escalated', () => {
    expect(planDeliveryOverdue(state(3), t(72), 'UTC')).toEqual({ kind: 'escalate' });
    expect(planDeliveryOverdue(state(1), t(80), 'UTC')).toEqual({ kind: 'escalate' });
    expect(planDeliveryOverdue(state(3, t(72).toISOString()), t(100), 'UTC')).toEqual({ kind: 'none' });
  });

  it('does nothing at night or when not marked', () => {
    expect(planDeliveryOverdue(state(0), t(12), 'UTC')).toEqual({ kind: 'none' }); // 22:00 UTC
    expect(
      planDeliveryOverdue({ ...state(0), delivery_overdue_at: null }, t(1), 'UTC')
    ).toEqual({ kind: 'none' });
  });

  it('does not escalate during the night', () => {
    // 84h after 10:00 UTC is 22:00, step 3, still outside 08:00–20:59.
    expect(planDeliveryOverdue(state(3), t(84), 'UTC')).toEqual({ kind: 'none' });
  });

  it('ignores a corrupt overdue timestamp and a missing notice count', () => {
    expect(
      planDeliveryOverdue(
        {
          delivery_overdue_at: 'not-a-date',
          delivery_overdue_notices_sent: 0,
          delivery_overdue_escalated_at: null,
        },
        t(80),
        'UTC'
      )
    ).toEqual({ kind: 'none' });
    expect(
      planDeliveryOverdue(
        {
          delivery_overdue_at: at,
          delivery_overdue_notices_sent: null,
          delivery_overdue_escalated_at: null,
        },
        t(1),
        'UTC'
      )
    ).toEqual({ kind: 'notice', step: 0, fromSent: 0 });
  });

  it('falls back to UTC hours when the timezone is not a real zone', () => {
    expect(isLocalDaytime(new Date('2026-08-03T10:00:00Z'), 'Not/AZone')).toBe(true);
    expect(isLocalDaytime(new Date('2026-08-03T22:00:00Z'), 'Not/AZone')).toBe(false);
  });
});
