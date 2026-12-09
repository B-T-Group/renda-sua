import { describe, expect, it } from 'vitest';
import { formatClockTime, readyAtCopy } from './readyAt';

const NBSP = '\u00A0';

function localIso(h: number, m: number): string {
  const d = new Date(2026, 11, 9, h, m, 0);
  return d.toISOString();
}

describe('formatClockTime', () => {
  it('reads 12-hour in EN and "13 h 10" in FR', () => {
    expect(formatClockTime(localIso(13, 10), 'en')).toBe(`1:10${NBSP}PM`);
    expect(formatClockTime(localIso(0, 5), 'en')).toBe(`12:05${NBSP}AM`);
    expect(formatClockTime(localIso(12, 0), 'en-US')).toBe(`12:00${NBSP}PM`);
    expect(formatClockTime(localIso(13, 10), 'fr')).toBe(`13${NBSP}h${NBSP}10`);
    expect(formatClockTime(localIso(9, 3), 'fr-CM')).toBe(`9${NBSP}h${NBSP}03`);
  });

  it('returns null for a bad date', () => {
    expect(formatClockTime('nope', 'en')).toBeNull();
  });
});

describe('readyAtCopy', () => {
  const base = {
    is_cooked_food_pickup: true,
    eat_in: true,
    current_status: 'preparing',
    promised_ready_at: localIso(13, 10),
  };

  it('uses promised_ready_at while the kitchen has the order', () => {
    expect(readyAtCopy(base, 'en')).toEqual({ kind: 'at', time: `1:10${NBSP}PM` });
    expect(readyAtCopy({ ...base, current_status: 'confirmed' }, 'fr')).toEqual({
      kind: 'at',
      time: `13${NBSP}h${NBSP}10`,
    });
  });

  it('says minutes after payment on an unpaid pay-after order without a promise', () => {
    expect(
      readyAtCopy(
        {
          ...base,
          current_status: 'confirmed',
          promised_ready_at: null,
          pay_after_merchant_confirm: true,
          payment_status: 'pending',
          estimated_prep_minutes: 30,
        },
        'en'
      )
    ).toEqual({ kind: 'after_payment', minutes: 30 });
  });

  it('shows nothing outside confirmed/preparing or for non-food orders', () => {
    expect(readyAtCopy({ ...base, current_status: 'ready_for_pickup' }, 'en')).toBeNull();
    expect(readyAtCopy({ ...base, current_status: 'pending' }, 'en')).toBeNull();
    expect(
      readyAtCopy({ ...base, is_cooked_food_pickup: false, eat_in: false }, 'en')
    ).toBeNull();
    expect(readyAtCopy({ ...base, promised_ready_at: null }, 'en')).toBeNull();
  });
});
