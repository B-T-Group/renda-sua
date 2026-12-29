import { describe, expect, it } from 'vitest';
import {
  agePresence,
  checkoutDelayNotes,
  mayDelayConfirmation,
  parsePresence,
  presenceLabel,
  visiblePresence,
  type MerchantPresence,
} from './merchantPresence';

const labelOf = (x: MerchantPresence) => {
  const c = presenceLabel(x);
  return c.fallback.replace('{{count}}', String(c.options.count));
};
const MIN = 60_000;
const p = (state: string, unit: string, value: number | null = null) =>
  ({ state, last_active: { unit, value } }) as MerchantPresence;

describe('merchantPresence', () => {
  it.each([
    [p('online', 'now'), 'Seller online'],
    [p('recent', 'minutes', 15), 'Seller active 15 min ago'],
    [p('offline', 'minutes', 45), 'Last active 45 min ago'],
    [p('offline', 'hours', 1), 'Last active 1 hour ago'],
    [p('offline', 'hours', 2), 'Last active 2 hours ago'],
    [p('offline', 'yesterday'), 'Last active yesterday'],
    [p('offline', 'days', 3), 'Last active 3 days ago'],
  ])('labels %j', (presence, label) => {
    expect(labelOf(presence)).toBe(label);
  });

  it('ignores missing or unknown values', () => {
    for (const bad of [undefined, null, 'online', {}, p('away', 'now'), p('recent', 'minutes'), p('offline', 'weeks', 2)]) {
      expect(parsePresence(bad)).toBeNull();
    }
  });

  it('shows offline on store surfaces only', () => {
    expect(visiblePresence(p('offline', 'hours', 2), 'store')?.state).toBe('offline');
    expect(visiblePresence(p('offline', 'hours', 2), 'item')).toBeNull();
    expect(visiblePresence(p('recent', 'minutes', 10), 'item')?.state).toBe('recent');
  });

  it('ages locally and never moves back up', () => {
    expect(agePresence(p('online', 'now'), 4 * MIN)?.state).toBe('online');
    expect(agePresence(p('online', 'now'), 6 * MIN)).toEqual(p('recent', 'minutes', 5));
    expect(agePresence(p('recent', 'minutes', 25), 5 * MIN)).toEqual(p('offline', 'minutes', 30));
    expect(agePresence(p('offline', 'minutes', 45), 20 * MIN)).toEqual(p('offline', 'hours', 1));
    expect(agePresence(p('offline', 'yesterday'), 10 * MIN)).toEqual(p('offline', 'yesterday'));
    expect(agePresence(p('online', 'now'), 30 * MIN)).toBeNull();
  });

  it('ages from the first time a response was seen', () => {
    const res = p('recent', 'minutes', 25);
    expect(visiblePresence(res, 'item', 1000)?.state).toBe('recent');
    expect(visiblePresence(res, 'item', 1000 + 5 * MIN)).toBeNull();
    expect(visiblePresence(res, 'store', 1000 + 5 * MIN)?.state).toBe('offline');
  });

  it('keeps the delay note when presence is hidden', () => {
    const store = { presence: null, may_delay_confirmation: true };
    expect(mayDelayConfirmation(store)).toBe(true);
    expect(mayDelayConfirmation({})).toBe(false);
    expect(mayDelayConfirmation(null)).toBe(false);
  });
});

describe('checkoutDelayNotes', () => {
  it('names the store only in multi-store carts', () => {
    expect(checkoutDelayNotes(undefined)).toEqual([]);
    expect(checkoutDelayNotes([{ business_name: 'A', may_delay_confirmation: true }])).toEqual([{ storeName: null }]);
    expect(
      checkoutDelayNotes([{ business_name: 'A' }, { business_name: 'B', may_delay_confirmation: true }])
    ).toEqual([{ storeName: 'B' }]);
  });
});
