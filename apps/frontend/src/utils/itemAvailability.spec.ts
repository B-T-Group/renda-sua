import {
  containsContactInfoHint,
  formatShopResponseTime,
  isAvailabilityConfirmedToday,
} from './itemAvailability';

describe('web itemAvailability utilities', () => {
  it('checks confirmed-today window accurately', () => {
    const now = new Date('2027-01-01T18:00:00.000Z');
    expect(isAvailabilityConfirmedToday('2027-01-01T12:00:00.000Z', now)).toBe(true);
    expect(isAvailabilityConfirmedToday('2026-12-30T12:00:00.000Z', now)).toBe(false);
    expect(isAvailabilityConfirmedToday(null, now)).toBe(false);
  });

  it('never invents shop response time when history is missing', () => {
    expect(formatShopResponseTime(null, 'en')).toBeNull();
    expect(formatShopResponseTime(120, 'en')).toBe(
      'This shop usually answers within 2 hours.'
    );
    expect(formatShopResponseTime(120, 'fr')).toBe(
      'Cette boutique répond généralement en moins de 2 heures.'
    );
  });

  it('flags phone numbers and links without flagging XAF prices', () => {
    expect(containsContactInfoHint('Call +237 699 27 75 97')).toBe(true);
    expect(containsContactInfoHint('wa.me/237699277597')).toBe(true);
    expect(containsContactInfoHint('Still 28 500 XAF?')).toBe(false);
  });
});
