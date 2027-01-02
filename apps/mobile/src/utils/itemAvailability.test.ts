import { describe, expect, it } from 'vitest';
import {
  containsContactInfoHint,
  formatShopResponseTime,
  isAvailabilityConfirmedToday,
} from './itemAvailability';

describe('itemAvailability utilities', () => {
  it('identifies stock confirmed within 24 hours as confirmed today', () => {
    const now = new Date('2027-01-01T18:00:00.000Z');
    expect(isAvailabilityConfirmedToday('2027-01-01T10:00:00.000Z', now)).toBe(true);
    expect(isAvailabilityConfirmedToday('2026-12-30T10:00:00.000Z', now)).toBe(false);
    expect(isAvailabilityConfirmedToday(null, now)).toBe(false);
  });

  it('returns null when shop has no response history and formats real history in EN/FR', () => {
    expect(formatShopResponseTime(null, 'en')).toBeNull();
    expect(formatShopResponseTime(undefined, 'fr')).toBeNull();
    expect(formatShopResponseTime(115, 'en')).toBe(
      'This shop usually answers within 2 hours.'
    );
    expect(formatShopResponseTime(115, 'fr')).toBe(
      'Cette boutique répond généralement en moins de 2 heures.'
    );
    expect(formatShopResponseTime(25, 'en')).toBe(
      'This shop usually answers within 25 min.'
    );
  });

  it('detects phone numbers and links while ignoring prices', () => {
    expect(containsContactInfoHint('Call +237 699 27 75 97')).toBe(true);
    expect(containsContactInfoHint('Visit wa.me/237699277597')).toBe(true);
    expect(containsContactInfoHint('Is it still 28 500 XAF?')).toBe(false);
  });
});
